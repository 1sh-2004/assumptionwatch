// Pure matching logic: diff text + assumptions -> findings.
// Assumption shape: see seed.js (verificationCondition.watchTerms is what we match on).

export function parseDiff(diff) {
  const removed = [];
  const added = [];
  for (const line of diff.split('\n')) {
    if (line.startsWith('---') || line.startsWith('+++')) continue;
    if (line.startsWith('-')) removed.push(line.slice(1));
    else if (line.startsWith('+')) added.push(line.slice(1));
  }
  return { removed, added };
}

export function classify(terms, removed, added) {
  const hits = terms.filter((t) => removed.some((l) => l.includes(t)));
  if (hits.length === 0) return { verdict: 'unrelated', hits: [] };
  const stillPresent = hits.filter((t) => added.some((l) => l.includes(t)));
  if (stillPresent.length === hits.length) return { verdict: 'insufficient', hits };
  return { verdict: 'potentially_contradicts', hits };
}
