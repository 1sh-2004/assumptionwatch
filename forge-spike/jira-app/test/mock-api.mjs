globalThis.__calls = []; export const calls = globalThis.__calls;
export const route = (s, ...v) => s.reduce((a, p, i) => a + p + (v[i] ?? ''), '');
export default { asApp: () => ({ requestJira: async (path, opts) => { calls.push({ path, body: JSON.parse(opts.body) }); return { status: 201 }; } }) };
