// Retry a request a few times when the failure looks temporary.
// Retried: network errors, 429 and any 5xx. Not retried: other 4xx (the request itself is wrong).
// The receiving side ignores a commit it has already judged, so a retry after a lost response is harmless.
export async function withRetry(send, { label = 'request', delaysMs = [0, 2000, 6000], sleep = (ms) => new Promise((r) => setTimeout(r, ms)), log = console.log } = {}) {
  let last = null;
  for (let i = 0; i < delaysMs.length; i++) {
    if (delaysMs[i]) await sleep(delaysMs[i]);
    try {
      const res = await send();
      if (res.ok) {
        log(label, 'ok on attempt', i + 1, res.status);
        return { ok: true, attempts: i + 1, res };
      }
      last = 'status ' + res.status;
      log(label, 'attempt', i + 1, 'failed with', res.status);
      if (res.status >= 400 && res.status < 500 && res.status !== 429) {
        return { ok: false, attempts: i + 1, retried: false, error: last, res };
      }
    } catch (e) {
      last = String(e && e.message ? e.message : e);
      log(label, 'attempt', i + 1, 'error', last);
    }
  }
  log(label, 'FAILED after', delaysMs.length, 'attempts:', last);
  return { ok: false, attempts: delaysMs.length, retried: true, error: last };
}
