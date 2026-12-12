globalThis.__sent = []; globalThis.__confCalls = [];
export const route = (s, ...v) => s.reduce((a, p, i) => a + p + (v[i] ?? ''), '');
const PAGES = {
  'v3': { id: '555', title: 'Design', version: { number: 3 }, body: { storage: { value: '<p>keeps customer_email</p>' } }, _links: { base: 'https://x.atlassian.net/wiki', webui: '/spaces/P/pages/555' } },
  'v2': { id: '555', title: 'Design', version: { number: 2 }, body: { storage: { value: '<p>keeps customer_email</p><p>and amount</p>' } } },
};
export default { asApp: () => ({ requestConfluence: async (path) => {
  globalThis.__confCalls.push(path);
  if (globalThis.__confFail) return { ok: false, status: 503, json: async () => ({}) };
  const v = path.includes('version=2') ? 'v2' : 'v3';
  return { ok: true, status: 200, json: async () => PAGES[v] };
} }) };
export const fetch = async (url, opts) => { globalThis.__sent.push({ url, headers: opts.headers, raw: opts.body, body: JSON.parse(opts.body) }); return { ok: true, status: 200, text: async () => '{}' }; };
