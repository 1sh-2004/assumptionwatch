// Pure schema validation for the ingest web triggers. No Forge imports (testable locally).
//
// Bounds mirror the forwarders so that anything outside them is definitionally not
// from our own code: the Bitbucket forwarder truncates diffs to 50,000 chars
// (bitbucket-app/src/index.jsx) and the Confluence forwarder caps page text at
// 60,000 chars per version (confluenceTrigger.js MAX_CHARS).

export const MAX_DIFF_CHARS = 50000;
export const MAX_TEXT_CHARS = 60000;
// Char counts as a byte proxy: our payloads are dominated by ASCII diff/source text.
export const MAX_INGEST_BODY_CHARS = 128000; // diff + pr metadata + JSON overhead
export const MAX_CONFLUENCE_BODY_CHARS = 300000; // before + after + page metadata

const bad = (error) => ({ ok: false, error });

function str(v, name, max) {
  if (typeof v !== 'string') return { err: name + ' must be a string' };
  if (v.length > max) return { err: name + ' is too long (max ' + max + ' chars)' };
  return {};
}

// Bitbucket commit hashes: 6..64 hex chars (short and full SHA forms).
const COMMIT_RE = /^[0-9a-f]{6,64}$/i;

export function validateIngestPayload(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return bad('payload must be an object');
  const pr = payload.pr;
  if (!pr || typeof pr !== 'object' || Array.isArray(pr)) return bad('pr is required and must be an object');

  let id = pr.id;
  if (typeof id === 'string' && /^\d+$/.test(id)) id = parseInt(id, 10);
  if (!Number.isInteger(id) || id < 1 || id > 2147483647) return bad('pr.id must be a positive integer');

  const title = str(pr.title, 'pr.title', 512);
  if (title.err) return bad(title.err);
  if (!pr.title) return bad('pr.title must not be empty');

  const source = str(pr.source, 'pr.source', 255);
  if (source.err) return bad(source.err);
  const destination = str(pr.destination, 'pr.destination', 255);
  if (destination.err) return bad(destination.err);

  const commit = str(pr.sourceCommit, 'pr.sourceCommit', 64);
  if (commit.err) return bad(commit.err);
  if (!COMMIT_RE.test(pr.sourceCommit)) return bad('pr.sourceCommit must be a commit hash');

  const diff = str(payload.diff, 'diff', MAX_DIFF_CHARS);
  if (diff.err) return bad(diff.err);

  return {
    ok: true,
    value: {
      pr: { id, title: pr.title, source: pr.source, destination: pr.destination, sourceCommit: pr.sourceCommit },
      diff: payload.diff,
    },
  };
}

// Confluence page URLs come from the page's own _links (base + webui): an https URL
// on an Atlassian site domain. Anything else is not from our forwarder, and a
// hostile value here would otherwise be rendered into trusted Jira comments.
function validPageUrl(u) {
  if (u === '' || u === undefined || u === null) return true;
  if (typeof u !== 'string' || u.length > 2000) return false;
  let parsed;
  try {
    parsed = new URL(u);
  } catch (e) {
    return false;
  }
  return parsed.protocol === 'https:' && /(^|\.)atlassian(-dev)?\.net$/i.test(parsed.hostname);
}

export function validateConfluencePayload(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return bad('payload must be an object');
  const page = payload.page;
  if (!page || typeof page !== 'object' || Array.isArray(page)) return bad('page is required and must be an object');

  if (typeof page.id !== 'string' || !/^\d+$/.test(page.id)) return bad('page.id must be a numeric string');

  let version = page.version;
  if (typeof version === 'string' && /^\d+$/.test(version)) version = parseInt(version, 10);
  // The forwarder always sends the page's current version (confluenceTrigger.js
  // reads current.version.number), and the version is part of the finding dedupe
  // key, so it must be a positive integer — never missing, null or zero.
  if (!Number.isInteger(version) || version < 1) {
    return bad('page.version is required and must be a positive integer');
  }

  const title = str(page.title === undefined || page.title === null ? '' : page.title, 'page.title', 512);
  if (title.err) return bad(title.err);

  if (!validPageUrl(page.url)) return bad('page.url must be an https URL on an Atlassian site');

  if (payload.before !== undefined && payload.before !== null) {
    const before = str(payload.before, 'before', MAX_TEXT_CHARS);
    if (before.err) return bad(before.err);
  }
  const after = str(payload.after, 'after', MAX_TEXT_CHARS);
  if (after.err) return bad(after.err);

  return {
    ok: true,
    value: {
      page: {
        id: page.id,
        title: typeof page.title === 'string' ? page.title : '',
        version: version,
        url: typeof page.url === 'string' ? page.url : '',
      },
      before: typeof payload.before === 'string' ? payload.before : null,
      after: payload.after,
    },
  };
}

// Defense in depth for the dedupe keys: a finding id built from missing payload
// fields (e.g. 'undefined:undefined:A-001') must never be stored.
export function wellFormedFindingId(id) {
  return typeof id === 'string' && id.split(':').every((s) => s !== '' && s !== 'undefined');
}
