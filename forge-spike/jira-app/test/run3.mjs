import { confluenceIngest } from './ingest.mjs';
import { handler as h } from './resolver.mjs';
import { storageToText, pageIdFromInput } from './confluence.mjs';
import { signBody } from '../src/sign.js';

process.env.AW_INGEST_SECRET = 'unit-test-ingest-secret';
delete process.env.AW_INGEST_SECRET_PREVIOUS;
const calls = globalThis.__calls;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const call = (name, payload) => h[name]({ payload, context: { accountId: 'user-1' } });
// Serialize once, sign the exact transmitted body (mirrors confluenceTrigger.js).
const send = async (b, o = {}) => {
  const body = JSON.stringify(b);
  const s = await signBody(o.secret || process.env.AW_INGEST_SECRET, body);
  const headers = o.plain ? {} : {
    'x-aw-timestamp': s.timestamp,
    'x-aw-nonce': o.nonce !== undefined ? o.nonce : s.nonce,
    'x-aw-signature': s.signature,
  };
  return confluenceIngest({ method: o.method || 'POST', body, headers });
};
const page = (v) => ({ id: '555', title: 'Payments v1 design', version: v, url: 'https://x.atlassian.net/wiki/spaces/P/pages/555' });

// text conversion
const t = storageToText('<h1>Design</h1><p>The API keeps <strong>customer_email</strong> &amp; order_id.</p><ul><li>one</li><li>two</li></ul><ac:structured-macro ac:name="code"><ac:plain-text-body><![CDATA[x = 1]]></ac:plain-text-body></ac:structured-macro><p>&nbsp;</p>');
ok(t === 'Design\nThe API keeps customer_email & order_id.\none\ntwo\nx = 1', 'storageToText: blocks to lines, entities decoded, macro body kept, empty paragraph dropped');
ok(pageIdFromInput('https://x.atlassian.net/wiki/spaces/P/pages/12345/Title') === '12345' && pageIdFromInput('987') === '987' && pageIdFromInput('nonsense') === null && pageIdFromInput('') === null, 'page id from URL, number, junk, empty');

await call('state', {});
let r = await call('createAssumption', { claim: 'x', condition: 'y', terms: 'customer_email', source: 'not a page' });
ok(!r.ok && /Confluence/.test(r.error), 'create: invalid source rejected');
r = await call('createAssumption', { claim: 'V1 keeps customer_email', condition: 'The design page must keep customer_email', terms: 'customer_email', source: 'https://x.atlassian.net/wiki/spaces/P/pages/555/Design', issues: 'KAN-1', decision: 'Keep v1 contract' });
ok(r.ok, 'create: assumption with a Confluence source');
const aid = r.id;
let s = await call('state', {});
ok(s.assumptions.find((a) => a.id === aid).meta.source.ref === '555', 'source page id stored');

const before = 'Overview\nThe v1 response includes customer_email and amount.\nOwner: payments team';
// term removed from the page
r = await send({ page: page(7), before, after: 'Overview\nThe v1 response includes amount.\nOwner: payments team' });
ok(r.statusCode === 200 && JSON.parse(r.body).created.length === 1, 'signed: term removed from source page: one finding');
s = await call('state', {});
let f = s.findings.find((x) => x.id === 'c:555:7:' + aid);
ok(f.verdict === 'potentially_contradicts' && f.confidence === 'low' && f.source.title === 'Payments v1 design' && f.evidence.removedLines[0].includes('customer_email'), 'finding: potential contradiction, low confidence, cites the removed line and page');
ok(f.affectedDecisions.length === 1 && f.affectedIssues.includes('KAN-1'), 'finding: impact from the graph');

// replay
r = await send({ page: page(7), before, after: 'Overview\nThe v1 response includes amount.\nOwner: payments team' });
ok(JSON.parse(r.body).created.length === 0, 'same page version replayed: no duplicate');
// sentence rewritten, term still present
r = await send({ page: page(8), before, after: 'Overview\nThe v1 response still includes customer_email, now optional.\nThe amount field is unchanged.\nOwner: payments team' });
s = await call('state', {});
f = s.findings.find((x) => x.id === 'c:555:8:' + aid);
ok(f && f.verdict === 'source_changed' && f.evidence.addedLines.length >= 1, 'term still present but sentence rewritten: source_changed');
// edit elsewhere
r = await send({ page: page(9), before, after: 'Overview\nThe v1 response includes customer_email and amount.\nOwner: platform team' });
ok(JSON.parse(r.body).created.length === 0, 'edit that does not touch a watched term: no finding');
// formatting only
r = await send({ page: page(10), before, after: before });
ok(JSON.parse(r.body).created.length === 0, 'identical text (formatting-only save): no finding');
// no previous version
r = await send({ page: page(11), before: null, after: 'anything' });
ok(JSON.parse(r.body).created.length === 0, 'no previous version to compare: abstain');
// other page
r = await send({ page: { ...page(12), id: '999' }, before, after: 'nothing here' });
ok(JSON.parse(r.body).created.length === 0, 'page that is not a registered source: ignored');

// ---------- authentication (aw-confluence-ingest) ----------
const after = 'Overview\nThe v1 response includes amount.\nOwner: payments team';
r = await send({ page: page(13), before, after }, { plain: true });
ok(r.statusCode === 401, 'no auth headers -> 401');
r = await send({ page: page(13), before, after: 'nothing here' }, { secret: 'wrong-secret' });
ok(r.statusCode === 401, 'wrong secret -> 401');
r = await send({ page: page(13), before, after: 'nothing here' }, { method: 'GET' });
ok(r.statusCode === 405, 'GET on confluence ingest -> 405 (POST only)');
{
  // identical request (same nonce) replayed -> absorbed idempotently
  const body = JSON.stringify({ page: page(14), before, after: 'Overview\nThe v1 response includes amount.\nOwner: payments team' });
  const h2 = await signBody(process.env.AW_INGEST_SECRET, body);
  const headers = { 'x-aw-timestamp': [h2.timestamp], 'x-aw-nonce': [h2.nonce], 'x-aw-signature': [h2.signature] };
  const first = JSON.parse((await confluenceIngest({ method: 'POST', body, headers })).body);
  const second = JSON.parse((await confluenceIngest({ method: 'POST', body, headers })).body);
  ok(first.created.length === 1 && second.created.length === 0 && second.deduplicated === true,
    'same nonce replayed -> absorbed idempotently, no new finding');
}

// ---------- payload validation (authenticated but malformed) ----------
r = await send({ page: { ...page(13), url: 'http://evil.example/pages/555' }, before, after });
ok(r.statusCode === 400, 'page.url on a non-Atlassian host -> 400');
r = await send({ page: { ...page(13), url: 'https://notatlassian.net/wiki' }, before, after });
ok(r.statusCode === 400, 'page.url with a lookalike host -> 400');
r = await send({ page: { ...page(13), id: '55a' }, before, after });
ok(r.statusCode === 400, 'non-numeric page.id -> 400');
r = await send({ page: { ...page(13), version: 0 }, before, after });
ok(r.statusCode === 400, 'page.version below 1 -> 400');
r = await send({ page: { ...page(13), version: null }, before, after });
ok(r.statusCode === 400, 'page.version null -> 400 (the forwarder always sends a version)');
{
  const { version, ...noVersion } = page(13);
  r = await send({ page: noVersion, before, after });
  ok(r.statusCode === 400, 'page.version missing -> 400');
}
r = await send({ page: page(13), before: 'x'.repeat(60001), after });
ok(r.statusCode === 400, 'before text over the cap -> 400');
r = await send({ page: page(13) });
ok(r.statusCode === 400, 'missing after text -> 400');
{
  // header casing is irrelevant, single-value or array forms both accepted
  const body = JSON.stringify({ page: page(15), before, after });
  const s = await signBody(process.env.AW_INGEST_SECRET, body);
  const res = await confluenceIngest({
    method: 'POST',
    body,
    headers: { 'X-Aw-Timestamp': s.timestamp, 'x-AW-Nonce': [s.nonce], 'X-AW-Signature': s.signature },
  });
  ok(res.statusCode === 200, 'mixed-case and array-form auth headers -> accepted');
}
{
  // nonce reused for a different body, with a valid signature over the reused nonce
  const body1 = JSON.stringify({ page: page(16), before, after });
  const s1 = await signBody(process.env.AW_INGEST_SECRET, body1);
  const first = await confluenceIngest({ method: 'POST', body: body1, headers: { 'x-aw-timestamp': [s1.timestamp], 'x-aw-nonce': [s1.nonce], 'x-aw-signature': [s1.signature] } });
  ok(first.statusCode === 200, 'first nonce use accepted');
  const body2 = JSON.stringify({ page: page(17), before, after });
  const s2 = await signBody(process.env.AW_INGEST_SECRET, body2);
  // an attacker re-signs the SAME nonce over the new body (the signature covers the nonce)
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(process.env.AW_INGEST_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig2 = [...new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(s2.timestamp + '\n' + s1.nonce + '\n' + body2)))].map((b) => b.toString(16).padStart(2, '0')).join('');
  const second = await confluenceIngest({ method: 'POST', body: body2, headers: { 'x-aw-timestamp': [s2.timestamp], 'x-aw-nonce': [s1.nonce], 'x-aw-signature': [sig2] } });
  const sb = JSON.parse(second.body);
  ok(second.statusCode === 401 && /nonce/.test(sb.error), 'nonce reused for a different body -> 401 nonce reuse');
}
{
  // no rejected request may leave a finding behind (page 16 was accepted and stored)
  s = await call('state', {});
  ok(s.findings.some((x) => x.id === 'c:555:16:' + aid) && !s.findings.some((x) => x.id === 'c:555:13:' + aid) && !s.findings.some((x) => x.id === 'c:555:17:' + aid),
    'rejected confluence requests stored no findings (accepted ones did)');
}
{
  // storage failure during Confluence finding persistence: retriable, then recovered
  const body = JSON.stringify({ page: page(18), before, after });
  const sg = await signBody(process.env.AW_INGEST_SECRET, body);
  const headers = { 'x-aw-timestamp': [sg.timestamp], 'x-aw-nonce': [sg.nonce], 'x-aw-signature': [sg.signature] };
  globalThis.__kvsFailNextFindingSet = true;
  let threw = false;
  try { await confluenceIngest({ method: 'POST', body, headers }); } catch (e) { threw = true; }
  ok(threw, 'confluence: KVS failure during finding persistence -> handler fails (retriable)');
  const retry = JSON.parse((await confluenceIngest({ method: 'POST', body, headers })).body);
  ok(retry.created.length === 1 && retry.deduplicated === true, 'confluence: same-nonce retry -> finding eventually persisted');
  s = await call('state', {});
  ok(s.findings.filter((x) => x.id === 'c:555:18:' + aid).length === 1, 'confluence: exactly one finding for the recovered page version');
}

// approve a Confluence finding: comment mentions the page, not a PR
calls.length = 0;
r = await call('approve', { id: 'c:555:7:' + aid, createTask: true });
const comment = calls.find((c) => c.path.endsWith('/comment'));
const text = comment.body.body.content[0].content[0].text;
ok(r.ok && text.includes('Confluence page "Payments v1 design"') && text.includes('document edit') && !text.includes('PR #'), 'approve: comment cites the Confluence page, not a PR');
