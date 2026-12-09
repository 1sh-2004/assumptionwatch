# AssumptionWatch Forge spike

Proves that a Bitbucket pull request can automatically change something in Jira.

## What it does

```
PR opened/updated in Bitbucket
   -> bitbucket-app (Forge) receives the event, fetches the PR diff
   -> POSTs {pr, diff} to the Jira app's web trigger
   -> jira-app (Forge) checks the diff against ONE hardcoded assumption (A-001)
   -> comments on Jira issue KAN-1
```

Outcomes: field removed => POTENTIAL CONTRADICTION. Field moved (removed and re-added) => INSUFFICIENT EVIDENCE. Field untouched => nothing.

## Why two apps

Forge refuses one app that holds Jira (site) scopes and Bitbucket (workspace) scopes:
`Workspace scopes can not be used with site scopes`. So there are two apps linked by a web trigger.
Confirmed by the team: the hackathon allows a two-app submission.

## Tested status

| Check | Result |
|---|---|
| Jira `avi:jira:created:issue` reaches app | Works |
| Bitbucket `avi:bitbucket:created:pullrequest` reaches app | Works |
| Bitbucket app can read PR diff | Works |
| Bitbucket app can call Jira app web trigger | Works |
| Jira app comments on KAN-1 | Works (PR #2 produced POTENTIAL CONTRADICTION) |
| Moved-line case gives INSUFFICIENT EVIDENCE | NOT yet tested |
| `updated:pullrequest` (new push to open PR) re-triggers | NOT yet tested |

## Event facts (from real logs)

- Jira event has key, summary, type, status, project; NOT the description (fetch the issue via API if needed). Arrives ~2s after creation.
- Bitbucket event has PR id, title, state, author, source/destination branch, short commit hashes; NOT the diff, file list or description. The app fetches the diff itself.
- Both carry `selfGenerated`; the Bitbucket app skips self-generated events to avoid loops.

## Recreate from scratch

Prereqs: Node, `npm install -g @forge/cli`, `forge login`, an Atlassian Jira site, and a Bitbucket workspace with a repo that has a commit on `main`.

Do this once per app (`jira-app`, `bitbucket-app`):

1. `forge create` -> pick your Developer Space, name it, Trigger -> product-trigger.
2. Copy this folder's `manifest.yml` and `src/index.jsx` over the generated ones. Keep the generated `app: id:` line (replace `REPLACE_WITH_YOUR_APP_ID`).
3. `npm install @forge/api` (the template does not include it; bundling fails without it).
4. `forge lint`, then `forge deploy -e development --approve MAJOR_VERSION_RULE` (the approval flag is needed whenever scopes or egress change).
5. `forge install -e development` (first time) or `forge install --upgrade -e development` (after scope changes).

Order matters:

1. Set up and deploy **jira-app** first. Install on your Jira site.
2. `forge webtrigger create -e development` in jira-app (choose the site, then `aw-ingest`). Copy the URL. Treat it as a secret.
3. In **bitbucket-app**: `forge variables set --encrypt AW_WEBTRIGGER_URL -e development` and paste the URL at the hidden prompt (nothing shows as you paste; press Enter). Encrypted values cannot be passed as an argument.
4. Deploy bitbucket-app, then install on the workspace URL (`https://bitbucket.org/<workspace>`).
5. Variable changes only apply after a deploy.

Edit these before use:
- `bitbucket-app/src/index.jsx`: `const workspace = 'assumptionwatch'` -> your workspace.
- `jira-app/src/index.jsx`: `ASSUMPTION.linkedIssues` -> your Jira issue key (spike used `KAN-1`).

## Test

1. On `main` add `payments/schema.json`:
```json
{
  "version": "v1",
  "response": {
    "order_id": "string",
    "amount": "number",
    "customer_email": "string"
  }
}
```
2. Branch, delete the `customer_email` line (and the comma after `"amount": "number"`), commit, open a PR into `main`.
3. Wait ~1 minute. Check the Jira issue for the AssumptionWatch comment.
4. Debug with `forge logs -e development` in each app. Look for `DIFF STATUS`, `FORWARD`, `FINDING`, `COMMENT`.
5. False-positive test: branch that MOVES the line instead of deleting it. Expect INSUFFICIENT EVIDENCE.

## Gotchas hit during the spike

- Bundling error `Can't resolve '@forge/api'` -> `npm install @forge/api`.
- Lint error needing `read:jira-work` -> add the scope (`forge lint --fix` does it).
- Deploy blocked by `MAJOR_VERSION_RULE` approval -> `--approve MAJOR_VERSION_RULE`.
- Bitbucket branch dropdown adds `feature/` itself, so typing `feature/x` gives `feature/feature/x`.
- Installing a development app on a site shows a generic warning; fine for a test site.
- Template ships `src/index.jsx`; manifest handler `index.run` still resolves it.
- Never commit `node_modules/`, `.env`, or the web trigger URL.

## Spike limits (what the real product must add)

- One hardcoded assumption and watched field; no assumption storage.
- Comment posts immediately; real version should draft for human approval.
- String matching on diff lines, no semantic judgment, no confidence scoring.
- Diff truncated at 50,000 chars.
- Two apps and a hand-pasted URL; no automated linking.
