import { kvs, WhereConditions } from '@forge/kvs';

// Keys:  entity:<id>   ARC-shaped entity
//        meta:<id>     brief fields (owner, verification condition, linked issues, version)
//        finding:<prId>:<commit>:<assumptionId>   one finding per PR commit per assumption

async function listByPrefix(prefix) {
  const out = [];
  let cursor;
  do {
    let q = kvs.query().where('key', WhereConditions.beginsWith(prefix)).limit(100);
    if (cursor) q = q.cursor(cursor);
    const page = await q.getMany();
    for (const r of page.results) out.push({ key: r.key, value: r.value });
    cursor = page.nextCursor;
  } while (cursor);
  return out;
}

// Loads {entities, meta}. A fresh installation starts EMPTY: sample data is
// loaded explicitly through actions.seedSample (the page's "Load sample data"
// action), never as a side effect of reading state.
export async function loadModel() {
  const ents = await listByPrefix('entity:');
  const metas = await listByPrefix('meta:');
  const meta = {};
  for (const m of metas) meta[m.key.slice('meta:'.length)] = m.value;
  return { entities: ents.map((e) => e.value), meta };
}

export async function getFinding(id) {
  return kvs.get('finding:' + id);
}

// FAIL_IF_EXISTS makes dedupe atomic: a replayed PR event cannot create a second finding.
// A failed write is either a genuine collision or a storage failure — never guess.
// Read the key back: present -> real duplicate (false); absent -> rethrow the write
// error so the caller fails (a retriable 500 at the webtrigger) instead of silently
// reporting success without the finding.
export async function createFindingOnce(id, finding) {
  try {
    await kvs.set('finding:' + id, finding, { keyPolicy: 'FAIL_IF_EXISTS' });
    return true;
  } catch (e) {
    let existing;
    try {
      existing = await kvs.get('finding:' + id);
    } catch (e2) {
      console.log('FINDING STORAGE ERROR reading after failed write', id);
      throw e2;
    }
    if (existing === undefined) {
      console.log('FINDING STORAGE ERROR writing', id);
      throw e;
    }
    console.log('FINDING EXISTS', id);
    return false;
  }
}

export async function updateFinding(id, finding) {
  await kvs.set('finding:' + id, finding);
}

export async function listFindings() {
  return (await listByPrefix('finding:')).map((r) => ({ id: r.key.slice('finding:'.length), ...r.value }));
}

export async function putEntity(e) {
  await kvs.set('entity:' + e.id, e);
}

export async function putMeta(id, m) {
  await kvs.set('meta:' + id, m);
}

// Audit trail: one immutable record per decision or change.
export async function addAudit(entry) {
  const at = new Date().toISOString();
  await kvs.set('audit:' + at + ':' + Math.random().toString(36).slice(2, 8), { at, ...entry });
}

export async function listAudit() {
  const rows = await listByPrefix('audit:');
  return rows.map((r) => r.value).sort((a, b) => b.at.localeCompare(a.at));
}
