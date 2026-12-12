// Request signing for AssumptionWatch app-to-app web triggers.
//
// The signer serializes the payload ONCE, signs that exact string, and transmits it
// unchanged. The verifier rebuilds the signing string from the raw request body as
// delivered — never from a re-serialized JSON object — so both sides always see the
// same bytes.
//
// Signing string:  timestamp + '\n' + nonce + '\n' + body
//   timestamp: decimal Unix seconds (verified within a +/- 5 minute window)
//   nonce:     32 hex chars, unique per request (claimed atomically by the verifier)
//   body:       the exact serialized request body
//
// Web Crypto only: importKey + sign. The verifier uses importKey + verify, so no
// custom digest comparison exists anywhere.
//
// Verbatim copy of jira-app/src/sign.js: the two Forge apps share no package
// mechanism (same accepted duplication as retry.js). Keep the copies in sync.
const utf8 = (s) => new TextEncoder().encode(s);
const toHex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

export async function signBody(secret, body) {
  if (!secret) throw new Error('signBody requires a non-empty secret');
  const timestamp = String(Math.floor(Date.now() / 1000));
  const nonce = crypto.randomUUID().replaceAll('-', '');
  const key = await crypto.subtle.importKey('raw', utf8(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signature = toHex(await crypto.subtle.sign('HMAC', key, utf8(timestamp + '\n' + nonce + '\n' + body)));
  return { timestamp, nonce, signature };
}

export function signedHeaders({ timestamp, nonce, signature }) {
  return {
    'Content-Type': 'application/json',
    'x-aw-timestamp': timestamp,
    'x-aw-nonce': nonce,
    'x-aw-signature': signature,
  };
}
