// Forwarder integration test: runs the real bitbucket-app handler under plain Node
// (see loader.mjs / hooks.mjs) against a mock Forge API, and checks the signed request.
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const utf8 = (s) => new TextEncoder().encode(s);
const hexB = (x) => Uint8Array.from({ length: x.length / 2 }, (_, i) => parseInt(x.slice(i * 2, i * 2 + 2), 16));

process.env.AW_WEBTRIGGER_URL = 'https://example.invalid/hook';
process.env.AW_INGEST_SECRET = 'unit-test-forward-secret';
const SECRET = process.env.AW_INGEST_SECRET;

const { run } = await import('../src/index.jsx');

const WS_UUID = '{11111111-2222-3333-4444-555555555555}';
const event = (over = {}, ws) => ({
  workspace: ws !== undefined ? ws : { uuid: WS_UUID },
  pullrequest: {
    id: 5,
    title: { value: 'Remove customer_email' },
    source: { branch: 'feature/x', commit: { hash: 'abc123def456' } },
    destination: { branch: 'main' },
  },
  repository: { slug: 'repo' },
  ...over,
});

await run(event(), {});
const sent = globalThis.__sent;
ok(sent.length === 1 && sent[0].url === 'https://example.invalid/hook', 'forwards once to the Jira-side web trigger');
ok(globalThis.__bbCalls[0].includes('/2.0/repositories/' + WS_UUID + '/repo/pullrequests/5/diff'),
  'diff fetched using the workspace UUID from the event payload');
const h = sent[0].headers;
ok(/^\d+$/.test(h['x-aw-timestamp']) && /^[0-9a-f]{32}$/.test(h['x-aw-nonce']) && /^[0-9a-f]{64}$/.test(h['x-aw-signature']),
  'forwarded request carries timestamp, nonce and HMAC signature');
{
  const key = await crypto.subtle.importKey('raw', utf8(SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  const good = await crypto.subtle.verify('HMAC', key, hexB(h['x-aw-signature']), utf8(h['x-aw-timestamp'] + '\n' + h['x-aw-nonce'] + '\n' + sent[0].raw));
  const tampered = await crypto.subtle.verify('HMAC', key, hexB(h['x-aw-signature']), utf8(h['x-aw-timestamp'] + '\n' + h['x-aw-nonce'] + '\n' + sent[0].raw + ' '));
  ok(good === true && tampered === false, 'signature is an HMAC over the exact transmitted body');
  const payload = JSON.parse(sent[0].raw);
  ok(payload.pr.id === 5 && payload.pr.title === 'Remove customer_email' && payload.pr.sourceCommit === 'abc123def456' &&
    payload.diff.includes('customer_email'), 'payload carries the pr metadata and the diff');
}
await run({
  workspace: { uuid: WS_UUID },
  pullrequest: { id: 6, title: { value: 'x' }, source: { branch: 'b', commit: { hash: 'def456abc123' } }, destination: { branch: 'main' } },
  repository: { slug: 'repo' },
}, {});
ok(sent.length === 2 && sent[1].headers['x-aw-nonce'] !== h['x-aw-nonce'], 'second event forwarded with a fresh nonce');

// ---------- workspace extraction (from the event payload, no configuration) ----------
const n = sent.length;
await run(event({ selfGenerated: true }), {});
ok(sent.length === n, 'self-generated events ignored');
await run(event({}, {}), {}); // workspace object present but empty
ok(sent.length === n, 'event with an empty workspace object: nothing sent, no crash');
await run(event({}, { uuid: 'not-a-uuid' }), {});
ok(sent.length === n, 'malformed workspace uuid (and no slug fallback): nothing sent');
await run(event({}, { slug: '11111111-2222-3333-4444-555555555555' }), {});
ok(sent.length === n, 'bare (unbraced) UUID in the slug field is rejected, not used as a workspace slug');
await run(event({}, { uuid: '11111111-2222-3333-4444-555555555555' }), {});
ok(sent.length === n, 'bare UUID in the uuid field: nothing sent, no crash');
await run(event({}, { uuid: '}); alert(1)', slug: 'bad slug!!' }), {});
ok(sent.length === n, 'malformed workspace identifiers of every shape: nothing sent');
await run({ ...event(), workspace: undefined }, {}); // key present but undefined
ok(sent.length === n, 'event without a usable workspace field: nothing sent, no crash');
await run(event({}, { slug: 'my-team' }), {});
ok(sent.length === n + 1 && globalThis.__bbCalls[globalThis.__bbCalls.length - 1].includes('/2.0/repositories/my-team/repo/'),
  'slug fallback: a well-formed slug is used for the diff request');

{
  delete process.env.AW_INGEST_SECRET;
  const origLog = console.log; console.log = () => {};
  await run(event(), {});
  console.log = origLog;
  ok(sent.length === n + 1, 'missing AW_INGEST_SECRET: nothing sent (loud config error)');
  process.env.AW_INGEST_SECRET = SECRET;
}
{
  delete process.env.AW_WEBTRIGGER_URL;
  const origLog = console.log; console.log = () => {};
  await run(event(), {});
  console.log = origLog;
  ok(sent.length === n + 1, 'missing URL setting: nothing sent');
}
