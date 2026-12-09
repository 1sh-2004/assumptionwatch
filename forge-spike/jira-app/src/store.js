import { kvs, WhereConditions } from '@forge/kvs';
import { SEED_ENTITIES, SEED_META } from './seed';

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

// Loads {entities, meta}; seeds on first use.
export async function loadModel() {
  let ents = await listByPrefix('entity:');
  if (ents.length === 0) {
    for (const e of SEED_ENTITIES) await kvs.set('entity:' + e.id, e);
    for (const [id, m] of Object.entries(SEED_META)) await kvs.set('meta:' + id, m);
    console.log('SEEDED', SEED_ENTITIES.length);
    ents = await listByPrefix('entity:');
  }
  const metas = await listByPrefix('meta:');
  const meta = {};
  for (const m of metas) meta[m.key.slice('meta:'.length)] = m.value;
  return { entities: ents.map((e) => e.value), meta };
}

export async function getFinding(id) {
  return kvs.get('finding:' + id);
}

// FAIL_IF_EXISTS makes dedupe atomic: a replayed PR event cannot create a second finding.
export async function createFindingOnce(id, finding) {
  try {
    await kvs.set('finding:' + id, finding, { keyPolicy: 'FAIL_IF_EXISTS' });
    return true;
  } catch (e) {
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
