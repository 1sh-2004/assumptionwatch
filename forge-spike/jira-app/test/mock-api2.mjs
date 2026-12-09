globalThis.__calls = []; export const calls = globalThis.__calls;
export const route = (s, ...v) => s.reduce((a, p, i) => a + p + (v[i] ?? ''), '');
let n = 100;
export default { asApp: () => ({ requestJira: async (path, opts) => {
  const body = opts.body ? JSON.parse(opts.body) : null;
  calls.push({ method: opts.method, path, body });
  if (opts.method === 'GET') return { ok: !path.includes('NOPE-9'), status: path.includes('NOPE-9') ? 404 : 200, json: async () => ({}) };
  if (path.endsWith('/issue')) { n += 1; return { ok: true, status: 201, json: async () => ({ key: 'KAN-' + n }) }; }
  return { ok: true, status: 201, json: async () => ({}) };
} }) };
