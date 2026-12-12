# AssumptionWatch: Forge spike

Continuous checking of engineering assumptions. A change in Bitbucket or Confluence creates a **pending finding** against a registered assumption. A human reviews it in Jira. Only after approval does anything change in Jira.

This is a working spike, not a finished product. Read "Status", "Evaluation" and "What is not done" before relying on any claim.

## What it does

```
PR opened or updated in Bitbucket
  -> bitbucket-app (Forge): receives the event, reads the workspace from the event payload,
     fetches the diff (retrying on temporary failures), signs and POSTs {pr, diff}
  -> jira-app web trigger "aw-ingest": HMAC-SHA256 authentication, then rule-based evidence
     matching against each assumption

Confluence page updated
  -> jira-app Confluence trigger (runs in the Confluence context): fetches the current and previous page version,
     converts both to text, signs and POSTs them to the jira-app web trigger "aw-confluence-ingest"

jira-app (Jira context)
  -> ARC's graph code finds the decisions that rest on the assumption, and their linked Jira issues
  -> a PENDING finding is stored in Forge storage; nothing is written to Jira
  -> a human opens the AssumptionWatch page in Jira (the only way to review findings):
       approve  -> comment on linked issues, optionally a Jira Task
       dismiss  -> a reason is required, nothing is written to Jira
  -> every decision goes in the audit trail, attributed to the signed-in Jira user
```

Both ingest web triggers require a valid HMAC-SHA256 signature from the shared secret (`AW_INGEST_SECRET`). Unauthenticated requests are rejected (401) before anything is read or stored; replays within a short window are absorbed without creating duplicates; storage failures are retriable, never silent. There is no other public endpoint: listing, approving and dismissing findings happens only through the Jira page, which runs with your signed-in user context.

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
Tabs: Findings, Assumptions, New assumption, Audit trail. A fresh installation starts empty — the "Load sample data" button on the Assumptions tab loads three sample assumptions and two decisions (deliberately unlinked: no Jira issue keys are hardcoded). Assumptions you create are checked against your Jira (issue keys are validated; optional path scope and Confluence source) and can be given an outcome: valid, invalid, revised, superseded or unresolved, always with a rationale. A revision raises the version. Invalid and superseded assumptions are no longer watched.

## Two Forge apps, and why
Forge rejects an app that holds Bitbucket workspace scopes and Jira site scopes together ("Workspace scopes can not be used with site scopes"). So there are two apps: `bitbucket-app/` (installs on a Bitbucket workspace; receives PR events and forwards them) and `jira-app/` (everything else, including Confluence).

**Fork-and-register installation** (below) means you own both apps, so you can set their encrypted variables yourself. Installing *someone else's* deployed app via a share link does not work for this spike: Forge variables can only be set by the app owner, and they are shared across all installations of an app.

**Open question:** nobody from the organisers has confirmed that a submission with two installation links is acceptable. The community thread asking this had no organiser reply when last read (25 November).

## Run it yourself (fork-and-register)

You need: Node 22 or 24, the [Forge CLI](https://developer.atlassian.com/platform/forge/installing/), a Jira site (with Confluence on the same site), a Bitbucket workspace you administer, and a repository in it with a commit on `main`.

1. **Install dependencies** — in each app folder (`forge-spike/jira-app`, `forge-spike/bitbucket-app`):
   ```sh
   npm install
   ```
2. **Register both apps** (log in with your Atlassian account; this rewrites `REPLACE_WITH_YOUR_APP_ID` in each manifest):
   ```sh
   cd forge-spike/jira-app     && forge register && cd ..
   cd forge-spike/bitbucket-app && forge register && cd ..
   ```
3. **Deploy and install the jira-app** — deploy once, install it for Jira, then install it again for Confluence (the CLI asks which product each time):
   ```sh
   cd forge-spike/jira-app
   forge deploy -e development --approve MAJOR_VERSION_RULE
   forge install -e development            # choose Jira
   forge install -e development            # choose Confluence
   ```
4. **Create the two ingest web triggers.** Run this twice; each run prints a URL — keep both:
   ```sh
   forge webtrigger create -e development   # choose aw-ingest
   forge webtrigger create -e development   # choose aw-confluence-ingest
   ```
   The URLs are identifiers, not credentials: the endpoints reject anything that is not correctly signed.
5. **Generate one strong secret** and set the SAME value (encrypted) in BOTH apps — this is the HMAC key between them:
   ```sh
   openssl rand -hex 32
   forge variables set --encrypt AW_INGEST_SECRET -e development        # paste the value
   forge variables set --encrypt AW_CONFLUENCE_URL -e development      # paste the aw-confluence-ingest URL from step 4
   forge deploy -e development --approve MAJOR_VERSION_RULE
   cd ../bitbucket-app
   forge variables set --encrypt AW_INGEST_SECRET -e development       # paste the SAME secret value
   forge variables set --encrypt AW_WEBTRIGGER_URL -e development      # paste the aw-ingest URL from step 4
   ```
   (Encrypted variables are bound at deploy time, hence the redeploy of the jira-app.)
6. **Deploy and install the bitbucket-app** on your workspace:
   ```sh
   forge deploy -e development --approve MAJOR_VERSION_RULE
   forge install -e development            # choose Bitbucket
   ```
   No workspace name is configured anywhere: the app reads the workspace from each pull-request event payload (as a UUID) and uses it for the diff request.
7. **Try the flow.**
   - Open Jira -> Apps -> AssumptionWatch. On the Assumptions tab, press **Load sample data**.
   - Put `payments/schema.json` on `main` in your Bitbucket repository, e.g.
     ```json
     { "amount": "number", "customer_email": "string" }
     ```
   - Open a pull request that deletes the `customer_email` field. Within a few seconds a **PENDING finding** appears on the Findings tab.
   - To see the Jira write, register a real assumption first: New assumption tab, e.g. claim "v1 keeps customer_email", condition "customer_email must not be removed", terms `customer_email`, paths `payments/`, and one of *your* Jira issue keys (the page validates it against your Jira). Re-open or update the PR so a fresh event flows, then **Approve and create task**: the linked issue is commented and a Task is created. **Dismiss** asks for a reason. Everything lands in the Audit trail under your user id.
   - Confluence: on the New assumption tab, set the source to one of your Confluence pages and watch a term that appears on it. Edit the page so the term disappears; a finding appears after the save.

### Troubleshooting
Everything below is visible with `forge logs -e development` (run it in the app folder that misbehaves).

| Symptom | Log line you will see | Cause and fix |
|---|---|---|
| No findings, nothing in the logs at all | (nothing from bitbucket-app) | The bitbucket-app is not installed on your workspace, or the PR event did not fire. Re-run `forge install`; check the app appears under your workspace's installed apps. |
| bitbucket-app log: `CONFIG ERROR AW_WEBTRIGGER_URL is not set` | same | Step 5's variable was not set or the app was not redeployed after setting it. |
| bitbucket-app log: `CONFIG ERROR AW_INGEST_SECRET is not set` | same | The secret variable is missing in this app. Set it (step 5) and redeploy. |
| bitbucket-app log: `DIFF ok ...` then `GAVE UP forwarding PR` | `FORWARD attempt 1 failed with 401` | The secret differs between the two apps (each must hold the SAME value), or `AW_WEBTRIGGER_URL` points at the wrong/old URL. Compare `forge variables list -e development` in both folders — values show masked; re-set both from one generated value. |
| bitbucket-app log: `EVENT without a usable workspace identifier` | same | The event payload carried no workspace. This should not happen for pull-request events; report it, and check the event shape in the log line above it. |
| jira-app log: `AUTH CONFIG ERROR AW_INGEST_SECRET is not set` | same | The verifier's secret is missing — set it and redeploy the jira-app (step 5). |
| jira-app log: `AUTH REJECTED aw-ingest: bad signature` | same | The request was signed with a different secret than the verifier holds. Re-set the same value in both apps. |
| jira-app log: `AUTH REJECTED aw-ingest: stale timestamp` | same | Clock skew beyond the ±5 minute window between the two apps (rare on Forge). Re-open/update the PR to send a fresh event. |
| Confluence edits produce nothing | (nothing from the jira-app) | `AW_CONFLUENCE_URL` not set/not redeployed, or the app is not installed for Confluence (step 3), or the `avi:confluence:updated:page` event did not fire — a community report says it sometimes does not (see "What is not done"). |
| Finding exists but approve does nothing in Jira | (no error) | The assumption has no linked issues — approve with no linked issues is recorded but writes nothing to Jira (by design). Register the assumption with your issue key. |

### Upgrading an already-running deployment (distinct from a fresh install)

The steps above are for a **fresh installation**, where nothing can go wrong with ordering: the bitbucket-app — the only event source — is installed last. If you are **updating a pair of apps that is already running and already HMAC-enabled**, deployment order matters, because for a short time one side runs old code and the other new:

1. Deploy the **bitbucket-app first** (the signer). The new signer adds signature headers; the jira-app's *old* verifier ignores unknown headers, so signed requests keep flowing.
2. Then deploy the **jira-app** (the verifier). Both sides now sign and verify.

Deploying in the reverse order (new verifier while the bitbucket-app still runs the old unsigned code) causes every Bitbucket event to be rejected with `AUTH REJECTED aw-ingest: bad signature` until the bitbucket-app catches up — and because the rejection is a 401 (correctly not retried) and the retry window is only a few seconds, those events are **lost**, not delayed. The Confluence forwarder lives inside the jira-app and is updated in the same deploy, so it needs no separate step.

**Secret rotation** (also an update to a running pair): set `AW_INGEST_SECRET_PREVIOUS` to the *current* secret and `AW_INGEST_SECRET` to the new value on the **jira-app first** (the verifier must accept both before any signer switches), redeploy it, then set the new `AW_INGEST_SECRET` on the bitbucket-app and deploy that. Signatures from the old secret stop being accepted within minutes of the switch.

## Status
**Verified live on real Forge (9 December 2026, one Jira site, one Bitbucket workspace):** the Jira page flow end to end — creating an assumption, a PR deleting a watched field producing a pending finding, approve with a task, a moved field judged insufficient evidence, dismiss with reason, a revision raising the version, the audit trail — on the code as it was that day.

**Verified live on real Forge (11–12 December 2026, same site, plus a Confluence installation; the security-hardened code as deployed):**
- Bitbucket PR event → diff fetch → HMAC-signed forward → Jira ingest → exactly one pending finding citing the exact removed line.
- Reprocessing the same PR change (a title-only edit of the PR, same source commit) created no duplicate — the ingest re-judged it and logged `FINDING EXISTS`. This is one observed replay, not a universal replay guarantee.
- An unrelated change (a different field, watched term preserved) produced no finding.
- Human approval created a Jira revalidation task, a comment on the linked issue, and an audit entry under the approver's account.
- A Confluence page edit removing a watched term produced a finding citing the page version; a later edit that preserved the watched term produced no additional finding.

**Verified locally only (tests and code inspection; NOT independently verified live):**
- Same-version replay absorption on the Confluence side — a live no-op Publish created no new page version and no event, so the same-version dedupe path was never driven by a real event. (The PR-side same-commit replay above was verified live.)
- The auth-rejection matrix beyond the happy path (tampered body, stale timestamp, nonce reuse with a different body, storage-failure recovery, fail-closed on a missing secret). The live runs exercised the accepted-signature path; rejections were verified against the local mock suite only.
- Secret rotation via `AW_INGEST_SECRET_PREVIOUS`.
- Diff truncation at exactly the 50,000-character cap.
- Approve-without-linked-issues and dismiss paths on Forge (locally covered; the live approval used findings with a linked issue).

**Not claimed:** universal replay/redelivery guarantees (platform event redelivery was never observed), or universal Confluence event reliability — the community report of missed `avi:confluence:updated:page` events stands (see "What is not done"), and our Confluence observations come from a small number of edits on one page.

## Evaluation
41 hand-written labelled cases. On the 21 cases held out from tuning: precision 78% (7 of 9 contradiction flags correct) and recall 88% (7 of 8). Before any rule changes, the original rules scored about 50% precision. The set is small, written by the same people who wrote the rules, and synthetic, so treat the numbers as a rough indication only. Full table, remaining mistakes and caveats: `jira-app/eval/RESULTS.md`. No evaluation exists for Confluence matching.

## What comes from where
- **ARC** (https://github.com/kegesch/arc, MIT): the graph engine and entity definitions in `jira-app/arc-core-src/` are copied from ARC, with `autoMarkSuperseded` removed because it touches files. `build-core.sh` compiles the copy into `jira-app/src/arc-core.js`. Only `buildGraph` and `getDependents` are used. See `THIRD_PARTY_NOTICES.md`.
- **ArchProof** (https://github.com/Coratch/ArchProof, Apache 2.0): no code copied; design ideas only (abstain when unsure, check cited lines against the diff, do not judge the same commit twice, record the version judged).
- **Written for this project:** the evidence rules, Confluence handling, resolver and Jira page, approval, task and outcome logic, audit trail, the HMAC-authenticated forwarders and the retry helper, the evaluation set.

## Tests
- `jira-app`: `npm i -D esbuild && sh test/run.sh` (123 checks against fake storage, Jira and Confluence, including the auth/validation/failure-injection suites).
- `jira-app`: `sh eval/run.sh all` (the labelled evaluation).
- `bitbucket-app`: `sh test/run.sh` (28 checks: retry, signing, and the forwarder with workspace extraction).

A step-by-step clean-site installation rehearsal checklist lives in [REHEARSAL.md](REHEARSAL.md).

## What is not done
- The security-hardened code path (HMAC ingest authentication, the Confluence forwarder's signing, workspace auto-detection) was exercised live on 11–12 December 2026 for the flows listed in "Status"; its failure and rotation branches remain locally tested only.
- The Confluence event can also be missed: a community report says `avi:confluence:updated:page` sometimes does not fire.
- Judge installation via a Developer Console share link is not supported by this spike's architecture (see "Two Forge apps, and why"); fork-and-register above is the supported path.
- Matching is textual. It does not understand code, schemas or values: a changed value looks like a moved line, and a change that only adds a line (such as a migration) is invisible.
- The retry covers temporary failures lasting a few seconds. It is not a queue; a longer outage loses the event (though nothing is ever half-written: storage failures are retriable, and a failed finding write never reports success).
- No LLM is involved in any judgement.
- ARC is copied, not extracted into a shared package, and ARC's validate and invalidate lifecycle is not used.
- Assumption IDs are generated by counting, so two people creating at the same moment could collide.
- If creating the Jira Task fails, the comments are still posted and the failure is stored, but the page does not warn the reviewer.
- A Confluence source page is not checked for existence when the assumption is created.
- Tested only in the development environment, on one site each.
