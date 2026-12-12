---
id: 384
title: The server list has no gamemode filter
status: draft # draft -> ready -> in-progress -> done
kind: feature
prototypes: none
created: 2026-12-12
---

## Requirement

The server list's gamemode filter does not work, so it goes: no gamemode filter in the filter
bar, and saved quick filters keep working without it.

Context:

- User feedback, 2026-12-12: "gamemode quick filter does not work, either remove it or fix it" —
  the user chose removal (A008).
- `ServerListFilterBar.tsx`, `QuickFilterChipMenu.tsx`; quick filters save mod, gamemode, map,
  ping limit and quick toggles (story 366 extended them). The gamemode column, if any, is not in
  scope.

## Acceptance Criteria

- [ ] **AC1** — The Servers filter bar offers no gamemode filter, Online and LAN.
- [ ] **AC2** — A quick filter saved earlier with a gamemode still loads and applies its other
      criteria; the gamemode part is ignored.
- [ ] **AC3** — Saving a quick filter no longer stores a gamemode, and the "set a criterion first"
      hint no longer names gamemode.

## Open Questions

- ~~If the server data carries no reliable gamemode, remove the filter instead? (Default: fix it; the
  repro decides in refine.)~~ answered → Decisions (Sprint) → A008

## Decisions (Sprint)

- **(User)** Fix or remove the gamemode filter: remove the gamemode filter.

## Plan

## Deliverables

## Model Hints

## Acceptance Tests

## Done
