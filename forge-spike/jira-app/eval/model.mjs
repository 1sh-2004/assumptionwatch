import { SEED_ENTITIES, SEED_META } from '../src/seed.js';
// Evaluation model: the three seeded assumptions. A-001 is scoped to the payments/ directory.
export function evalModel() {
  const meta = JSON.parse(JSON.stringify(SEED_META));
  return { entities: JSON.parse(JSON.stringify(SEED_ENTITIES)), meta };
}
