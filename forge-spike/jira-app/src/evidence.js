import { buildGraph, getDependents } from './arc-core';
import { parseDiffFiles, evidenceLines, classify, hasTerm } from './match';

// Evidence engine. Rules (from the ArchProof pattern, rewritten for assumptions):
//  - removed lines ARE evidence (a field removal has no added lines);
//  - every cited line is taken from the real diff, never generated;
//  - abstain (no finding) unless a watched term actually appears in a removed line of a code or schema
//    file (not a comment, test, fixture or document) inside the assumption's path scope;
//  - a term that is removed AND re-added is reported as insufficient evidence, low confidence;
//  - each finding records the assumption version it was judged against.
//
// model: { entities, meta }   (see store.js)  -> array of findings (not yet stored)
export function evaluate(model, diff, pr) {
  const files = parseDiffFiles(diff);
  const graph = buildGraph(model.entities);
  const findings = [];

  for (const e of model.entities) {
    if (e.type !== 'assumption' || e.status === 'invalidated') continue;
    const meta = model.meta[e.id];
    const vc = meta && meta.verificationCondition;
    const terms = (vc && vc.watchTerms) || [];
    if (terms.length === 0) continue;

    const { removed, added } = evidenceLines(files, vc.paths);
    const r = classify(terms, removed, added);
    if (r.verdict === 'unrelated') continue; // abstain

    const citedRemoved = removed.filter((l) => r.hits.some((t) => hasTerm(l, t))).map((l) => l.trim());
    const citedAdded = added.filter((l) => r.hits.some((t) => hasTerm(l, t))).map((l) => l.trim());

    // Impact: ARC's graph tells us which decisions rest on this assumption.
    const affectedEntities = getDependents(graph, e.id);
    const issues = new Set(meta.linkedIssues || []);
    for (const a of affectedEntities) {
      for (const k of (model.meta[a.id] && model.meta[a.id].linkedIssues) || []) issues.add(k);
    }

    findings.push({
      assumptionId: e.id,
      assumptionVersion: meta.version || 1,
      claim: e.title,
      verdict: r.verdict,
      confidence: r.verdict === 'potentially_contradicts' ? 'medium' : 'low',
      verificationCondition: vc.description,
      matchedTerms: r.hits,
      evidence: { removedLines: citedRemoved, addedLines: citedAdded },
      affectedDecisions: affectedEntities.map((a) => ({ id: a.id, title: a.title })),
      affectedIssues: [...issues],
      pr: { id: pr.id, title: pr.title, source: pr.source, destination: pr.destination, commit: pr.sourceCommit },
      status: 'pending', // pending -> approved | dismissed
      createdAt: new Date().toISOString(),
    });
  }
  return findings;
}

export function findingId(f) {
  return f.pr.id + ':' + f.pr.commit + ':' + f.assumptionId;
}
