---
id: 335
title: Kit controls have a working small size
status: draft # draft -> ready -> in-progress -> done
kind: feature # feature | debt — debt counts against the profile's tech-debt-limit
created: 2026-12-02
---

## Requirement

`cn` does not merge classes, so size overrides on kit controls (`h-6`, `h-7`, `h-8`, `h-11`) are silently ignored: the action bar's map select asks for 24 px and renders 36 px. The kit needs a real `sm` size.

Source: design review [2026-12-02 baseline](../design/reviews/2026-12-02-baseline.md). Rules: DS-T9, DS-C1 in the [design system](../design/README.md). Screens: Shell chrome, Library, Config profile, Demos, Cinema overlay.

## Acceptance Criteria

- [ ] **AC1** — `Select` and `Input` accept `size="sm"` and render at the design system's dense height.
- [ ] **AC2** — The action bar map selects, the runner Steam select, the settings filter, the cvar row inputs and the demo checkboxes use kit sizes, not `className` height overrides.
- [ ] **AC3** — The Cinema overlay select uses a kit size or a documented overlay size.
- [ ] **AC4** — The design scan reports no own-look height override on a kit control.

## Open Questions

## Decisions (Sprint)

## Plan

## Deliverables

## Model Hints

## Acceptance Tests

## Done
