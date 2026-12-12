globalThis.__calls = globalThis.__calls || [];
import { ingest } from './app.mjs';
import { handler as h } from './resolver.mjs';
import { signBody } from '../src/sign.js';

process.env.AW_INGEST_SECRET = 'unit-test-ingest-secret';
delete process.env.AW_INGEST_SECRET_PREVIOUS;
const calls = globalThis.__calls;
// Commits are 6-hex-char values: the schema now requires a real commit hash shape.
const pr = (commit) => ({ id: 2, title: 'Remove customer_email', source: 'feature/x', destination: 'main', sourceCommit: commit });
const removeDiff = `--- a/payments/schema.json\n+++ b/payments/schema.json\n@@\n-    "amount": "number",\n-    "customer_email": "string"\n+    "amount": "number"`;
const moveDiff = `--- a/payments/p.json\n+++ b/payments/p.json\n@@\n-    "customer_email": "string",\n     "order_id": "string",\n+    "customer_email": "string",`;

// Serialize the payload ONCE and sign the exact transmitted body (mirrors the forwarders).
async function post(fn, payload, o = {}) {
  const body = JSON.stringify(payload);
  const h = await signBody(o.secret || process.env.AW_INGEST_SECRET, body);
  const headers = o.plain ? {} : {
    'x-aw-timestamp': String(o.ts !== undefined ? o.ts : h.timestamp),
    'x-aw-nonce': o.nonce !== undefined ? o.nonce : h.nonce,
    'x-aw-signature': o.sig !== undefined ? o.sig : h.signature,
  };
  const res = await fn({ method: o.method || 'POST', body, headers });
  return { status: res.statusCode, body: JSON.parse(res.body) };
}
// Review operations now go through the RESOLVER (the Jira page's path), with a
// signed-in user context — the unauthenticated aw-review webtrigger was removed.
const rc = (name, payload) => h[name]({ payload, context: { accountId: 'user-1' } });
const state = async () => rc('state', {});
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };

// ---------- fresh install: sample data is an explicit action, never automatic ----------
let sd = await rc('seedSample', {});
ok(sd.ok && sd.seeded === 5, 'seedSample: explicit action loads the sample assumptions and decisions');
sd = await rc('seedSample', {});
ok(!sd.ok && /empty|exist/.test(sd.error), 'seedSample rejected when assumptions already exist');

// ---------- authenticated happy path (previous baseline) ----------
let r = await post(ingest, { pr: pr('aaaa01'), diff: removeDiff });
ok(r.status === 200 && r.body.created.length === 1 && r.body.created[0] === '2:aaaa01:A-001', 'signed removal -> 1 pending finding for A-001 only');
ok(calls.length === 0, 'nothing posted to Jira before approval');
r = await post(ingest, { pr: pr('aaaa01'), diff: removeDiff });
ok(r.body.created.length === 0, 'replayed event (same commit) -> deduped, no new finding');
r = await post(ingest, { pr: pr('aaaa02'), diff: moveDiff });
ok(r.body.created.length === 1, 'new commit with moved line -> new finding');
const list = await state();
const f1 = list.findings.find((f) => f.id === '2:aaaa01:A-001');
const f2 = list.findings.find((f) => f.id === '2:aaaa02:A-001');
ok(f1.verdict === 'potentially_contradicts' && f1.confidence === 'medium', 'removal = potentially_contradicts / medium');
ok(f2.verdict === 'insufficient' && f2.confidence === 'low', 'moved = insufficient / low');
ok(f1.affectedDecisions[0]?.id === 'D-001', "ARC graph impact: D-001 rests on A-001");
ok(f1.evidence.removedLines.some((l) => l.includes('customer_email')), 'evidence cites real removed line');
ok(f1.assumptionVersion === 1, 'finding records assumption version');

// ---------- authentication (aw-ingest) ----------
const bad = (commit) => pr(commit || 'bad001');
r = await post(ingest, { pr: bad(), diff: removeDiff }, { plain: true });
ok(r.status === 401, 'no auth headers -> 401');
r = await post(ingest, { pr: bad('bad002'), diff: removeDiff }, { secret: 'wrong-secret' });
ok(r.status === 401, 'signature made with the wrong secret -> 401');
r = await post(ingest, { pr: bad('bad003'), diff: removeDiff }, { sig: '0'.repeat(64) });
ok(r.status === 401, 'garbage signature value -> 401');
r = await post(ingest, { pr: bad('bad004'), diff: removeDiff }, { nonce: 'n'.repeat(32) });
ok(r.status === 401, 'malformed nonce -> 401');
{
  // signature computed over one body, a different body transmitted
  const h = await signBody(process.env.AW_INGEST_SECRET, JSON.stringify({ pr: pr('bad005'), diff: removeDiff }));
  const res = await ingest({
    method: 'POST',
    body: JSON.stringify({ pr: pr('bad006'), diff: moveDiff }),
    headers: { 'x-aw-timestamp': [h.timestamp], 'x-aw-nonce': [h.nonce], 'x-aw-signature': [h.signature] },
  });
  ok(res.statusCode === 401, 'signature over a different body (tampered) -> 401');
}
r = await post(ingest, { pr: bad('bad007'), diff: removeDiff }, { ts: Math.floor(Date.now() / 1000) - 3600 });
ok(r.status === 401 && /stale/.test(r.body.error), 'timestamp older than the window -> 401 stale');
r = await post(ingest, { pr: bad('bad008'), diff: removeDiff }, { ts: Math.floor(Date.now() / 1000) + 3600 });
ok(r.status === 401 && /stale/.test(r.body.error), 'timestamp in the far future -> 401 stale');
r = await post(ingest, { pr: bad('bad009'), diff: removeDiff }, { method: 'GET' });
ok(r.status === 405, 'GET on ingest -> 405 (POST only)');
{
  const saved = process.env.AW_INGEST_SECRET;
  delete process.env.AW_INGEST_SECRET;
  const rr = await post(ingest, { pr: bad('bad00a'), diff: removeDiff }, { secret: saved });
  ok(rr.status === 500 && /secret/.test(rr.body.error), 'verifier with no configured secret -> 500 config error (fails closed)');
  // only the rotation secret set: still a configuration error, never an auth path
  process.env.AW_INGEST_SECRET_PREVIOUS = 'rotated-old-secret';
  const rp = await post(ingest, { pr: bad('bad010'), diff: removeDiff }, { secret: 'rotated-old-secret' });
  ok(rp.status === 500 && /secret/.test(rp.body.error), 'previous secret alone must not authenticate -> 500 config error');
  delete process.env.AW_INGEST_SECRET_PREVIOUS;
  process.env.AW_INGEST_SECRET = saved;
}
{
  // header casing is irrelevant (HTTP headers are case-insensitive)
  const body = JSON.stringify({ pr: pr('aaaa04'), diff: removeDiff });
  const h = await signBody(process.env.AW_INGEST_SECRET, body);
  const res = await ingest({
    method: 'POST',
    body,
    headers: {
      'X-Aw-Timestamp': h.timestamp,      // mixed case, single-value form
      'x-AW-Nonce': [h.nonce],           // array form
      'X-AW-Signature': h.signature,
    },
  });
  const rb = JSON.parse(res.body);
  ok(res.statusCode === 200 && rb.created.length === 1, 'mixed-case and array-form auth headers -> accepted');
}
{
  // nonce claimed, then reused for a DIFFERENT body, with a valid signature over the reused nonce
  const body1 = JSON.stringify({ pr: pr('feed011'), diff: removeDiff });
  const h1 = await signBody(process.env.AW_INGEST_SECRET, body1);
  const first = await ingest({ method: 'POST', body: body1, headers: { 'x-aw-timestamp': [h1.timestamp], 'x-aw-nonce': [h1.nonce], 'x-aw-signature': [h1.signature] } });
  ok(first.statusCode === 200, 'first nonce use accepted');
  const body2 = JSON.stringify({ pr: pr('feed012'), diff: moveDiff });
  const h2 = await signBody(process.env.AW_INGEST_SECRET, body2);
  // an attacker re-signs the SAME nonce over the new body (the signature covers the nonce)
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(process.env.AW_INGEST_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig2 = [...new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(h2.timestamp + '\n' + h1.nonce + '\n' + body2)))].map((b) => b.toString(16).padStart(2, '0')).join('');
  const second = await ingest({ method: 'POST', body: body2, headers: { 'x-aw-timestamp': [h2.timestamp], 'x-aw-nonce': [h1.nonce], 'x-aw-signature': [sig2] } });
  const sb = JSON.parse(second.body);
  ok(second.statusCode === 401 && /nonce/.test(sb.error), 'nonce reused for a different body -> 401 nonce reuse');
}
{
  // unexpected KVS failure during the nonce claim: NOT a duplicate; retriable 500
  const body = JSON.stringify({ pr: pr('bad013'), diff: removeDiff });
  const h = await signBody(process.env.AW_INGEST_SECRET, body);
  globalThis.__kvsFailNextSet = true;
  const res = await ingest({ method: 'POST', body, headers: { 'x-aw-timestamp': [h.timestamp], 'x-aw-nonce': [h.nonce], 'x-aw-signature': [h.signature] } });
  const rb = JSON.parse(res.body);
  ok(res.statusCode === 500 && /storage/.test(rb.error), 'nonce claim KVS error -> retriable 500 storage unavailable (never "deduplicated")');
}
{
  // crash between the nonce claim and finding persistence: the retry RECOVERS the finding
  const body = JSON.stringify({ pr: pr('feed003'), diff: removeDiff });
  const h = await signBody(process.env.AW_INGEST_SECRET, body);
  const headers = { 'x-aw-timestamp': [h.timestamp], 'x-aw-nonce': [h.nonce], 'x-aw-signature': [h.signature] };
  globalThis.__kvsFailNextQuery = true; // claim succeeds, loadModel fails -> handler throws (a 500 on Forge)
  let threw = false;
  try { await ingest({ method: 'POST', body, headers }); } catch (e) { threw = true; }
  ok(threw, 'failure after the nonce claim -> request fails (500 on Forge)');
  const retry = JSON.parse((await ingest({ method: 'POST', body, headers })).body);
  ok(retry.created.length === 1 && retry.created[0] === '2:feed003:A-001' && retry.deduplicated === true,
    'same-nonce retry after the failure -> idempotent recovery, finding created');
}
{
  // storage failure DURING finding persistence (after a successful nonce claim):
  // the handler must fail (a retriable 500 on Forge), never report success.
  const body = JSON.stringify({ pr: pr('feed004'), diff: removeDiff });
  const h = await signBody(process.env.AW_INGEST_SECRET, body);
  const headers = { 'x-aw-timestamp': [h.timestamp], 'x-aw-nonce': [h.nonce], 'x-aw-signature': [h.signature] };
  globalThis.__kvsFailNextFindingSet = true;
  let threw = false;
  try { await ingest({ method: 'POST', body, headers }); } catch (e) { threw = true; }
  ok(threw, 'KVS failure during finding persistence -> handler fails (retriable), never "created"');
  const retry = JSON.parse((await ingest({ method: 'POST', body, headers })).body);
  ok(retry.created.length === 1 && retry.created[0] === '2:feed004:A-001' && retry.deduplicated === true,
    'same-nonce retry after the persistence failure -> finding eventually persisted');
  const dup = await post(ingest, { pr: pr('feed004'), diff: removeDiff });
  ok(dup.status === 200 && dup.body.created.length === 0, 'genuine duplicate (existing finding, fresh nonce) -> created nothing, no error');
  const after = await state();
  ok(after.findings.filter((f) => f.id === '2:feed004:A-001').length === 1, 'exactly one finding exists for the recovered commit');
}
{
  // nonce claims expire: Forge KVS TTL (SetOptions.ttl) with the FAIL_IF_EXISTS policy
  const body = JSON.stringify({ pr: pr('aaaa05'), diff: moveDiff });
  const h = await signBody(process.env.AW_INGEST_SECRET, body);
  const res = await ingest({ method: 'POST', body, headers: { 'x-aw-timestamp': [h.timestamp], 'x-aw-nonce': [h.nonce], 'x-aw-signature': [h.signature] } });
  const ttl = (globalThis.__kvsTtls || {})[`nonce:${h.nonce}`];
  ok(res.statusCode === 200 && ttl && ttl.value === 15 && ttl.unit === 'MINUTES',
    'nonce claim written with keyPolicy FAIL_IF_EXISTS and a 15-minute TTL');
}
{
  // nonce claim: identical request (same headers) replayed -> absorbed, no new state
  const body = JSON.stringify({ pr: pr('feed001'), diff: moveDiff });
  const h = await signBody(process.env.AW_INGEST_SECRET, body);
  const headers = { 'x-aw-timestamp': [h.timestamp], 'x-aw-nonce': [h.nonce], 'x-aw-signature': [h.signature] };
  const first = JSON.parse((await ingest({ method: 'POST', body, headers })).body);
  const second = JSON.parse((await ingest({ method: 'POST', body, headers })).body);
  ok(first.created.length === 1 && second.created.length === 0 && second.deduplicated === true,
    'same nonce replayed within the window -> absorbed idempotently, no new finding');
}
{
  // rotation: the previous secret is accepted, an unknown third secret is not
  process.env.AW_INGEST_SECRET_PREVIOUS = 'rotated-old-secret';
  let rr = await post(ingest, { pr: pr('feed002'), diff: moveDiff }, { secret: 'rotated-old-secret' });
  ok(rr.status === 200, 'signature from AW_INGEST_SECRET_PREVIOUS -> accepted (rotation window)');
  rr = await post(ingest, { pr: pr('bad00b'), diff: moveDiff }, { secret: 'unknown-third-secret' });
  ok(rr.status === 401, 'signature from an unknown secret -> 401');
  delete process.env.AW_INGEST_SECRET_PREVIOUS;
}

// ---------- payload validation (authenticated but malformed) ----------
r = await post(ingest, { diff: removeDiff });
ok(r.status === 400, 'payload without pr -> 400');
r = await post(ingest, { pr: { ...pr('bad00c'), id: 'abc' }, diff: removeDiff });
ok(r.status === 400, 'non-numeric pr.id -> 400');
r = await post(ingest, { pr: { ...pr('bad00d'), sourceCommit: 'not-a-hash!' }, diff: removeDiff });
ok(r.status === 400, 'pr.sourceCommit that is not a commit hash -> 400');
r = await post(ingest, { pr: pr('bad00e'), diff: 'x'.repeat(50001) });
ok(r.status === 400, 'diff over the forwarder cap -> 400');
r = await post(ingest, { pr: pr('bad00f'), diff: removeDiff, pad: 'y'.repeat(150000) });
ok(r.status === 413, 'body over the size cap -> 413, never parsed');
{
  // no rejected request may leave a finding behind (feed001/002 are the accepted rotation/nonce ones)
  const after = await state();
  ok(after.findings.every((f) => !f.id.includes(':bad')), 'rejected requests stored no findings');
}

// ---------- human review flow through the RESOLVER (the only review path) ----------
r = await rc('approve', { id: '2:aaaa01:A-001', createTask: false });
ok(r.ok && r.status === 'approved' && calls.length === 0, 'approve a sample finding with no linked issues -> approved, nothing written to Jira');
r = await rc('approve', { id: '2:aaaa01:A-001', createTask: false });
ok(!r.ok && /already/.test(r.error) && calls.length === 0, 'second approve rejected, still no Jira write');
r = await rc('dismiss', { id: '2:aaaa02:A-001', reason: 'field moved' });
ok(r.ok && r.status === 'dismissed' && calls.length === 0, 'resolver dismiss -> no Jira write');
{
  const st = await state();
  ok(st.audit.some((a) => a.action === 'approve' && a.by === 'user-1') && st.audit.some((a) => a.action === 'dismiss' && a.by === 'user-1'),
    'audit records the approve and dismiss actions under the Jira user');
  ok(st.audit.some((a) => a.action === 'seed-sample' && a.by === 'user-1'), 'the explicit sample-data load is audited under the Jira user');
  ok(st.audit.every((a) => a.by !== 'web-trigger'), 'no decision is attributed to a web-trigger actor');
}
r = await post(ingest, { pr: pr('aaaa03'), diff: '+++ b/x\n+hello' });
ok(r.body.created.length === 0, 'unrelated diff -> abstain');
