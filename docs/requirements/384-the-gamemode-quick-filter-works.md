---
id: 384
title: The gamemode quick filter works
status: draft # draft -> ready -> in-progress -> done
kind: feature
prototypes: none
created: 2026-12-12
---

## Requirement

Filtering the server list by gamemode shows only servers of that gamemode, also when the filter is
saved and reused as a quick filter.

Context:

- User feedback, 2026-12-12: "gamemode quick filter does not work, either remove it or fix it".
- `ServerListFilterBar.tsx`, `QuickFilterChipMenu.tsx`; quick filters save mod, gamemode, map,
  ping limit and quick toggles (story 366 extended them).

## Acceptance Criteria

- [ ] **AC1** — Choosing a gamemode shows exactly the servers whose gamemode matches, Online and LAN.
- [ ] **AC2** — A quick filter saved with a gamemode restores it and shows the same servers.
- [ ] **AC3** — Servers with no known gamemode are handled as the Mod filter's Unknown choice does
      (366), or are named in the filter.

## Open Questions

- If the server data carries no reliable gamemode, remove the filter instead? (Default: fix it; the
  repro decides in refine.)

## Decisions (Sprint)

## Plan

## Deliverables

## Model Hints

## Acceptance Tests

## Done
