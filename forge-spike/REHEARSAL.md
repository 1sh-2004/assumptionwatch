# AssumptionWatch — clean-site Forge installation rehearsal

Run this on a **fresh** Atlassian site (Jira + Confluence) and a fresh Bitbucket workspace you administer. Follow it top to bottom; every MANUAL step needs your Atlassian login or an interactive Forge CLI prompt. Record pass/fail per step and capture logs (`forge logs -e development`, run in the relevant app folder) whenever anything misbehaves.

Before you start: Node 22/24, the [Forge CLI](https://developer.atlassian.com/platform/forge/installing/), a cloned repo, and one Jira issue in a project you can see (any key, e.g. `XYZ-1` — used in step 8).

- **1. Register both apps** — MANUAL (interactive login; `forge register` rewrites `REPLACE_WITH_YOUR_APP_ID` in each manifest).
  ```sh
  cd forge-spike/jira-app      && forge register
  cd ../bitbucket-app          && forge register
  ```
  Verify: both `manifest.yml` files now contain real app ids, not the placeholder.
  **STOP** if registration fails or the manifest id is not rewritten.

- **2. Deploy and install the Jira app** — MANUAL (interactive product choice; install twice: Jira, then Confluence).
  ```sh
  cd forge-spike/jira-app
  npm install
  forge deploy -e development --approve MAJOR_VERSION_RULE
  forge install -e development        # choose Jira
  forge install -e development        # choose Confluence
  ```
  Verify: the app appears under both products' installed apps. **STOP** if deploy/lint fails (scopes, manifest).

- **3. Create the two Jira-side web triggers** — MANUAL (interactive; run twice, keep both printed URLs).
  ```sh
  forge webtrigger create -e development   # choose aw-ingest
  forge webtrigger create -e development   # choose aw-confluence-ingest
  ```
  Verify: two distinct URLs on an `*.atlassian-dev.net` host. Do not paste them anywhere public. **STOP** if either key is missing from the CLI's list (deploy in step 2 incomplete).

- **4. Generate the shared HMAC secret** — MANUAL (keep it out of chat/logs/screenshots).
  ```sh
  openssl rand -hex 32
  ```

- **5. Configure the encrypted variables in both apps** — MANUAL (paste prompts).
  ```sh
  # jira-app
  forge variables set --encrypt AW_INGEST_SECRET -e development        # paste the value from step 4
  forge variables set --encrypt AW_CONFLUENCE_URL -e development      # paste the aw-confluence-ingest URL
  forge deploy -e development --approve MAJOR_VERSION_RULE
  cd ../bitbucket-app
  forge variables set --encrypt AW_INGEST_SECRET -e development       # paste the SAME value from step 4
  forge variables set --encrypt AW_WEBTRIGGER_URL -e development      # paste the aw-ingest URL
  ```
  Verify: `forge variables list -e development` shows all variables (masked) in both apps. **STOP** if either app is missing a variable — the later steps will fail silently otherwise (see the README troubleshooting table).

- **6. Deploy and install the Bitbucket app last** — MANUAL.
  ```sh
  npm install
  forge deploy -e development --approve MAJOR_VERSION_RULE
  forge install -e development        # choose Bitbucket
  ```
  No workspace name is configured anywhere: the app reads the workspace from each pull-request event.

- **7. Verify signed requests are accepted and invalid ones rejected.**
  From any machine with the secret, send one correctly signed request to the `aw-ingest` URL (a small Node script using `jira-app/src/sign.js`'s `signBody`+`signedHeaders` against a JSON body `{"pr":{"id":1,"title":"rehearsal probe","source":"b","destination":"main","sourceCommit":"000000"},"diff":"--- a/x\n+++ b/x\n@@\n-  nothing: 1"}`), then repeat it unsigned.
  Verify: the signed request gets `200` (with `created: []` — the probe touches no watched term); the unsigned request gets `401`; `forge logs` in the jira-app shows no `AUTH REJECTED` for the first and one `AUTH REJECTED aw-ingest: bad signature` (or `malformed auth headers`) for the second.
  **STOP (critical)** if the *signed* request is rejected — that means `crypto.subtle`, the body representation, or header shape behave differently in the sandbox than locally. Do not continue to step 8 until resolved; nothing downstream will work.

- **8. Create an assumption linked to a real Jira issue** — MANUAL (browser).
  Open Jira → Apps → AssumptionWatch. Optional: on the Assumptions tab press **Load sample data** and confirm three assumptions and two decisions appear. Then New assumption tab: claim "v1 keeps customer_email", condition "customer_email must not be removed", terms `customer_email`, paths `payments/`, and your **real issue key** from the site (the page validates it against Jira).
  Verify: the assumption appears on the Assumptions tab with your issue under "Linked work".
  **STOP** if the issue key is rejected although the issue exists in Jira.

- **9. Open a Bitbucket PR that violates the assumption** — MANUAL (browser or git).
  Put `payments/schema.json` on `main` containing `{ "amount": "number", "customer_email": "string" }`, then open a PR deleting the `customer_email` line (or update an existing PR to force a fresh event).
  Verify within ~a minute: `forge logs` in the bitbucket-app shows `DIFF ok …` and `FORWARD ok …`; the jira-app log shows `FINDINGS … created`.
  **STOP** if `EVENT without a usable workspace identifier` appears (report the logged workspace JSON — this is the one untested payload assumption), or if `GAVE UP forwarding PR` appears (secret/URL mismatch; re-check step 5), or if the forward 401s.

- **10. Verify the finding in Jira** — MANUAL (browser).
  The Findings tab shows a **PENDING** finding: potential contradiction, medium confidence, the removed line quoted as evidence, the assumption version, and your linked issue under "Linked Jira work".
  **STOP (data integrity)** if a duplicate finding appears for the same PR/commit/assumption, or if the evidence text does not match the actual diff lines.

- **11. Approve it and check the Jira action and audit trail** — MANUAL (browser).
  Press **Approve and create task**. Verify: a comment by the app appears on your linked issue, a Task is created in the same project, the finding shows `approved` with the task key, and the Audit trail records `approve` under **your user id** (not `unknown`, not `web-trigger`).
  **STOP (authorization/audit)** if the audit attributes the approval to anything but your account, if a second person/anonymous actor could reach this action, or if Jira writes happen without the approve button being pressed.

- **12. Edit a monitored Confluence page and check the resulting event** — MANUAL (browser).
  On the New assumption tab, register an assumption whose source is one of your Confluence pages and whose watched term appears on that page (e.g. term `customer_email` on a page containing it). Edit the page so the term disappears and save.
  Verify: `forge logs` shows `CONFLUENCE EVENT …` and `FORWARD-CONFLUENCE ok`; a pending finding appears citing the page.
  **STOP** if no `CONFLUENCE EVENT` line appears at all (the `avi:confluence:updated:page` event did not fire — a known community-reported issue; note it and continue the rehearsal, but record the failure), or if the forward 401s (secret mismatch).

- **13. Capture logs and record results.**
  Save `forge logs -e development` output from both apps at the end of the run, and note per step: pass / fail / blocked. Expected friction points are exactly the ones marked in README "Status" as unverified-on-Forge: the signed request in step 7, the workspace UUID in step 9, and the Confluence event in step 12.

## Global STOP conditions (any step)

- **Authentication failures on legitimate traffic** (step 7 signed request 401, or step 9/12 forwards 401) — halt and diagnose before touching anything else.
- **Unexpected Jira writes** — any comment/task appearing without an explicit human approval in step 11.
- **Incorrect audit attribution** — any audit row attributed to `unknown` or `web-trigger`, or any audit row for an action nobody took.
- **Missing findings** after a verified-forwarded event (check both apps' logs first; a missing finding with a successful forward is a verifier bug).
- **Duplicate processing** — two findings for the same PR commit + assumption, or duplicate comments on the linked issue.
- **Secret exposure** — the secret value appearing in any log, UI, or paste. Regenerate and re-run step 5 if this happens.
