// Mock @forge/api for the Bitbucket forwarder test: serves a canned PR diff and
// records every forwarded webtrigger request (headers + exact raw body).
globalThis.__sent = [];
globalThis.__bbCalls = [];

export const route = (s, ...v) => s.reduce((a, p, i) => a + p + (v[i] ?? ''), '');

export const fetch = async (url, opts) => {
  globalThis.__sent.push({ url, headers: opts.headers, raw: opts.body });
  return { ok: true, status: 200 };
};

export default {
  asApp: () => ({
    requestBitbucket: async (path) => {
      globalThis.__bbCalls.push(path);
      return {
        ok: true,
        status: 200,
        text: async () => '--- a/payments/schema.json\n+++ b/payments/schema.json\n@@\n-    "customer_email": "string"',
      };
    },
  }),
};
