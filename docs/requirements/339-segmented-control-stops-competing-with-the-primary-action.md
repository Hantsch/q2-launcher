---
id: 339
title: Segmented controls stop competing with the primary action
status: draft # draft -> ready -> in-progress -> done
kind: feature # feature | debt — debt counts against the profile's tech-debt-limit
created: 2026-12-02
---

## Requirement

`SegmentedControl` draws its selected option with the flame fill, so "Online" in Servers and "Engine window" in Demos read as second primary actions.

Source: design review [2026-12-02 baseline](../design/reviews/2026-12-02-baseline.md). Rules: DS-T1, open question 2 in the [design system](../design/README.md). Screens: Servers, Demos.

## Acceptance Criteria

- [ ] **AC1** — The selected option of a `SegmentedControl` uses the neutral selected look (flame tint and flame text), not the flame fill.
- [ ] **AC2** — Servers and Demos toolbars show exactly one flame-filled control.
- [ ] **AC3** — The selected state is also conveyed without colour alone.

## Open Questions

## Decisions (Sprint)

## Plan

## Deliverables

## Model Hints

## Acceptance Tests

## Done
