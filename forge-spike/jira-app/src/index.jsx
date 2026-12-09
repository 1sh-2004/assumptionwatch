import api, { route } from '@forge/api';

export async function run(event, context) {
  console.log('JIRA EVENT', event.eventType, event.issue && event.issue.key);
}

// Hardcoded for the spike. The real product stores assumptions.
const ASSUMPTION = {
  id: 'A-001',
  claim: 'The Payments API maintains backward compatibility with v1 clients.',
  watchedFields: ['customer_email'],
  linkedIssues: ['KAN-1'], // change to your Jira issue key
};

function classify(diff) {
  const removed = [];
  const added = [];
  for (const line of diff.split('\n')) {
    if (line.startsWith('---') || line.startsWith('+++')) continue;
    if (line.startsWith('-')) removed.push(line.slice(1));
    else if (line.startsWith('+')) added.push(line.slice(1));
  }
  const hits = ASSUMPTION.watchedFields.filter((f) => removed.some((l) => l.includes(f)));
  if (hits.length === 0) return { verdict: 'unrelated', hits: [], removed };
  const stillPresent = hits.filter((f) => added.some((l) => l.includes(f)));
  if (stillPresent.length === hits.length) return { verdict: 'insufficient', hits, removed };
  return { verdict: 'potentially_contradicts', hits, removed };
}

function respond(statusCode, obj) {
  return {
    statusCode,
    headers: { 'Content-Type': ['application/json'] },
    body: JSON.stringify(obj),
  };
}

function adf(text) {
  return {
    type: 'doc',
    version: 1,
    content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
  };
}

export async function ingest(req) {
  let payload;
  try {
    payload = JSON.parse(req.body);
  } catch (e) {
    return respond(400, { error: 'invalid json' });
  }
  const pr = payload.pr || {};
  const result = classify(payload.diff || '');
  console.log('FINDING', JSON.stringify({ pr: pr.id, verdict: result.verdict, hits: result.hits }));
  if (result.verdict === 'unrelated') return respond(200, { verdict: result.verdict });

  const label =
    result.verdict === 'potentially_contradicts'
      ? 'POTENTIAL CONTRADICTION'
      : 'INSUFFICIENT EVIDENCE (field appears moved, not removed)';
  const text =
    'AssumptionWatch spike: ' + label + '. Assumption ' + ASSUMPTION.id + ': "' + ASSUMPTION.claim +
    '" Evidence: PR #' + pr.id + ' "' + pr.title + '" (' + pr.source + ' -> ' + pr.destination + ') ' +
    'changes watched field(s): ' + result.hits.join(', ') + '. Removed line(s): ' +
    result.removed.join(' | ').trim() +
    ' A PR is a signal, not proof: the field may be unused or protected elsewhere. Needs human review.';

  for (const key of ASSUMPTION.linkedIssues) {
    const res = await api.asApp().requestJira(route`/rest/api/3/issue/${key}/comment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ body: adf(text) }),
    });
    console.log('COMMENT', key, res.status);
  }
  return respond(200, { verdict: result.verdict });
}
