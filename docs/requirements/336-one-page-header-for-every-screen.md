---
id: 336
title: One page header for every screen
status: draft # draft -> ready -> in-progress -> done
kind: feature # feature | debt — debt counts against the profile's tech-debt-limit
created: 2026-12-02
---

## Requirement

Eight screens hand-build their `h1` header with a tracking literal. The kit gets a `PageHeader` (title, count or status line, actions) and the screens use it.

Source: design review [2026-12-02 baseline](../design/reviews/2026-12-02-baseline.md). Rules: DS-C6, DS-T4 in the [design system](../design/README.md). Screens: Library, Config list, Downloads, Mods, Servers, Demos, Settings, Assets.

## Acceptance Criteria

- [ ] **AC1** — The kit exports `PageHeader`; the reference page shows it in place of its planned marker.
- [ ] **AC2** — Library, Config list, Downloads, Mods, Servers, Demos, Settings and Assets render their header with it.
- [ ] **AC3** — The design scan reports no DS-C6 hit.
- [ ] **AC4** — Header title, count and actions line up at the same position on every collection page at 1280x800.

## Open Questions

## Decisions (Sprint)

## Plan

## Deliverables

## Model Hints

## Acceptance Tests

## Done
