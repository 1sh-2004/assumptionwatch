// Signing helper unit tests (deterministic given the fixed inputs).
import { signBody, signedHeaders } from '../src/sign.js';
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const utf8 = (s) => new TextEncoder().encode(s);
const hexB = (x) => Uint8Array.from({ length: x.length / 2 }, (_, i) => parseInt(x.slice(i * 2, i * 2 + 2), 16));

const SECRET = 'unit-test-sign-secret';
const BODY = '{"pr":{"id":1},"diff":"- x"}';
const h = await signBody(SECRET, BODY);

ok(/^\d+$/.test(h.timestamp) && /^[0-9a-f]{32}$/.test(h.nonce) && /^[0-9a-f]{64}$/.test(h.signature),
  'timestamp is unix seconds, nonce 32 hex, signature 64 hex');
{
  const key = await crypto.subtle.importKey('raw', utf8(SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  const good = await crypto.subtle.verify('HMAC', key, hexB(h.signature), utf8(h.timestamp + '\n' + h.nonce + '\n' + BODY));
  const tampered = await crypto.subtle.verify('HMAC', key, hexB(h.signature), utf8(h.timestamp + '\n' + h.nonce + '\n' + BODY + 'x'));
  ok(good === true && tampered === false, 'signature verifies over the exact signing string and rejects a changed body');
}
{
  const h2 = await signBody(SECRET, BODY);
  ok(h2.nonce !== h.nonce && h2.signature !== h.signature, 'two calls produce different nonces and signatures');
}
{
  let threw = false;
  try { await signBody('', BODY); } catch (e) { threw = true; }
  ok(threw, 'signing with an empty secret throws (never sign with nothing)');
}
const headers = signedHeaders(h);
ok(headers['x-aw-timestamp'] === h.timestamp && headers['x-aw-nonce'] === h.nonce &&
  headers['x-aw-signature'] === h.signature && headers['Content-Type'] === 'application/json',
  'signedHeaders maps the auth fields onto the request headers');
