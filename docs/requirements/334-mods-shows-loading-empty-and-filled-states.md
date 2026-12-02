---
id: 334
title: Mods shows loading, empty and filled states
status: draft # draft -> ready -> in-progress -> done
kind: feature # feature | debt — debt counts against the profile's tech-debt-limit
created: 2026-12-02
---

## Requirement

The Mods pane under the header is blank while loading and in the fixture: no skeleton, no empty state. The header and radii also depart from the collection archetype.

Source: design review [2026-12-02 baseline](../design/reviews/2026-12-02-baseline.md). Rules: DS-S1, DS-S2, DS-A1, DS-T6, DS-T7, DS-C2 in the [design system](../design/README.md). Screens: Mods.

## Acceptance Criteria

- [ ] **AC1** — While the mod list loads, the pane shows a skeleton in the shape of the tile grid.
- [ ] **AC2** — When there are no mods, the pane shows an `EmptyState` with its one action.
- [ ] **AC3** — With mods, tiles use `rounded-md` and the flame glow marks only the active item.
- [ ] **AC4** — The installation is one status line under the page header, not a boxed card.
- [ ] **AC5** — The detail panel's native select is the kit `Select` in a `Field`.

## Open Questions

## Decisions (Sprint)

## Plan

## Deliverables

## Model Hints

## Acceptance Tests

## Done
