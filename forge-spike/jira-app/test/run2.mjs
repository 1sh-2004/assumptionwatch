import { ingest } from './ingest.mjs';
import { handler as h } from './resolver.mjs';
import { signBody } from '../src/sign.js';
process.env.AW_INGEST_SECRET = 'unit-test-ingest-secret';
delete process.env.AW_INGEST_SECRET_PREVIOUS;
const calls = globalThis.__calls;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const ctx = { accountId: 'user-1' };
const call = (name, payload) => h[name]({ payload, context: ctx });
const pr = (id, commit) => ({ id, title: 'PR ' + id, source: 'feature/x', destination: 'main', sourceCommit: commit });
const rm = (t) => `--- a/payments/f\n+++ b/payments/f\n@@\n-    "${t}": "string"`;
// Serialize once, sign the exact transmitted body (mirrors the Bitbucket forwarder).
const post = async (b) => {
  const body = JSON.stringify(b);
  const s = await signBody(process.env.AW_INGEST_SECRET, body);
  return ingest({ method: 'POST', body, headers: { 'x-aw-timestamp': s.timestamp, 'x-aw-nonce': s.nonce, 'x-aw-signature': s.signature } });
};

let s = await call('state', {});
ok(s.ok && s.assumptions.length === 0 && s.findings.length === 0, 'state: fresh install, no assumptions, no findings');
let r = await call('seedSample', {});
ok(r.ok && r.seeded === 5, 'seedSample: loads the sample assumptions and decisions');
r = await call('seedSample', {});
ok(!r.ok, 'seedSample rejected when assumptions already exist');
s = await call('state', {});
ok(s.assumptions.length === 3 && s.findings.length === 0, 'state: sample assumptions loaded, no findings');

// create assumption
r = await call('createAssumption', { claim: '', condition: 'x', terms: 'a' });
ok(!r.ok, 'create: empty claim rejected');
r = await call('createAssumption', { claim: 'c', condition: 'x', terms: 'a', issues: 'bad key' });
ok(!r.ok && /issue key/.test(r.error), 'create: malformed issue key rejected');
r = await call('createAssumption', { claim: 'c', condition: 'x', terms: 'a', issues: 'NOPE-9' });
ok(!r.ok && /not found/.test(r.error), 'create: nonexistent Jira issue rejected');
r = await call('createAssumption', { claim: 'Invoices keep tax_id', condition: 'tax_id must remain', terms: 'tax_id, vat_id', owner: 'Vansh', issues: 'KAN-1, KAN-2', decision: 'Show tax_id on invoices' });
ok(r.ok && r.id === 'A-004' && r.decisionId === 'D-003', 'create: ids A-004 and D-003');
s = await call('state', {});
const a4 = s.assumptions.find((a) => a.id === 'A-004');
ok(a4.meta.linkedIssues.length === 2 && a4.decisions[0].id === 'D-003', 'created assumption linked to issues and decision');

// new assumption is actually watched; impact flows through ARC graph
await post({ pr: pr(10, 'bbb001'), diff: rm('tax_id') });
s = await call('state', {});
const f = s.findings.find((x) => x.id === '10:bbb001:A-004');
ok(f && f.verdict === 'potentially_contradicts', 'created assumption produces a finding on a matching removal');
ok(f.affectedDecisions[0].id === 'D-003' && f.affectedIssues.includes('KAN-2'), 'finding lists decision and linked issues');

// dismiss needs a reason
r = await call('dismiss', { id: f.id, reason: '  ' });
ok(!r.ok, 'dismiss without reason rejected');

// approve + task
calls.length = 0;
r = await call('approve', { id: f.id, createTask: true });
const created = calls.filter((c) => c.method === 'POST' && c.path.endsWith('/issue'));
const comments = calls.filter((c) => c.path.endsWith('/comment'));
ok(r.ok && created.length === 1 && created[0].body.fields.project.key === 'KAN', 'approve+task: one Jira task in project KAN');
ok(comments.length === 2 && comments[0].body.body.content[0].content[0].text.includes(r.taskKey), 'comments on both linked issues mention the task key');
r = await call('approve', { id: f.id, createTask: true });
ok(!r.ok && /already/.test(r.error), 'second approve rejected');
ok(calls.filter((c) => c.method === 'POST').length === 3, 'no duplicate Jira writes');

// comment-only approve and dismiss with reason
await post({ pr: pr(11, 'bbb002'), diff: rm('order_id') });
calls.length = 0;
r = await call('approve', { id: '11:bbb002:A-002', createTask: false });
ok(r.ok && !calls.some((c) => c.path.endsWith('/issue')), 'approve without task creates no task');
await post({ pr: pr(12, 'bbb003'), diff: rm('token_ttl') });
r = await call('dismiss', { id: '12:bbb003:A-003', reason: 'setting moved to config service' });
s = await call('state', {});
ok(r.ok && s.findings.find((x) => x.id === '12:bbb003:A-003').reason.includes('config'), 'dismiss stores the reason');

// outcomes
r = await call('recordOutcome', { id: 'A-001', outcome: 'nope', rationale: 'x' });
ok(!r.ok, 'outcome: invalid value rejected');
r = await call('recordOutcome', { id: 'A-001', outcome: 'valid', rationale: '' });
ok(!r.ok, 'outcome: rationale required');
r = await call('recordOutcome', { id: 'A-001', outcome: 'revised', rationale: 'field now optional', newClaim: 'v1 clients keep core fields', newTerms: 'order_id, amount' });
s = await call('state', {});
let a1 = s.assumptions.find((a) => a.id === 'A-001');
ok(r.ok && a1.meta.version === 2 && a1.claim.startsWith('v1 clients') && a1.meta.verificationCondition.watchTerms.length === 2, 'revised: version 2, new claim and terms');
ok(a1.meta.history[0].previousClaim.startsWith('The Payments API'), 'revised: history keeps previous claim');
await post({ pr: pr(13, 'bbb004'), diff: rm('amount') });
s = await call('state', {});
ok(s.findings.find((x) => x.id === '13:bbb004:A-001').assumptionVersion === 2, 'new finding judged against version 2');
await call('recordOutcome', { id: 'A-002', outcome: 'invalid', rationale: 'order_id replaced by uuid' });
await post({ pr: pr(14, 'bbb005'), diff: rm('order_id') });
s = await call('state', {});
ok(!s.findings.some((x) => x.id === '14:bbb005:A-002'), 'invalid assumption is no longer watched');
await call('recordOutcome', { id: 'A-003', outcome: 'unresolved', rationale: 'waiting on platform team' });
s = await call('state', {});
ok(s.assumptions.find((a) => a.id === 'A-003').status === 'unvalidated', 'unresolved leaves status unchanged');
ok(s.audit.length === 8 && s.audit[0].by === 'user-1' && s.audit.every((a) => a.ref), 'audit trail: 8 real actions (incl. the sample-data load), rejected attempts leave none, user recorded');

// path scope on a created assumption
r = await call('createAssumption', { claim: 'Ledger keeps entry_id', condition: 'entry_id stays', terms: 'entry_id', paths: 'ledger/', issues: 'KAN-1' });
ok(r.ok, 'create with path scope');
await post({ pr: pr(20, 'bbb101'), diff: '--- a/other/x.sql\n+++ b/other/x.sql\n@@\n-  entry_id INT,' });
await post({ pr: pr(21, 'bbb102'), diff: '--- a/ledger/x.sql\n+++ b/ledger/x.sql\n@@\n-  entry_id INT,' });
s = await call('state', {});
ok(!s.findings.some((x) => x.id === '20:bbb101:' + r.id) && s.findings.some((x) => x.id === '21:bbb102:' + r.id), 'path scope: out-of-scope change ignored, in-scope change flagged');
