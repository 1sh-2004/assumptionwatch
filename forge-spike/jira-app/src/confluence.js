// Confluence as an evidence source. Pure functions, no Forge imports (testable locally).
//
// Flow: the Confluence trigger (confluenceTrigger.js) fetches the page's current and previous versions,
// turns both into plain text, and forwards them. The Jira side judges them here and stores a pending finding.
// A finding is raised only when the edit touches a watched term, in the same spirit as the code rules:
// most edits to a design page are routine, so abstain unless the change bears on the assumption.
import { hasTerm } from './match';

const ENTITIES = { '&nbsp;': ' ', '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&apos;': "'" };

// Confluence "storage" format (XHTML with macros) -> one trimmed line per block, no empty lines.
export function storageToText(storage) {
  return String(storage || '')
    .replace(/<!\[CDATA\[/g, '')
    .replace(/\]\]>/g, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|li|h[1-6]|tr|div|pre|blockquote|ac:task-body|ac:plain-text-body)>/gi, '\n')
    .replace(/<\/(td|th)>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&(nbsp|amp|lt|gt|quot|#39|apos);/g, (m) => ENTITIES[m] || m)
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');
}

export function pageIdFromInput(input) {
  const s = String(input || '').trim();
  if (!s) return null;
  if (/^\d+$/.test(s)) return s;
  const m = s.match(/\/pages\/(\d+)/);
  return m ? m[1] : null;
}

const lines = (t) => (t ? t.split('\n').filter(Boolean) : []);

// payload: { page: {id, title, version, url}, before: text|null, after: text }
export function evaluateConfluence(model, payload) {
  const { page = {}, before, after = '' } = payload;
  if (!page.id) return [];
  const afterLines = lines(after);
  const hasBefore = typeof before === 'string';
  const beforeLines = lines(before);
  const afterSet = new Set(afterLines);
  const beforeSet = new Set(beforeLines);
  const removed = beforeLines.filter((l) => !afterSet.has(l));
  const added = afterLines.filter((l) => !beforeSet.has(l));
  if (hasBefore && removed.length === 0 && added.length === 0) return []; // formatting-only save

  const findings = [];
  for (const e of model.entities) {
    if (e.type !== 'assumption' || e.status === 'invalidated') continue;
    const meta = model.meta[e.id];
    if (!meta || !meta.source || meta.source.type !== 'confluence' || meta.source.ref !== String(page.id)) continue;
    const vc = meta.verificationCondition || {};
    const terms = vc.watchTerms || [];
    if (terms.length === 0) continue;

    let verdict = null;
    let citedRemoved = [];
    let citedAdded = [];
    if (hasBefore) {
      const gone = terms.filter((t) => beforeLines.some((l) => hasTerm(l, t)) && !afterLines.some((l) => hasTerm(l, t)));
      const touched = (l) => terms.some((t) => hasTerm(l, t));
      if (gone.length > 0) {
        verdict = 'potentially_contradicts';
        citedRemoved = removed.filter((l) => gone.some((t) => hasTerm(l, t)));
      } else if (removed.some(touched) || added.some(touched)) {
        verdict = 'source_changed';
        citedRemoved = removed.filter(touched);
        citedAdded = added.filter(touched);
      }
    }
    if (!verdict) continue; // abstain: the edit does not touch a watched term (or there is nothing to compare with)

    const affected = model.entities.filter((d) => d.type === 'decision' && (d.driven_by || []).includes(e.id));
    const issues = new Set(meta.linkedIssues || []);
    for (const d of affected) for (const k of (model.meta[d.id] && model.meta[d.id].linkedIssues) || []) issues.add(k);

    findings.push({
      assumptionId: e.id,
      assumptionVersion: meta.version || 1,
      claim: e.title,
      verdict,
      confidence: 'low',
      verificationCondition: vc.description,
      matchedTerms: terms,
      evidence: { removedLines: citedRemoved.slice(0, 5), addedLines: citedAdded.slice(0, 5) },
      affectedDecisions: affected.map((d) => ({ id: d.id, title: d.title })),
      affectedIssues: [...issues],
      pr: null,
      source: { type: 'confluence', pageId: String(page.id), title: page.title || '', version: page.version || null, url: page.url || '' },
      status: 'pending',
      createdAt: new Date().toISOString(),
    });
  }
  return findings;
}

export function confluenceFindingId(f) {
  return 'c:' + f.source.pageId + ':' + f.source.version + ':' + f.assumptionId;
}
