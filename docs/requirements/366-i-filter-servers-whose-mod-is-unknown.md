---
id: 366
title: I filter servers whose mod is unknown
status: draft # draft -> ready -> in-progress -> done
kind: feature
created: 2026-12-10
---

## Requirement

Servers whose mod the launcher cannot tell show "-" in the Mod column. I want an "Unknown" choice
in the Mod filter to see those servers, alone or together with other mods.

Context:

- User feedback, 2026-12-10.
- The Mod filter is multi-select, any-of (story 248); quick filters store the sets (story 197).
  The Location filter already has an Unknown entry (`ServerListFilterBar.tsx`).

## Acceptance Criteria

- [ ] **AC1** — The Mod filter offers an Unknown entry whose label matches the "-" in the list.
- [ ] **AC2** — Unknown alone shows only the servers shown with "-".
- [ ] **AC3** — Unknown together with other mods shows servers matching any of them.
- [ ] **AC4** — A quick filter saves Unknown and restores it, also after a restart.
- [ ] **AC5** — AC1–AC4 hold in the Online and the LAN list.

## Open Questions

## Decisions (Sprint)

## Plan

## Deliverables

## Model Hints

## Acceptance Tests

## Done
