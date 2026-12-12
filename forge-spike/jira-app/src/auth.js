import { kvs } from '@forge/kvs';

// HMAC-SHA256 verification for the ingest web triggers. The forwarders
// (bitbucket-app/src/index.jsx and ./confluenceTrigger.js) sign each request with
// ./sign.js; this module is the only place a request is authenticated.
//
// FAIL CLOSED: with no usable secret configured, every request is rejected.
//
// Replay protection — what the timestamp window (+/- 300 s) prevents:
//   - replay of a captured request after the window has passed;
//   - signatures from before a secret rotation staying useful.
// What it does NOT prevent:
//   - a replay of the exact same request WITHIN the window. Those are absorbed
//     idempotently by the atomic nonce claim below and by the FAIL_IF_EXISTS
//     finding dedupe. This is NOT complete replay prevention; it is replay
//     absorption, with recovery (see below).
//
// Nonce claims: each claim stores the timestamp and a SHA-256 hash of the exact
// authenticated request body. On a claim write failure we read the claim back:
//   - claim present, same body hash  -> idempotent duplicate. The caller still
//     processes the request; createFindingOnce absorbs the writes, so a retry
//     after a crash BETWEEN the claim and the finding write RECOVERS the finding
//     instead of losing it (the crash window is closed, not just documented).
//   - claim present, different body hash -> the nonce was reused for a different
//     payload. Rejected with 401 (a duplicate nonce is never processed blindly).
//   - claim absent -> the failure was an unexpected KVS error, not a collision.
//     Rejected with a retriable 500; a storage failure is never reported as a
//     duplicate nonce.
//
// Secrets: AW_INGEST_SECRET (current) and optionally AW_INGEST_SECRET_PREVIOUS
// (accepted during rotation, never signed with). A missing current secret is a
// configuration error even if the rotation secret alone is set. No secret
// material is ever logged.

const WINDOW_SECONDS = 300;
const TIMESTAMP_RE = /^\d{1,12}$/;
const NONCE_RE = /^[0-9a-f]{32}$/;
const SIGNATURE_RE = /^[0-9a-f]{64}$/;

const utf8 = (s) => new TextEncoder().encode(s);
const hexBytes = (h) => Uint8Array.from({ length: h.length / 2 }, (_, i) => parseInt(h.slice(i * 2, i * 2 + 2), 16));
const toHex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

// HTTP headers are case-insensitive: match by lowercased name, and accept either
// a single value or an array of values (both Forge request representations).
const header = (req, name) => {
  const headers = req.headers || {};
  const target = name.toLowerCase();
  const pick = (v) => (Array.isArray(v) ? v[0] : v);
  if (headers[target] !== undefined) return pick(headers[target]);
  for (const k of Object.keys(headers)) {
    if (k.toLowerCase() === target) return pick(headers[k]);
  }
  return undefined;
};

async function verifies(secret, body, ts, nonce, signature) {
  const key = await crypto.subtle.importKey('raw', utf8(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  return crypto.subtle.verify('HMAC', key, hexBytes(signature), utf8(ts + '\n' + nonce + '\n' + body));
}

async function bodyHashHex(body) {
  return toHex(await crypto.subtle.digest('SHA-256', utf8(body)));
}

export async function verifyIngestRequest(req) {
  const ts = header(req, 'x-aw-timestamp');
  const nonce = header(req, 'x-aw-nonce');
  const signature = header(req, 'x-aw-signature');

  if (!TIMESTAMP_RE.test(ts || '') || !NONCE_RE.test(nonce || '') || !SIGNATURE_RE.test(signature || '')) {
    console.log('AUTH REJECTED aw-ingest: malformed auth headers');
    return { ok: false, code: 401, error: 'unauthorized' };
  }
  const now = Math.floor(Date.now() / 1000);
  if (Math.abs(now - parseInt(ts, 10)) > WINDOW_SECONDS) {
    console.log('AUTH REJECTED aw-ingest: stale timestamp');
    return { ok: false, code: 401, error: 'stale timestamp' };
  }

  // A missing current secret is a configuration error even when the rotation
  // secret alone is set: the previous secret must never authenticate by itself.
  const currentSecret = process.env.AW_INGEST_SECRET;
  if (!currentSecret) {
    console.log('AUTH CONFIG ERROR AW_INGEST_SECRET is not set', process.env.AW_INGEST_SECRET_PREVIOUS ? '(only the rotation secret is configured)' : '');
    return { ok: false, code: 500, error: 'secret not configured' };
  }

  // The signing string is rebuilt from the raw body exactly as delivered. If the
  // platform hands us anything other than the transmitted bytes, verification fails
  // closed (unverified Forge assumption — see the milestone report).
  const body = typeof req.body === 'string' ? req.body : '';
  let authed = false;
  if (await verifies(currentSecret, body, ts, nonce, signature)) {
    authed = true;
  } else if (process.env.AW_INGEST_SECRET_PREVIOUS && await verifies(process.env.AW_INGEST_SECRET_PREVIOUS, body, ts, nonce, signature)) {
    authed = true;
  }
  if (!authed) {
    console.log('AUTH REJECTED aw-ingest: bad signature');
    return { ok: false, code: 401, error: 'unauthorized' };
  }

  // Atomic nonce claim: FAIL_IF_EXISTS makes this a single atomic check-and-set, so
  // concurrent identical requests resolve to exactly one winner. The claim records
  // a hash of the authenticated body so a duplicate nonce can be recovered from
  // only for the exact same payload. Claims are tiny, only authenticated traffic
  // reaches this point, and they expire automatically: Forge KVS supports TTL on
  // set (SetOptions.ttl, @forge/kvs out/interfaces/types.d.ts, combinable with
  // keyPolicy). 15 minutes comfortably exceeds the +/- 5 minute timestamp window,
  // so a claim can never outlive the signatures it guards.
  const claim = { ts: parseInt(ts, 10), at: new Date().toISOString(), bodyHash: await bodyHashHex(body) };
  try {
    await kvs.set('nonce:' + nonce, claim, { keyPolicy: 'FAIL_IF_EXISTS', ttl: { value: 15, unit: 'MINUTES' } });
    return { ok: true, deduplicated: false };
  } catch (e) {
    // The write failed: either a FAIL_IF_EXISTS collision or an unexpected KVS
    // error. The Forge KVS rejection shape is not documented, so tell them apart
    // functionally by reading the claim back (see the header comment).
    let existing;
    try {
      existing = await kvs.get('nonce:' + nonce);
    } catch (e2) {
      console.log('AUTH STORAGE ERROR reading nonce claim');
      return { ok: false, code: 500, error: 'storage unavailable' };
    }
    if (!existing) {
      console.log('AUTH STORAGE ERROR writing nonce claim');
      return { ok: false, code: 500, error: 'storage unavailable' };
    }
    if (typeof existing.bodyHash !== 'string' || existing.bodyHash !== claim.bodyHash) {
      console.log('AUTH REJECTED aw-ingest: nonce reused with a different body');
      return { ok: false, code: 401, error: 'nonce reuse' };
    }
    console.log('NONCE SEEN', nonce, '(same body: idempotent duplicate)');
    return { ok: true, deduplicated: true };
  }
}
