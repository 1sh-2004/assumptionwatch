import { confluenceIngest } from './ingest.mjs';
import { handler as h } from './resolver.mjs';
import { storageToText, pageIdFromInput } from './confluence.mjs';
const calls = globalThis.__calls;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const call = (name, payload) => h[name]({ payload, context: { accountId: 'user-1' } });
const send = (b) => confluenceIngest({ method: 'POST', body: JSON.stringify(b) });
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
ok(r.statusCode === 200 && JSON.parse(r.body).created.length === 1, 'term removed from source page: one finding');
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

// approve a Confluence finding: comment mentions the page, not a PR
calls.length = 0;
r = await call('approve', { id: 'c:555:7:' + aid, createTask: true });
const comment = calls.find((c) => c.path.endsWith('/comment'));
const text = comment.body.body.content[0].content[0].text;
ok(r.ok && text.includes('Confluence page "Payments v1 design"') && text.includes('document edit') && !text.includes('PR #'), 'approve: comment cites the Confluence page, not a PR');
