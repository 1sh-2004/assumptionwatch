# AssumptionWatch

**AssumptionWatch watches the assumptions your architecture silently depends on — and surfaces the moment code or documentation quietly contradicts them.**

Every team runs on assumptions: *"the v1 API keeps `customer_email`"*, *"this token lifetime won't change"*. They live in Confluence pages, Slack messages and hallway conversations. Nothing checks whether a pull request or a page edit quietly contradicts them — until something breaks in production and nobody remembers why the code was written that way in the first place.

AssumptionWatch closes that loop on Atlassian Forge:

1. **Register an assumption** — a claim, what would count as evidence against it (watched terms, optional path scopes), the Jira work that depends on it, and optionally the Confluence page it comes from.
2. **AssumptionWatch watches real change** — pull requests (via Bitbucket events) and source-page edits (via Confluence events).
3. **A contradiction becomes a finding** — pending, quoting the exact offending line from the real diff or page version, with the decisions and linked Jira work that rest on the assumption.
4. **A human decides** — nothing is written to Jira until someone approves the finding. Approval creates a revalidation task and comments on the linked issues, and the decision is recorded in an audit trail under the approver's account.

## The problem it solves

Architectural assumptions are the least-tracked artifacts in software: they carry the reasoning behind entire designs, yet they are invisible to the tools teams use every day. AssumptionWatch makes them first-class records in the Atlassian stack, so the conversation between *what we believed* and *what we changed* happens in Jira — with evidence, names and an audit trail — instead of nowhere.

It is deliberately a **signal system, not an oracle**: findings are labelled potential contradictions with explicit confidence levels, evidence is always the literal removed or changed line (never generated or paraphrased), and every Jira write happens only through a human action.

## How the pieces relate

- **Assumptions** are registered claims with a verification condition (watched terms, optional path prefixes), a version, linked Jira issues, and optionally a Confluence source page.
- **Evidence** is collected by event handlers: a Bitbucket pull-request diff, or the current/previous versions of a Confluence page. Evidence is deterministic, rule-based matching — comment lines, tests, fixtures, docs and changelogs are ignored; terms match as whole identifiers; changes outside the assumption's scope are ignored. Most edits correctly produce **no finding**.
- **Findings** are pending records — verdict (*potential contradiction* / *insufficient evidence* / *source document changed*), confidence, the cited evidence lines, the assumption version they were judged against, and the blast radius (decisions resting on it, linked Jira work). They are deduplicated atomically per PR commit / page version + assumption.
- **Human revalidation** is the only path that writes to Jira: approving a finding (with the signed-in user's context) creates a revalidation Task and evidence-citing comments on the linked issues; dismissing requires a reason. Every decision is recorded in an audit trail under the acting user.

## The two-app Forge architecture

Forge does not allow one app to hold Jira site scopes and Bitbucket workspace scopes together, so the system is two cooperating Forge apps that authenticate each other with HMAC-SHA256:

- **`forge-spike/jira-app` — "AssumptionWatch – Jira"**: the product. A Jira global page (UI Kit) for assumptions, findings and the audit trail; signed ingest endpoints for evidence; the human approval/resolver actions that write to Jira; and a Confluence trigger (the same app, installed on Confluence) that reads page versions on update and forwards them.
- **`forge-spike/bitbucket-app` — "AssumptionWatch - Bitbucket"**: a thin forwarder. On pull-request events it fetches the diff and forwards it, signed, to the Jira app's ingest endpoint.

App-to-app requests are signed over the exact transmitted body and verified fail-closed: HMAC-SHA256 signatures, a ±5-minute timestamp window, single-use nonce claims (atomic, with TTL), and strict payload validation with size caps. A missing or wrong secret rejects everything; a storage failure is reported as retriable, never as success.

## Confluence evidence

An assumption can name a Confluence page as its **source**. When that page is edited, the Confluence installation of the jira-app fetches the current *and* previous page versions, reduces both to text, and forwards them — signed — to the ingest endpoint. A watched term that disappears between versions raises a finding citing the page version and the removed line; edits that don't touch a watched term raise nothing.

## Repository layout

| Path | What it is |
| --- | --- |
| `forge-spike/` | **The AssumptionWatch Forge implementation** (both apps, tests, evaluation) — see [`forge-spike/README.md`](forge-spike/README.md) |
| `arc/` | Vendored upstream [ARC](https://github.com/kegesch/arc) CLI (MIT © kegesch) — architecture/requirements/assumptions traceability for humans and agents; AssumptionWatch reuses ARC's entity model and dependency graph as its domain core |
| `app/` | Bun-workspace scaffold for the later AssumptionWatch application milestones (the `packages/*` workspace entries in `package.json` are reserved for shared packages, not yet created) |
| `LICENSE` | MIT license (applies to the repository; see attribution below) |
| `AGENTS.md` | Agent instructions for this monorepo |

The Forge source lives under `forge-spike/jira-app` and `forge-spike/bitbucket-app`. `arc/` is intentionally **not** a Bun workspace member — it keeps its own `package.json`, `bun.lock` and test suite so upstream merges stay clean.

## Trying it out

Setup, deployment and a step-by-step clean-site installation rehearsal are documented in:

- [`forge-spike/README.md`](forge-spike/README.md) — architecture, configuration, troubleshooting, and honest status of what is verified on real Forge versus locally.
- [`forge-spike/REHEARSAL.md`](forge-spike/REHEARSAL.md) — the clean-site installation checklist with stop conditions.

Prerequisites: Node 22/24, the [Forge CLI](https://developer.atlassian.com/platform/forge/installing/), a Jira site with Confluence, and a Bitbucket workspace you administer.

```bash
bun install                                   # root workspace
cd arc && bun install && bun test             # ARC CLI (independent)
cd ../forge-spike/jira-app && npm install      # Forge app dependencies
```

## The ARC foundation and attribution

AssumptionWatch is built on [ARC](https://github.com/kegesch/arc) (MIT © 2026 kegesch) — an open-source CLI for Architecture, Requirements, Assumptions and Decisions traceability. The Forge app embeds ARC's entity model (assumptions, decisions, requirements and their dependency graph) as its domain core (`forge-spike/jira-app/arc-core-src/`, compiled to `src/arc-core.js`, with one function removed) so that "decisions resting on this assumption" is a real graph traversal, not a lookup. ARC itself is vendored under `arc/` in its original layout, keeps its own install and lockfile, and dogfoods its own architecture records in `arc/.arc/`. See `forge-spike/THIRD_PARTY_NOTICES.md` for the attribution notice.

## Status and known limitations

AssumptionWatch is a Codegeist 2026 prototype, deployed and verified in the Forge **development environment only** (verified live on real Forge, 9–12 December 2026: pull-request → finding with cited evidence, negative-control abstention, idempotent replay, human approval → Jira task + audit trail, and Confluence page edit → finding). Honest boundaries:

- **Deterministic, rule-based evidence matching** — explainable by design, not semantic or AI-driven understanding of code. The labelled evaluation set is small (41 hand-written cases, one author) and documented with its own caveats in `forge-spike/jira-app/eval/RESULTS.md`.
- **Single-user development environment** — there is no role-based access control on the approval actions yet; anyone who can open the app page can act. The audit trail records who acted, but is application storage, not a tamper-proof ledger.
- **Event coverage** is what Forge delivers: Bitbucket pull-request created/updated and Confluence page-updated events. Confluence's page-update event is community-reported as occasionally delayed; the README documents the fallback.
- **Approval is not transactional across multiple Jira writes** — errors are recorded on the finding, not rolled back.
- Path scoping applies to code diffs only; Confluence findings are matched on the registered source page regardless of paths.

See [`forge-spike/README.md`](forge-spike/README.md) for the full, deliberately blunt status section — including which platform behaviors are verified on real Forge versus covered by local tests only.

## License

MIT — see [LICENSE](LICENSE). The vendored ARC CLI under `arc/` is MIT © 2026 kegesch ([upstream](https://github.com/kegesch/arc)); its license is preserved at `arc/LICENSE` and its notice at `forge-spike/THIRD_PARTY_NOTICES.md`.
