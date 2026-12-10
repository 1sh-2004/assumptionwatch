# Evaluation of the evidence rules

Run it: from `jira-app`, `npm i -D esbuild && sh eval/run.sh all` (or `dev`, `holdout`).

## What was measured
41 hand-written cases (123 case/assumption pairs): 20 "dev", 21 "holdout". Each pair has a human label:
`contradicts` (a reviewer would want it flagged as a likely break), `insufficient` (related but ambiguous),
or `none`. Labels were written from the diff and the assumption's wording before any rules ran on them.
The three assumptions are the seeded ones: customer_email (scoped to `payments/`), order_id, token_ttl.

## Results
Positive class = "contradicts". "Wrongly flagged" = the system said contradicts, the human label was not contradicts.

| Run | Pairs | Precision | Recall | Wrongly flagged | Spurious findings on `none` pairs |
|---|---|---|---|---|---|
| Original rules, dev | 60 | 53% (8 of 15) | 89% (8 of 9) | 7 | 7 of 48 |
| Original rules, holdout | 63 | 50% (7 of 14) | 88% (7 of 8) | 7 | 7 of 51 |
| Current rules, dev (tuned on these) | 60 | 100% (8 of 8) | 89% (8 of 9) | 0 | 0 of 48 |
| **Current rules, holdout** | 63 | **78% (7 of 9)** | **88% (7 of 8)** | 2 | 2 of 51 |

Only the last row says anything about how the rules do on cases they were not tuned on. It rests on 9 predictions and
8 true positives, so the uncertainty is large: do not read 78% as better than "somewhere between roughly half and
nearly all".

## What changed between the original and current rules (all from dev failures)
- diffs are parsed per file, so a removed line starting with `--` is not read as a file header
- a watched term must match as a whole identifier (`order_id` no longer matches `reorder_id`)
- comment lines are ignored
- test, fixture, documentation and changelog files are ignored
- an assumption can be limited to path prefixes

## Remaining mistakes (not fixed, on purpose)
| Case | What happens | Why |
|---|---|---|
| D16 token lifetime reduced 86400 to 3600 | system says insufficient, human says contradicts | a changed value looks like a re-added line |
| H04 column dropped by a new migration | missed entirely | the evidence is an added line (`DROP COLUMN`), and the rules only look for removed lines |
| H13 field removed from the v2 schema | flagged as contradicts | the path scope is `payments/`, which includes v2; the assumption is about v1 |
| H16 index on order_id dropped | flagged as contradicts | the term appears in a removed line, but the column stays |
| H21 token lifetime increased | flagged as insufficient | an increase also looks like a changed line |

## Why this is weaker than it looks
- **One author.** The cases, the labels and the rules were all written by the same people. Labels were fixed first, but
  an independent labeller would disagree on some.
- **The holdout was not blind.** The original rules were run on both halves before any change, so the holdout mistakes
  of the original rules were visible. Changes were made only for failure types that also appeared in dev, and nothing was
  added for the four remaining holdout mistakes. Even so, the holdout cases belong to the same families as the dev
  cases, so this does not test unseen kinds of change.
- **Synthetic diffs.** They imitate common shapes (JSON, YAML, SQL, TypeScript, Go, Python, protobuf) and are not real pull requests.
- **Tiny.** 41 cases. There are no results for any language or repository layout not represented.
- Confluence matching and the Bitbucket forwarder are not covered by these cases at all.

Add real pull requests from your own repositories to `eval/cases.mjs` and rerun before relying on any number here.
