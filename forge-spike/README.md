# AssumptionWatch: Forge spike

Continuous checking of engineering assumptions. A change in Bitbucket or Confluence creates a **pending finding** against a registered assumption. A human reviews it in Jira. Only after approval does anything change in Jira.

This is a working spike, not a finished product. Read "Status", "Evaluation" and "What is not done" before relying on any claim.

## What it does

```
PR opened or updated in Bitbucket
  -> bitbucket-app (Forge): receives the event, fetches the diff (retrying on temporary failures), POSTs {pr, diff}
  -> jira-app web trigger "aw-ingest": rule-based evidence matching against each assumption

Confluence page updated
  -> jira-app Confluence trigger (runs in the Confluence context): fetches the current and previous page version,
     converts both to text, POSTs them to jira-app web trigger "aw-confluence-ingest"

jira-app (Jira context)
  -> ARC's graph code finds the decisions that rest on the assumption, and their linked Jira issues
  -> a PENDING finding is stored in Forge storage; nothing is written to Jira
  -> a human opens the AssumptionWatch page in Jira:
       approve  -> comment on linked issues, optionally a Jira Task
       dismiss  -> a reason is required, nothing is written to Jira
  -> every decision goes in the audit trail
```

### Evidence rules (code changes)
- Removed lines count as evidence; a field removal has no added lines.
- Diffs are parsed per file. A watched term must match as a whole identifier. Comments, tests, fixtures, docs and changelogs are ignored. An assumption may be limited to path prefixes.
- Term removed and not re-added: **potential contradiction**, medium confidence.
- Term removed and re-added (moved, reformatted or changed in place): **insufficient evidence**, low confidence.
- Nothing relevant: no finding. Each finding records the assumption version it was judged against, and the same commit is never judged twice for the same assumption.
- A PR is a signal, not proof. Finding text says so.

### Confluence as a source
An assumption can name a Confluence page as its source. When that page is edited, a finding is raised only if the edit touches a watched term: term gone from the page = potential contradiction (low confidence); a sentence mentioning the term rewritten = "source document changed" (low). Other edits, formatting-only saves and pages with no previous version produce nothing.

### The Jira page
Tabs: Findings, Assumptions, New assumption, Audit trail. Assumptions can be created (Jira issue keys are checked against Jira; optional path scope and Confluence source) and given an outcome: valid, invalid, revised, superseded or unresolved, always with a rationale. A revision raises the version. Invalid and superseded assumptions are no longer watched.

## Two Forge apps, and why
Forge rejects an app that holds Bitbucket workspace scopes and Jira site scopes together ("Workspace scopes can not be used with site scopes"). So there are two apps: `bitbucket-app/` (installs on a Bitbucket workspace; receives PR events and forwards them) and `jira-app/` (everything else, including Confluence).

**Open question:** nobody from the organisers has confirmed that a submission with two installation links is acceptable. The community thread asking this had no organiser reply when last read (25 November). Judges also need an installation link; the community suggests the Developer Console "Sharing" setting for this, and that a Bitbucket workspace admin installs.

**Known design problem for judge installs:** the Bitbucket and Confluence forwarders read the Jira app's web-trigger URL from encrypted Forge variables (`AW_WEBTRIGGER_URL`, `AW_CONFLUENCE_URL`), which are set per app by the developer, not per installation. A judge installing from a link has no way to set them. This needs a fix (for example a settings page, or a sample-diff entry in the Jira app) before judges can use the Bitbucket and Confluence paths.

## Status
**Verified on real Forge (9 December 2026, one Jira site, one Bitbucket workspace):** Jira page loads; creating an assumption; a PR deleting a watched field produced a pending finding; approve with a task created a Task and commented on the linked issue; a PR that moved the field was judged insufficient evidence; dismiss required a reason; a revision raised the version; the audit trail listed each action.

**Added since, tested only locally (fake storage, fake Jira, fake Confluence), NOT yet run on Forge:** the rewritten diff parser and rules, path scope, the duplicate-title fix, the forward retry, and everything about Confluence. Unverified assumptions: the exact Confluence event payload (the handler reads it defensively and logs it), that the Confluence API returns a previous page version via `version=N`, that the manifest's Confluence scopes pass `forge lint`, and that an app installed on both products reaches the Jira storage only through the web trigger (storage is separate per product).

## Evaluation
41 hand-written labelled cases. On the 21 cases held out from tuning: precision 78% (7 of 9 contradiction flags correct) and recall 88% (7 of 8). Before any rule changes, the original rules scored about 50% precision. The set is small, written by the same people who wrote the rules, and synthetic, so treat the numbers as a rough indication only. Full table, remaining mistakes and caveats: `jira-app/eval/RESULTS.md`. No evaluation exists for Confluence matching.

## What comes from where
- **ARC** (https://github.com/kegesch/arc, MIT): the graph engine and entity definitions in `jira-app/arc-core-src/` are copied from ARC, with `autoMarkSuperseded` removed because it touches files. `build-core.sh` compiles the copy into `jira-app/src/arc-core.js`. Only `buildGraph` and `getDependents` are used. See `THIRD_PARTY_NOTICES.md`.
- **ArchProof** (https://github.com/Coratch/ArchProof, Apache 2.0): no code copied; design ideas only (abstain when unsure, check cited lines against the diff, do not judge the same commit twice, record the version judged).
- **Written for this project:** the evidence rules, Confluence handling, resolver and Jira page, approval, task and outcome logic, audit trail, the forwarders and the retry helper, the evaluation set.

## Run it yourself
Needs Node 22 or 24, the Forge CLI, a Jira and Confluence site, and a Bitbucket workspace with a repository that has a commit on `main`.

1. In each app folder run `npm install`. `jira-app` also needs `@forge/react @forge/bridge @forge/resolver react @forge/kvs @forge/api`; `bitbucket-app` needs `@forge/api`.
2. Run `forge register` in each folder (the committed manifests hold a placeholder app ID).
3. `jira-app`: `forge deploy -e development --approve MAJOR_VERSION_RULE`, then `forge install -e development` for Jira, and again for Confluence.
4. Create the two ingest links: `forge webtrigger create -e development`, once choosing `aw-ingest` and once `aw-confluence-ingest`. Treat the URLs as secrets.
5. `jira-app`: `forge variables set --encrypt AW_CONFLUENCE_URL -e development` and paste the `aw-confluence-ingest` URL when prompted, then redeploy.
6. `bitbucket-app`: `forge variables set --encrypt AW_WEBTRIGGER_URL -e development` and paste the `aw-ingest` URL, then deploy and install on the Bitbucket workspace.
7. Put `payments/schema.json` on `main` and open a pull request that deletes a field. Open Jira, Apps, AssumptionWatch.

The seeded assumptions watch `customer_email` (in `payments/`), `order_id` and `token_ttl`, and link to `KAN-1`. Change `jira-app/src/seed.js` to match your project.

## Tests
- `jira-app`: `npm i -D esbuild && sh test/run.sh` (63 checks against fake storage, Jira and Confluence).
- `jira-app`: `sh eval/run.sh all` (the labelled evaluation).
- `bitbucket-app`: `node test/retry.test.mjs` (7 checks of the retry helper).

## What is not done
- Confluence and the revised rules are untested on Forge (see Status). The Confluence event can also be missed: a community report says `avi:confluence:updated:page` sometimes does not fire.
- Judge installation path is unresolved (see above); the production deploy and a clean-install test have not been done.
- Matching is textual. It does not understand code, schemas or values: a changed value looks like a moved line, and a change that only adds a line (such as a migration) is invisible.
- The retry covers temporary failures lasting a few seconds. It is not a queue; a longer outage loses the event.
- No LLM is involved in any judgement.
- ARC is copied, not extracted into a shared package, and ARC's validate and invalidate lifecycle is not used.
- Assumption IDs are generated by counting, so two people creating at the same moment could collide.
- If creating the Jira Task fails, the comments are still posted and the failure is stored, but the page does not warn the reviewer.
- A Confluence source page is not checked for existence when the assumption is created.
- Tested only in the development environment, on one site each.
