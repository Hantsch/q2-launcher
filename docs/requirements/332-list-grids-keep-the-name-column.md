---
id: 332
title: Server and demo lists keep their name column
status: draft # draft -> ready -> in-progress -> done
kind: feature # feature | debt — debt counts against the profile's tech-debt-limit
created: 2026-12-02
---

## Requirement

In Servers and Demos the name column collapses to zero width because the fixed-width column templates are wider than the list pane. Names are unreadable, a badge overlaps the copy button, and at 940 the list is cut off.

Source: design review [2026-12-02 baseline](../design/reviews/2026-12-02-baseline.md). Rules: DS-A2 in the [design system](../design/README.md). Screens: Servers, Demos.

## Acceptance Criteria

- [ ] **AC1** — At 1280x800 and 940x620 every Servers row shows its name and address; the name column shrinks last.
- [ ] **AC2** — Secondary columns (location, ping, record) hide below `lg` instead of squeezing the name.
- [ ] **AC3** — The copy button and the "Waiting for an opponent" badge do not overlap.
- [ ] **AC4** — Demo rows show their name and are no taller than a Servers row at 1280x800.
- [ ] **AC5** — At 940 the detail pane keeps its `w-80` width and its empty state is fully visible.

## Open Questions

## Decisions (Sprint)

## Plan

## Deliverables

## Model Hints

## Acceptance Tests

## Done
