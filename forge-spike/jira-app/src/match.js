// Pure matching logic: diff text + watched terms -> verdict.
//
// Rules, each added because a labelled case showed the need (see eval/):
//  - diffs are parsed per file, so a removed line that starts with "--" is not mistaken for a file header;
//  - a watched term matches only as a whole identifier ("order_id" does not match "reorder_id");
//  - comment lines are ignored;
//  - lines in test, fixture, documentation and changelog files are ignored;
//  - an assumption can limit itself to path prefixes.

export function parseDiffFiles(diff) {
  const lines = diff.split('\n');
  const files = [];
  let cur = null;
  let inHunk = false;
  const start = (path) => {
    cur = { path, removed: [], added: [] };
    files.push(cur);
    inHunk = false;
  };
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (l.startsWith('diff --git ')) {
      const m = l.match(/ b\/(.+)$/);
      start(m ? m[1] : '');
      continue;
    }
    const nextIsPlus = lines[i + 1] !== undefined && lines[i + 1].startsWith('+++ ');
    const afterIsHunk = lines[i + 2] !== undefined && lines[i + 2].startsWith('@@');
    if (l.startsWith('--- ') && nextIsPlus && afterIsHunk) {
      // file header (works with or without a "diff --git" line before it)
      const plus = lines[i + 1].slice(4).replace(/^b\//, '').trim();
      if (!cur || inHunk || (cur.path && cur.path !== plus && plus !== '/dev/null')) start(plus);
      else if (!cur.path) cur.path = plus;
      inHunk = false;
      i += 1;
      continue;
    }
    if (l.startsWith('@@')) {
      if (!cur) start('');
      inHunk = true;
      continue;
    }
    if (!inHunk || !cur) continue;
    if (l.startsWith('-')) cur.removed.push(l.slice(1));
    else if (l.startsWith('+')) cur.added.push(l.slice(1));
  }
  return files;
}

// Kept for callers that want one flat list.
export function parseDiff(diff) {
  const files = parseDiffFiles(diff);
  return { removed: files.flatMap((f) => f.removed), added: files.flatMap((f) => f.added) };
}

const NON_EVIDENCE_PATH = /(^|\/)(tests?|__tests__|spec|specs|fixtures?|docs?|documentation)\//i;
const NON_EVIDENCE_FILE = /\.(test|spec)\.[a-z0-9]+$|\.mdx?$|(^|\/)(CHANGELOG|README|LICENSE)[^/]*$/i;
export function isEvidencePath(path) {
  return !(NON_EVIDENCE_PATH.test(path) || NON_EVIDENCE_FILE.test(path));
}

export function isCommentLine(line) {
  const t = line.trim();
  return t.startsWith('//') || t.startsWith('#') || t.startsWith('/*') || t.startsWith('*') ||
    t.startsWith('--') || t.startsWith('<!--') || t.startsWith(';');
}

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export function hasTerm(line, term) {
  return new RegExp('(^|[^A-Za-z0-9_])' + esc(term) + '(?![A-Za-z0-9_])').test(line);
}

export function inScope(path, prefixes) {
  if (!prefixes || prefixes.length === 0) return true;
  return prefixes.some((p) => path.startsWith(p));
}

// Lines that count as evidence for one assumption.
export function evidenceLines(files, prefixes) {
  const removed = [];
  const added = [];
  for (const f of files) {
    if (!inScope(f.path, prefixes) || !isEvidencePath(f.path)) continue;
    for (const l of f.removed) if (!isCommentLine(l)) removed.push(l);
    for (const l of f.added) if (!isCommentLine(l)) added.push(l);
  }
  return { removed, added };
}

export function classify(terms, removed, added) {
  const hits = terms.filter((t) => removed.some((l) => hasTerm(l, t)));
  if (hits.length === 0) return { verdict: 'unrelated', hits: [] };
  const stillPresent = hits.filter((t) => added.some((l) => hasTerm(l, t)));
  if (stillPresent.length === hits.length) return { verdict: 'insufficient', hits };
  return { verdict: 'potentially_contradicts', hits };
}
