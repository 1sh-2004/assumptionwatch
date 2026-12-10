import { loadModel, createFindingOnce, listFindings } from './store';
import { evaluateConfluence, confluenceFindingId } from './confluence';
import { approveFinding, dismissFinding } from './actions';
import { evaluate, findingId } from './evidence';

export async function run(event, context) {
  console.log('JIRA EVENT', event.eventType, event.issue && event.issue.key);
}

function respond(statusCode, obj) {
  return {
    statusCode,
    headers: { 'Content-Type': ['application/json'] },
    body: JSON.stringify(obj, null, 2),
  };
}

// Web trigger 1: receives {pr, diff} from the Bitbucket app. Stores PENDING findings.
// Nothing is written to Jira here: a human approves first (see review).
export async function ingest(req) {
  let payload;
  try {
    payload = JSON.parse(req.body);
  } catch (e) {
    return respond(400, { error: 'invalid json' });
  }
  const pr = payload.pr || {};
  const model = await loadModel();
  const findings = evaluate(model, payload.diff || '', pr);

  const created = [];
  for (const f of findings) {
    const id = findingId(f);
    if (await createFindingOnce(id, f)) created.push(id);
  }
  console.log('FINDINGS', JSON.stringify({ pr: pr.id, evaluated: model.entities.length, created }));
  return respond(200, { created });
}

// Web trigger 3: receives {page, before, after} from the Confluence trigger. Stores PENDING findings.
export async function confluenceIngest(req) {
  let payload;
  try {
    payload = JSON.parse(req.body);
  } catch (e) {
    return respond(400, { error: 'invalid json' });
  }
  const model = await loadModel();
  const created = [];
  for (const f of evaluateConfluence(model, payload)) {
    const id = confluenceFindingId(f);
    if (await createFindingOnce(id, f)) created.push(id);
  }
  console.log('CONFLUENCE FINDINGS', JSON.stringify({ page: payload.page && payload.page.id, created }));
  return respond(200, { created });
}

// Web trigger 2: review by API (the Jira page uses the same actions).
export async function review(req) {
  if (req.method === 'GET') return respond(200, { findings: await listFindings() });
  let body;
  try {
    body = JSON.parse(req.body);
  } catch (e) {
    return respond(400, { error: 'invalid json' });
  }
  let r;
  if (body.decision === 'dismiss') r = await dismissFinding(body.id, { reason: body.reason, actor: 'web-trigger' });
  else if (body.decision === 'approve') r = await approveFinding(body.id, { createTask: !!body.createTask, actor: 'web-trigger' });
  else return respond(400, { error: 'decision must be approve or dismiss' });
  return r.ok ? respond(200, r) : respond(r.code, { error: r.error });
}
