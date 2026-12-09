const store = (globalThis.__kvs = globalThis.__kvs || new Map());
export const kvs = {
  async set(k, v, o) { if (o && o.keyPolicy === 'FAIL_IF_EXISTS' && store.has(k)) throw new Error('exists'); store.set(k, JSON.parse(JSON.stringify(v))); },
  async get(k) { return store.get(k); },
  query() { let pre = '', lim = 100; const q = { where(_f, c) { pre = c.prefix; return q; }, limit(n) { lim = n; return q; }, cursor() { return q; },
    async getMany() { const results = [...store.entries()].filter(([k]) => k.startsWith(pre)).slice(0, lim).map(([key, value]) => ({ key, value })); return { results, nextCursor: undefined }; } }; return q; },
};
export const WhereConditions = { beginsWith: (prefix) => ({ prefix }) };
export const __store = store;
