import { forward } from './trigger.mjs';
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const hexB = (x) => Uint8Array.from({ length: x.length / 2 }, (_, i) => parseInt(x.slice(i * 2, i * 2 + 2), 16));
const utf8 = (s) => new TextEncoder().encode(s);

process.env.AW_CONFLUENCE_URL = 'https://example.invalid/hook';
process.env.AW_INGEST_SECRET = 'unit-test-ingest-secret';
const SECRET = process.env.AW_INGEST_SECRET;

await forward({ eventType: 'avi:confluence:updated:page', page: { id: '555' } });
const sent = globalThis.__sent;
ok(sent.length === 1 && sent[0].url === 'https://example.invalid/hook', 'forwards once to the Jira-side web trigger');
ok(sent[0].body.page.id === '555' && sent[0].body.page.version === 3 && sent[0].body.page.url === 'https://x.atlassian.net/wiki/spaces/P/pages/555', 'payload carries page id, version and link');
ok(sent[0].body.after === 'keeps customer_email' && sent[0].body.before === 'keeps customer_email\nand amount', 'payload carries the current and the previous version as text');
ok(globalThis.__confCalls.some((p) => p.includes('version=2')), 'previous version requested as version 2');

// ---------- signing (HMAC-SHA256 over the exact transmitted body) ----------
const h0 = sent[0].headers;
ok(/^\d+$/.test(h0['x-aw-timestamp']) && /^[0-9a-f]{32}$/.test(h0['x-aw-nonce']) && /^[0-9a-f]{64}$/.test(h0['x-aw-signature']),
  'forwarded request carries timestamp, nonce and HMAC signature headers');
{
  const key = await crypto.subtle.importKey('raw', utf8(SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  const good = await crypto.subtle.verify('HMAC', key, hexB(h0['x-aw-signature']), utf8(h0['x-aw-timestamp'] + '\n' + h0['x-aw-nonce'] + '\n' + sent[0].raw));
  const tampered = await crypto.subtle.verify('HMAC', key, hexB(h0['x-aw-signature']), utf8(h0['x-aw-timestamp'] + '\n' + h0['x-aw-nonce'] + '\n' + sent[0].raw + ' '));
  ok(good === true && tampered === false, 'signature is an HMAC over the exact transmitted body');
}

await forward({ eventType: 'avi:confluence:updated:page', content: { id: '555' } });
ok(sent.length === 2, 'also reads the page id from a content object');
ok(sent[1].headers['x-aw-nonce'] !== sent[0].headers['x-aw-nonce'] && sent[1].headers['x-aw-signature'] !== sent[0].headers['x-aw-signature'],
  'each forwarded request has a fresh nonce and signature');
await forward({ eventType: 'avi:confluence:updated:page', selfGenerated: true, page: { id: '555' } });
ok(sent.length === 2, 'ignores events the app generated itself');
await forward({ eventType: 'avi:confluence:updated:page' });
ok(sent.length === 2, 'event without a page id: nothing sent, no crash');
globalThis.__confFail = true;
const origLog = console.log; console.log = () => {};
await forward({ eventType: 'avi:confluence:updated:page', page: { id: '555' } });
console.log = origLog;
ok(sent.length === 2, 'Confluence API failing: gives up without sending');
{
  delete process.env.AW_INGEST_SECRET;
  console.log = () => {}; await forward({ eventType: 'avi:confluence:updated:page', page: { id: '555' } }); console.log = origLog;
  ok(sent.length === 2, 'missing AW_INGEST_SECRET: nothing sent (loud config error)');
  process.env.AW_INGEST_SECRET = SECRET;
}
delete process.env.AW_CONFLUENCE_URL;
console.log = () => {}; await forward({ page: { id: '555' } }); console.log = origLog;
ok(sent.length === 2, 'missing URL setting: nothing sent');
