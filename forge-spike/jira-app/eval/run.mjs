import { CASES } from './cases.mjs';
import { evalModel } from './model.mjs';
import { evaluate } from '../src/evidence.js';

const VERDICT = { potentially_contradicts: 'contradicts', insufficient: 'insufficient' };
const pr = { id: 1, title: 't', source: 's', destination: 'd', sourceCommit: 'c' };
const IDS = ['A-001', 'A-002', 'A-003'];
const LABELS = ['contradicts', 'insufficient', 'none'];

function score(cases) {
  const rows = [];
  for (const c of cases) {
    const got = {};
    for (const f of evaluate(evalModel(), c.diff, pr)) got[f.assumptionId] = VERDICT[f.verdict] || f.verdict;
    for (const id of IDS) rows.push({ c, id, want: c.expect[id] || 'none', got: got[id] || 'none' });
  }
  const m = Object.fromEntries(LABELS.map((w) => [w, Object.fromEntries(LABELS.map((g) => [g, 0]))]));
  for (const r of rows) m[r.want][r.got] += 1;
  const tp = m.contradicts.contradicts;
  const predC = LABELS.reduce((a, w) => a + m[w].contradicts, 0);
  const actC = LABELS.reduce((a, g) => a + m.contradicts[g], 0);
  const notC = rows.filter((r) => r.want !== 'contradicts').length;
  const fpC = predC - tp;
  const fpAny = rows.filter((r) => r.want === 'none' && r.got !== 'none').length;
  const nones = rows.filter((r) => r.want === 'none').length;
  return {
    pairs: rows.length, m, rows,
    precision: predC ? tp / predC : null, recall: actC ? tp / actC : null,
    fpRateContradicts: notC ? fpC / notC : null,
    spuriousAny: nones ? fpAny / nones : null,
    surfaced: actC ? rows.filter((r) => r.want === 'contradicts' && r.got !== 'none').length / actC : null,
    exact: rows.filter((r) => r.want === r.got).length / rows.length,
    tp, predC, actC, fpC, fpAny, nones,
  };
}
const pct = (x) => (x === null ? 'n/a' : (100 * x).toFixed(0) + '%');
function report(name, s, showMiss) {
  console.log(`\n== ${name}: ${s.pairs} case/assumption pairs ==`);
  console.log(`contradicts: predicted ${s.predC}, correct ${s.tp}, actual ${s.actC}`);
  console.log(`precision ${pct(s.precision)} | recall ${pct(s.recall)} | wrongly flagged contradicts ${s.fpC} (${pct(s.fpRateContradicts)} of non-contradict pairs)`);
  console.log(`real breaks surfaced at all (contradicts or insufficient): ${pct(s.surfaced)} | spurious findings on 'none' pairs: ${s.fpAny}/${s.nones} (${pct(s.spuriousAny)}) | exact agreement ${pct(s.exact)}`);
  console.log('confusion (rows = human label, columns = system): ' + LABELS.join(' / '));
  for (const w of LABELS) console.log('  ' + w.padEnd(13) + LABELS.map((g) => String(s.m[w][g]).padStart(3)).join(' '));
  if (showMiss) for (const r of s.rows.filter((x) => x.want !== x.got)) console.log(`  MISS ${r.c.id} ${r.id}: human=${r.want} system=${r.got}  (${r.c.note})`);
}
const which = process.argv[2] || 'all';
const pick = (s) => CASES.filter((c) => c.split === s);
if (which === 'dev' || which === 'all') report('DEV (rules may be tuned on these)', score(pick('dev')), true);
if (which === 'holdout' || which === 'all') report('HOLDOUT (scored once, rules frozen)', score(pick('holdout')), true);
if (which === 'both') { report('ALL', score(CASES), true); }
