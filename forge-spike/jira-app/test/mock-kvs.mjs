const store = (globalThis.__kvs = globalThis.__kvs || new Map());
// Recorded so tests can assert TTL options passed to kvs.set. The mock does NOT
// expire values; it only records what the caller asked for.
globalThis.__kvsTtls = globalThis.__kvsTtls || {};
// One-shot fault injection for failure-path tests. Set a flag, the next matching
// KVS operation throws once, then the flag clears itself. No behavior change
// unless a flag is set.
const maybeFail = (flag) => {
  if (globalThis[flag]) {
    globalThis[flag] = false;
    throw new Error('kvs injected failure: ' + flag);
  }
};
export const kvs = {
  async set(k, v, o) {
    maybeFail('__kvsFailNextSet');
    // Targeted injection: fail specifically the finding write (after the nonce claim).
    if (globalThis.__kvsFailNextFindingSet && k.startsWith('finding:')) {
      globalThis.__kvsFailNextFindingSet = false;
      throw new Error('kvs injected failure: __kvsFailNextFindingSet');
    }
    if (o && o.keyPolicy === 'FAIL_IF_EXISTS' && store.has(k)) throw new Error('exists');
    if (o && o.ttl) globalThis.__kvsTtls[k] = JSON.parse(JSON.stringify(o.ttl));
    store.set(k, JSON.parse(JSON.stringify(v)));
  },
  async get(k) {
    maybeFail('__kvsFailNextGet');
    return store.get(k);
  },
  query() {
    let pre = '', lim = 100;
    const q = {
      where(_f, c) { pre = c.prefix; return q; },
      limit(n) { lim = n; return q; },
      cursor() { return q; },
      async getMany() {
        maybeFail('__kvsFailNextQuery');
        const results = [...store.entries()].filter(([k]) => k.startsWith(pre)).slice(0, lim).map(([key, value]) => ({ key, value }));
        return { results, nextCursor: undefined };
      },
    };
    return q;
  },
};
export const WhereConditions = { beginsWith: (prefix) => ({ prefix }) };
export const __store = store;
