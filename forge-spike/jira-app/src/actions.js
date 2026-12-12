import api, { route } from '@forge/api';
import { pageIdFromInput } from './confluence';
import { SEED_ENTITIES, SEED_META } from './seed';
import {
  loadModel, getFinding, updateFinding, listFindings, putEntity, putMeta, addAudit, listAudit,
} from './store';

const LABELS = {
  source_changed: 'SOURCE DOCUMENT CHANGED',
  potentially_contradicts: 'POTENTIAL CONTRADICTION',
  insufficient: 'INSUFFICIENT EVIDENCE (term removed and re-added: likely moved)',
};
const ISSUE_RE = /^[A-Z][A-Z0-9]+-\d+$/;
export const OUTCOMES = ['valid', 'invalid', 'revised', 'superseded', 'unresolved'];

const fail = (code, error) => ({ ok: false, code, error });
const done = (obj) => ({ ok: true, code: 200, ...obj });

function adf(text) {
  return { type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] };
}

function jira(method, path, body) {
  return api.asApp().requestJira(path, {
    method,
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
}

function evidenceText(f) {
  if (f.source) {
    return 'Evidence: Confluence page "' + f.source.title + '" (version ' + f.source.version + (f.source.url ? ', ' + f.source.url : '') + '). Removed: ' +
      (f.evidence.removedLines.join(' | ') || 'none') + (f.evidence.addedLines.length ? '. Added: ' + f.evidence.addedLines.join(' | ') : '');
  }
  return 'Evidence: PR #' + f.pr.id + ' "' + f.pr.title + '" (' + f.pr.source + ' -> ' + f.pr.destination + '). Removed: ' +
    f.evidence.removedLines.join(' | ') + (f.evidence.addedLines.length ? '. Added: ' + f.evidence.addedLines.join(' | ') : '');
}

export function buildComment(f, taskKey) {
  return (
    'AssumptionWatch: ' + LABELS[f.verdict] + ' (confidence: ' + f.confidence + '). Assumption ' +
    f.assumptionId + ' v' + f.assumptionVersion + ': "' + f.claim + '" Verification condition: ' +
    f.verificationCondition + ' ' + evidenceText(f) +
    (f.affectedDecisions.length ? '. Decisions resting on it: ' + f.affectedDecisions.map((d) => d.id).join(', ') : '') +
    (taskKey ? '. Revalidation task: ' + taskKey : '') +
    '. A ' + (f.source ? 'document edit' : 'PR') + ' is a signal, not proof: it may not change what the system does. Approved by a human reviewer.'
  );
}

export async function approveFinding(id, { createTask = false, actor = 'unknown' } = {}) {
  const f = await getFinding(id);
  if (!f) return fail(404, 'finding not found');
  if (f.status !== 'pending') return fail(409, 'already ' + f.status);

  const results = [];
  let taskKey = null;
  if (createTask && f.affectedIssues.length) {
    const project = f.affectedIssues[0].split('-')[0];
    const res = await jira('POST', route`/rest/api/3/issue`, {
      fields: {
        project: { key: project },
        issuetype: { name: 'Task' },
        summary: ('Revalidate assumption ' + f.assumptionId + ': ' + f.claim).slice(0, 250),
        description: adf(buildComment(f, null)),
        labels: ['assumptionwatch'],
      },
    });
    if (res.ok) taskKey = (await res.json()).key;
    results.push({ task: taskKey, status: res.status });
  }
  const text = buildComment(f, taskKey);
  for (const key of f.affectedIssues) {
    const res = await jira('POST', route`/rest/api/3/issue/${key}/comment`, { body: adf(text) });
    results.push({ issue: key, status: res.status });
  }
  await updateFinding(id, { ...f, status: 'approved', decidedAt: new Date().toISOString(), decidedBy: actor, taskKey, jira: results });
  await addAudit({ by: actor, action: 'approve', ref: id, detail: taskKey ? 'task ' + taskKey : 'comment only' });
  return done({ status: 'approved', taskKey, jira: results });
}

export async function dismissFinding(id, { reason = '', actor = 'unknown' } = {}) {
  if (!reason.trim()) return fail(400, 'a reason is required to dismiss');
  const f = await getFinding(id);
  if (!f) return fail(404, 'finding not found');
  if (f.status !== 'pending') return fail(409, 'already ' + f.status);
  await updateFinding(id, { ...f, status: 'dismissed', reason, decidedAt: new Date().toISOString(), decidedBy: actor });
  await addAudit({ by: actor, action: 'dismiss', ref: id, detail: reason });
  return done({ status: 'dismissed' });
}

function nextId(entities, prefix) {
  const nums = entities.filter((e) => e.id.startsWith(prefix + '-')).map((e) => parseInt(e.id.slice(2), 10) || 0);
  return prefix + '-' + String((nums.length ? Math.max(...nums) : 0) + 1).padStart(3, '0');
}

export async function createAssumption(p, actor = 'unknown') {
  const claim = (p.claim || '').trim();
  const condition = (p.condition || '').trim();
  const terms = (p.terms || '').split(',').map((s) => s.trim()).filter(Boolean);
  const paths = (p.paths || '').split(',').map((x) => x.trim()).filter(Boolean);
  const sourceInput = (p.source || '').trim();
  const sourcePage = sourceInput ? pageIdFromInput(sourceInput) : null;
  const issues = (p.issues || '').split(',').map((s) => s.trim().toUpperCase()).filter(Boolean);
  if (!claim) return fail(400, 'claim is required');
  if (!condition) return fail(400, 'verification condition is required');
  if (terms.length === 0) return fail(400, 'at least one watched term is required');
  if (sourceInput && !sourcePage) return fail(400, 'source must be a Confluence page URL (containing /pages/<id>) or a numeric page id');
  const bad = issues.find((k) => !ISSUE_RE.test(k));
  if (bad) return fail(400, 'not a Jira issue key: ' + bad);
  for (const k of issues) {
    const res = await jira('GET', route`/rest/api/3/issue/${k}?fields=summary`);
    if (!res.ok) return fail(400, 'Jira issue not found: ' + k);
  }

  const model = await loadModel();
  const id = nextId(model.entities, 'A');
  const base = { title: claim, date: new Date().toISOString().slice(0, 10), tags: [], body: '', filePath: '' };
  await putEntity({ ...base, id, type: 'assumption', status: 'unvalidated' });
  await putMeta(id, {
    owner: (p.owner || '').trim() || 'unassigned',
    source: sourcePage ? { type: 'confluence', ref: sourcePage, url: sourceInput } : { type: 'manual', ref: '' },
    version: 1,
    verificationCondition: { description: condition, watchTerms: terms, ...(paths.length ? { paths } : {}) },
    linkedIssues: issues,
    history: [],
  });
  let decisionId = null;
  const dTitle = (p.decision || '').trim();
  if (dTitle) {
    decisionId = nextId(model.entities, 'D');
    await putEntity({ ...base, id: decisionId, title: dTitle, type: 'decision', status: 'accepted', driven_by: [id], enables: [], depends_on: [], affects: [] });
    await putMeta(decisionId, { linkedIssues: issues });
  }
  await addAudit({ by: actor, action: 'create-assumption', ref: id, detail: claim });
  return done({ id, decisionId });
}

export async function recordOutcome(p, actor = 'unknown') {
  if (!OUTCOMES.includes(p.outcome)) return fail(400, 'outcome must be one of ' + OUTCOMES.join(', '));
  const rationale = (p.rationale || '').trim();
  if (!rationale) return fail(400, 'a rationale is required');
  const model = await loadModel();
  const e = model.entities.find((x) => x.id === p.id && x.type === 'assumption');
  if (!e) return fail(404, 'assumption not found');
  const meta = { ...model.meta[e.id] };
  const next = { ...e };

  if (p.outcome === 'valid') next.status = 'validated';
  if (p.outcome === 'invalid' || p.outcome === 'superseded') next.status = 'invalidated'; // stops being watched
  if (p.outcome === 'revised') {
    next.status = 'unvalidated';
    if ((p.newClaim || '').trim()) next.title = p.newClaim.trim();
    const terms = (p.newTerms || '').split(',').map((s) => s.trim()).filter(Boolean);
    if (terms.length) meta.verificationCondition = { ...meta.verificationCondition, watchTerms: terms };
    meta.version = (meta.version || 1) + 1;
  }
  meta.history = [...(meta.history || []), {
    at: new Date().toISOString(), by: actor, outcome: p.outcome, rationale, version: meta.version || 1,
    previousClaim: e.title,
  }];
  meta.outcome = p.outcome;
  await putEntity(next);
  await putMeta(e.id, meta);
  await addAudit({ by: actor, action: 'outcome:' + p.outcome, ref: e.id, detail: rationale });
  return done({ id: e.id, status: next.status, version: meta.version || 1 });
}

// Explicit, user-triggered sample data (never an automatic side effect of reading
// state, and no hardcoded Jira issue keys: the samples are unlinked — see seed.js).
// Refuses to run if any assumption already exists, so it is safe to expose on the page.
// Known benign limitation: two SIMULTANEOUS calls on an empty app can both pass the
// existence check and write identical sample data twice (same keys, same values) plus
// a duplicate audit row. Sequential double-clicks are rejected, nothing else can be
// affected, and an atomic FAIL_IF_EXISTS guard would close it if ever needed.
export async function seedSample(actor = 'unknown') {
  const model = await loadModel();
  if (model.entities.some((e) => e.type === 'assumption')) {
    return fail(409, 'assumptions already exist; sample data can only be loaded into an empty app');
  }
  for (const e of SEED_ENTITIES) await putEntity(e);
  for (const [id, m] of Object.entries(SEED_META)) await putMeta(id, m);
  console.log('SAMPLE DATA LOADED', SEED_ENTITIES.length);
  await addAudit({ by: actor, action: 'seed-sample', ref: 'sample-data', detail: SEED_ENTITIES.length + ' entities' });
  return done({ seeded: SEED_ENTITIES.length });
}

export async function loadState() {
  const model = await loadModel();
  const findings = (await listFindings()).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  const assumptions = model.entities.filter((e) => e.type === 'assumption').map((e) => ({
    id: e.id, claim: e.title, status: e.status, meta: model.meta[e.id] || {},
    decisions: model.entities.filter((d) => d.type === 'decision' && (d.driven_by || []).includes(e.id)).map((d) => ({ id: d.id, title: d.title })),
  }));
  return { findings, assumptions, audit: (await listAudit()).slice(0, 25) };
}
