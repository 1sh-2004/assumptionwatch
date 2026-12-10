import api, { route, fetch } from '@forge/api';
import { withRetry } from './retry';

const WORKSPACE = 'assumptionwatch'; // change to your Bitbucket workspace

export async function run(event, context) {
  if (event.selfGenerated) return;
  const url = process.env.AW_WEBTRIGGER_URL;
  if (!url) {
    console.log('CONFIG ERROR AW_WEBTRIGGER_URL is not set');
    return;
  }
  const pr = event.pullrequest;
  const slug = event.repository.slug;

  const diffRes = await withRetry(
    () => api.asApp().requestBitbucket(route`/2.0/repositories/${WORKSPACE}/${slug}/pullrequests/${pr.id}/diff`),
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
  const out = await withRetry(
    () => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body }),
    { label: 'FORWARD' },
  );
  if (!out.ok) console.log('GAVE UP forwarding PR', pr.id, 'commit', pr.source.commit.hash, out.error);
}
