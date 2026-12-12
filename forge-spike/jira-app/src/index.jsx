import { loadModel, createFindingOnce } from './store';
import { evaluateConfluence, confluenceFindingId } from './confluence';
import { evaluate, findingId } from './evidence';
import { verifyIngestRequest } from './auth';
import {
  validateIngestPayload, validateConfluencePayload, wellFormedFindingId,
  MAX_INGEST_BODY_CHARS, MAX_CONFLUENCE_BODY_CHARS,
} from './validate';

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
// Nothing is written to Jira here: a human approves through the Jira page, whose
// resolver actions (resolver.js) run with the signed-in user's context.
// Auth: HMAC-SHA256 over the exact transmitted body (auth.js; signed by the forwarders).
// A duplicate nonce with a matching body hash is NOT skipped: the handler processes
// it idempotently, so a forwarder retry after a crash between the nonce claim and
// the finding write RECOVERS the finding (createFindingOnce absorbs the writes).
export async function ingest(req) {
  if (req.method !== 'POST') return respond(405, { error: 'POST only' });
  const auth = await verifyIngestRequest(req);
  if (!auth.ok) return respond(auth.code, { error: auth.error });
  if (typeof req.body !== 'string' || req.body.length > MAX_INGEST_BODY_CHARS) {
    return respond(413, { error: 'payload too large' });
  }
  let payload;
  try {
    payload = JSON.parse(req.body);
  } catch (e) {
    return respond(400, { error: 'invalid json' });
  }
  const v = validateIngestPayload(payload);
  if (!v.ok) return respond(400, { error: v.error });
  const pr = v.value.pr;
  const model = await loadModel();
  const findings = evaluate(model, v.value.diff, pr);

  const created = [];
  for (const f of findings) {
    const id = findingId(f);
    if (!wellFormedFindingId(id)) continue;
    if (await createFindingOnce(id, f)) created.push(id);
  }
  console.log('FINDINGS', JSON.stringify({ pr: pr.id, evaluated: model.entities.length, created }));
  return respond(200, auth.deduplicated ? { created, deduplicated: true } : { created });
}

// Web trigger 3: receives {page, before, after} from the Confluence trigger. Stores PENDING findings.
// Auth and validation as for aw-ingest; duplicate nonces recover idempotently (see ingest).
export async function confluenceIngest(req) {
  if (req.method !== 'POST') return respond(405, { error: 'POST only' });
  const auth = await verifyIngestRequest(req);
  if (!auth.ok) return respond(auth.code, { error: auth.error });
  if (typeof req.body !== 'string' || req.body.length > MAX_CONFLUENCE_BODY_CHARS) {
    return respond(413, { error: 'payload too large' });
  }
  let payload;
  try {
    payload = JSON.parse(req.body);
  } catch (e) {
    return respond(400, { error: 'invalid json' });
  }
  const v = validateConfluencePayload(payload);
  if (!v.ok) return respond(400, { error: v.error });
  const model = await loadModel();
  const created = [];
  for (const f of evaluateConfluence(model, v.value)) {
    const id = confluenceFindingId(f);
    if (!wellFormedFindingId(id)) continue;
    if (await createFindingOnce(id, f)) created.push(id);
  }
  console.log('CONFLUENCE FINDINGS', JSON.stringify({ page: v.value.page.id, created }));
  return respond(200, auth.deduplicated ? { created, deduplicated: true } : { created });
}
// Review by API was removed in Phase 2 (the unauthenticated aw-review webtrigger):
// listing, approving and dismissing findings happens exclusively through the Jira
// page's resolver actions (resolver.js), which run with the signed-in user's
// context. No public endpoint offers review functionality.
