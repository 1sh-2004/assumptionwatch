# AssumptionWatch

A monorepo built on top of the vendored [ARC](arc/) CLI (Architecture, Requirements, Assumptions, Decisions — traceability for humans and agents).

## Layout

| Path             | What it is                                                            |
| ---------------- | --------------------------------------------------------------------- |
| `arc/`           | Vendored upstream ARC CLI — self-contained, own install & lockfile     |
| `app/`           | The AssumptionWatch application (Bun workspace)                       |
| `packages/*`     | Shared AssumptionWatch packages (Bun workspace; later milestones)    |

`arc/` is intentionally **not** a Bun workspace member — it keeps its own `package.json`, `bun.lock`, and test suite so upstream merges stay clean.

## Development

```bash
bun install                      # root workspace
cd arc && bun install && bun test # ARC CLI (independent)
```

## Status

M0-1 (monorepo restructuring) complete. Extraction of the ARC domain core and the Forge-backed storage layer follow in later milestones.
