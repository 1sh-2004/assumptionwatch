import api, { route, fetch } from '@forge/api';
import { withRetry } from './retry';
import { storageToText } from './confluence';
import { signBody, signedHeaders } from './sign';

// Runs in the Confluence context. It cannot read the Jira app's storage, so it forwards the page text
// to a web trigger on the Jira side (AW_CONFLUENCE_URL), which judges and stores the finding.
const MAX_CHARS = 60000;

async function getPage(id, version) {
  const path = version
    ? route`/wiki/api/v2/pages/${id}?body-format=storage&version=${version}`
    : route`/wiki/api/v2/pages/${id}?body-format=storage`;
  const r = await withRetry(() => api.asApp().requestConfluence(path), { label: 'PAGE' + (version ? ' v' + version : '') });
  if (!r.ok) return null;
  return r.res.json();
}

export async function forward(event) {
  if (event.selfGenerated) return;
  const url = process.env.AW_CONFLUENCE_URL;
  if (!url) {
    console.log('CONFIG ERROR AW_CONFLUENCE_URL is not set');
    return;
  }
  // Same secret as the verifier reads (this app's own encrypted variable).
  const secret = process.env.AW_INGEST_SECRET;
  if (!secret) {
    console.log('CONFIG ERROR AW_INGEST_SECRET is not set');
    return;
  }
  // The event payload shape is only partly documented, so read it defensively and log what we saw.
  const ref = event.page || event.content || {};
  const id = ref.id || event.id;
  console.log('CONFLUENCE EVENT', event.eventType, 'keys:', Object.keys(event).join(','), 'page id:', id);
  if (!id) return;

  const current = await getPage(id, null);
  if (!current) {
    console.log('GAVE UP reading page', id);
    return;
  }
  const version = current.version && current.version.number;
  let before = null;
  if (version && version > 1) {
    const prev = await getPage(id, version - 1);
    if (prev) before = storageToText(prev.body && prev.body.storage && prev.body.storage.value).slice(0, MAX_CHARS);
  }
  const after = storageToText(current.body && current.body.storage && current.body.storage.value).slice(0, MAX_CHARS);
  const base = current._links && current._links.base;
  const webui = current._links && current._links.webui;
  const body = JSON.stringify({
    page: { id: String(id), title: current.title, version, url: base && webui ? base + webui : '' },
    before,
    after,
  });
  // Sign the exact serialized body once and transmit it unchanged (see src/sign.js).
  const headers = signedHeaders(await signBody(secret, body));
  const out = await withRetry(
    () => fetch(url, { method: 'POST', headers, body }),
    { label: 'FORWARD-CONFLUENCE' },
  );
  if (!out.ok) console.log('GAVE UP forwarding page', id, 'version', version, out.error);
}
