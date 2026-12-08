This is the **AssumptionWatch** repository — a monorepo built on top of the vendored ARC CLI.

## Repository layout

- `arc/` — the vendored upstream ARC CLI (github.com/kegesch/arc), kept in its original internal layout. It is **not** part of the root Bun workspace; it has its own `package.json`, `bun.lock`, and `tsconfig.json`. Run its commands from `arc/` (see `arc/AGENTS.md`).
- `app/` — the AssumptionWatch application (Bun workspace member).
- `packages/*` — shared AssumptionWatch packages (Bun workspace members; populated in later milestones).
- `.github/workflows/` — CI and release workflows for the ARC CLI; all ARC build/test/publish steps run with `working-directory: arc`. The **root package must never be published** — npm publish steps are pinned to `arc/`.

## Root workspace

```json
{
  "workspaces": ["packages/*", "app"]
}
```

`arc/` is deliberately excluded so its lockfile and dependencies stay independent of AssumptionWatch's.

## Development

```bash
bun install                              # root workspace install
cd arc && bun install && bun test         # ARC CLI tests (independent)
```

## Architecture records

AssumptionWatch's own architectural records will live in ARC. Until then, see `arc/AGENTS.md` for how the vendored ARC CLI dogfoods itself in `arc/.arc/`.
