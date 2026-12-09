import api, { route, fetch } from '@forge/api';

export async function run(event, context) {
  if (event.selfGenerated) return;
  const pr = event.pullrequest;
  const workspace = 'assumptionwatch'; // change to your Bitbucket workspace
  const slug = event.repository.slug;

  const res = await api
    .asApp()
    .requestBitbucket(route`/2.0/repositories/${workspace}/${slug}/pullrequests/${pr.id}/diff`);
  console.log('DIFF STATUS', res.status);
  if (!res.ok) {
    console.log('DIFF ERROR', await res.text());
    return;
  }
  const diff = (await res.text()).slice(0, 50000);
  console.log('DIFF LENGTH', diff.length);

  // AW_WEBTRIGGER_URL is an encrypted Forge variable (see README).
  const out = await fetch(process.env.AW_WEBTRIGGER_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      pr: {
        id: pr.id,
        title: pr.title.value,
        source: pr.source.branch,
        destination: pr.destination.branch,
        sourceCommit: pr.source.commit.hash,
      },
      diff,
    }),
  });
  console.log('FORWARD', out.status, await out.text());
}
