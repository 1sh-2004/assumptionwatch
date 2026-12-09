# AssumptionWatch: Forge spike

Continuous checking of engineering assumptions. A change in Bitbucket creates a **pending finding** against a registered assumption. A human reviews it in Jira. Only after approval does anything change in Jira.

This is a working spike, built and tested on 9 December 2026 on one Jira site and one Bitbucket workspace. It is not a finished product. See "What is not done".

## What it does

```
PR opened or updated in Bitbucket
  -> bitbucket-app (Forge) receives the event and fetches the PR diff
  -> it POSTs {pr, diff} to a web trigger on jira-app
  -> jira-app loads assumptions from Forge storage
  -> rule-based evidence matching against each assumption's verification condition
  -> ARC's graph code finds the decisions that rest on the assumption, and their linked Jira issues
  -> a PENDING finding is stored; nothing is written to Jira yet
  -> a human opens the AssumptionWatch page in Jira:
       approve            -> comment on linked issues (and, optionally, a Jira Task)
       dismiss            -> a reason is required, nothing is written to Jira
  -> every action goes in the audit trail
```

### Evidence rules
- Removed lines count as evidence. A field removal has no added lines, so rules that only look at added lines would miss it.
- A watched term removed and not re-added: **potential contradiction**, medium confidence.
- A watched term removed and re-added in the same diff (likely moved): **insufficient evidence**, low confidence.
- No watched term in any removed line: no finding.
- Every cited line is copied from the real diff. The same PR commit is never judged twice for the same assumption.
- Each finding records which assumption version it was judged against.
- A PR is a signal, not proof. The finding text says so.

### The Jira page
Tabs: Findings, Assumptions, New assumption, Audit trail. Assumptions can be created (Jira issue keys are checked against Jira) and given an outcome: valid, invalid, revised, superseded or unresolved, always with a rationale. A revision raises the version.

## Two Forge apps, and why
Forge rejects an app that holds Bitbucket workspace scopes and Jira site scopes together ("Workspace scopes can not be used with site scopes"). So there are two apps:

| Folder | Installs on | Does |
|---|---|---|
| `bitbucket-app/` | Bitbucket workspace | Receives PR events, fetches the diff, forwards it |
| `jira-app/` | Jira site | Everything else |

**Open question:** we have not confirmed whether the competition accepts a submission with two installation links.

## What comes from where
- **ARC** (https://github.com/kegesch/arc, MIT): the graph engine and entity definitions in `jira-app/arc-core-src/` are copied from ARC. One function, `autoMarkSuperseded`, was removed from the copy because it reads and writes files. `build-core.sh` compiles the copy into `jira-app/src/arc-core.js`. Only `buildGraph` and `getDependents` are used. See `THIRD_PARTY_NOTICES.md`.
- **ArchProof** (https://github.com/Coratch/ArchProof, Apache 2.0): no code copied. Design ideas only: abstain when evidence is insufficient, check cited lines against the diff, do not judge the same commit twice, record the version judged.
- **Written for this project:** the evidence rules, the resolver and Jira page, the approval, task and outcome logic, the audit trail, and the Bitbucket forwarder.

## Run it yourself
Needs Node 22 or 24, the Forge CLI, a Jira site, and a Bitbucket workspace with a repository that has a commit on `main`.

1. In each app folder run `npm install`. For `jira-app` also install `@forge/react @forge/bridge @forge/resolver react @forge/kvs @forge/api`; for `bitbucket-app`, `@forge/api`.
2. Run `forge register` in each folder (the committed manifests have a placeholder app ID).
3. In `jira-app`: `forge deploy -e development --approve MAJOR_VERSION_RULE`, then `forge install -e development` and choose Jira.
4. Create the ingest link: `forge webtrigger create -e development`, choose `aw-ingest`. Treat the URL as a secret.
5. In `bitbucket-app`: `forge variables set --encrypt AW_WEBTRIGGER_URL -e development` and paste the ingest URL when prompted. Then deploy and install, choosing Bitbucket.
6. In the Bitbucket workspace, put a file `payments/schema.json` on `main`, and open a pull request that deletes a field.
7. Open Jira, Apps, AssumptionWatch.

The seeded assumptions watch `customer_email`, `order_id` and `token_ttl`, and link to `KAN-1`. Change `jira-app/src/seed.js` to match your project.

## Tests
`jira-app`: `npm i -D esbuild && sh test/run.sh` runs 37 checks against a fake Forge storage and a fake Jira API. They show the logic works, not that Forge accepts it.

On 9 December 2026 we also ran this manual check on real Forge, and all steps passed: page loads; create an assumption; a PR deleting a watched field produced a pending finding; approve with a task created a Task and commented on the linked issue; a PR that moved the field was judged insufficient evidence; dismiss required a reason; a revision raised the version; the audit trail listed each action.

## What is not done
- **No accuracy measurement.** Only hand-picked cases were tried. There is no labelled test set, so no precision or false-positive figure can be claimed.
- **Matching is substring matching** on watched terms. It does not understand code or schemas.
- **Confluence is not connected.** Assumptions are created by hand; their source is not a Confluence page.
- **ARC is copied, not extracted.** The planned shared domain package has not been built, and ARC's validate and invalidate lifecycle is not used.
- **No LLM** is involved in any judgement.
- **No retries or queueing** for failed forwards from the Bitbucket app; an unreachable ingest link loses that event.
- **Assumption IDs** come from counting existing ones, so two people creating at the same moment could collide.
- If creating the Jira Task fails, the comments are still posted and the failure is stored, but the page does not warn the reviewer.
- The page title appears twice (Jira's own title and ours).
- Tested only with the Bitbucket and Jira development environments on one site each.
