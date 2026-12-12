import api, { route, fetch } from '@forge/api';
import { withRetry } from './retry';
import { signBody, signedHeaders } from './sign';

// The workspace comes from the event, not configuration: Forge's pull-request
// events carry it as a UUID (no slug) under event.workspace.uuid, e.g.
// "{4c16a397-8e48-479c-8ca2-442e46c90570}" — see
// https://developer.atlassian.com/platform/forge/events-reference/bitbucket.
// The Bitbucket REST API accepts that braced UUID wherever a workspace slug
// appears in the path (the route helper encodes it). A slug is accepted
// defensively in case any event shape ever provides one.
const WS_UUID_RE = /^\{[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\}$/i;
const WS_SLUG_RE = /^[a-z0-9][a-z0-9_.~-]{0,63}$/;
// A bare (unbraced) UUID is not a workspace slug; if it ever arrived in the slug
// field it would be 404'd by the API. Reject it loudly instead. Real workspace
// slugs are never UUID-shaped, so this excludes nothing legitimate.
const BARE_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function workspaceIdFromEvent(event) {
  const ws = (event && event.workspace) || {};
  const uuid = typeof ws.uuid === 'string' ? ws.uuid.trim() : '';
  if (WS_UUID_RE.test(uuid)) return uuid;
  const slug = typeof ws.slug === 'string' ? ws.slug.trim() : '';
  if (BARE_UUID_RE.test(slug)) return null;
  if (WS_SLUG_RE.test(slug)) return slug;
  return null;
}

export async function run(event, context) {
  if (event.selfGenerated) return;
  const url = process.env.AW_WEBTRIGGER_URL;
  if (!url) {
    console.log('CONFIG ERROR AW_WEBTRIGGER_URL is not set');
    return;
  }
  // Must hold the same value as the jira-app's encrypted AW_INGEST_SECRET.
  const secret = process.env.AW_INGEST_SECRET;
  if (!secret) {
    console.log('CONFIG ERROR AW_INGEST_SECRET is not set');
    return;
  }
  const workspace = workspaceIdFromEvent(event);
  if (!workspace) {
    console.log('EVENT without a usable workspace identifier; workspace:', JSON.stringify(event.workspace));
    return;
  }
  const pr = event.pullrequest;
  const slug = event.repository.slug;

  const diffRes = await withRetry(
    () => api.asApp().requestBitbucket(route`/2.0/repositories/${workspace}/${slug}/pullrequests/${pr.id}/diff`),
    { label: 'DIFF' },
  );
  if (!diffRes.ok) {
    console.log('GAVE UP fetching diff for PR', pr.id, diffRes.error);
    return;
  }
  const diff = (await diffRes.res.text()).slice(0, 50000);
  console.log('DIFF LENGTH', diff.length);

  const body = JSON.stringify({
    pr: {
      id: pr.id,
      title: pr.title.value,
      source: pr.source.branch,
      destination: pr.destination.branch,
      sourceCommit: pr.source.commit.hash,
    },
    diff,
  });
  // Sign the exact serialized body once and transmit it unchanged (see src/sign.js).
  const headers = signedHeaders(await signBody(secret, body));
  const out = await withRetry(
    () => fetch(url, { method: 'POST', headers, body }),
    { label: 'FORWARD' },
  );
  if (!out.ok) console.log('GAVE UP forwarding PR', pr.id, 'commit', pr.source.commit.hash, out.error);
}
