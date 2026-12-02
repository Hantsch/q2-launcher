---
id: 338
title: Destructive confirms focus Cancel
status: draft # draft -> ready -> in-progress -> done
kind: feature # feature | debt — debt counts against the profile's tech-debt-limit
created: 2026-12-02
---

## Requirement

A destructive confirm opens with focus on the dialog body, so a reflexive Enter is one step from confirming. Cancel should hold focus.

Source: design review [2026-12-02 baseline](../design/reviews/2026-12-02-baseline.md). Rules: DS-C3 in the [design system](../design/README.md). Screens: Dialogs (every destructive confirm).

## Acceptance Criteria

- [ ] **AC1** — `Modal` accepts an initial-focus target.
- [ ] **AC2** — A `ConfirmDialog` with `tone="danger"` opens with focus on Cancel.
- [ ] **AC3** — A non-destructive confirm keeps its current initial focus.
- [ ] **AC4** — The Remove installation and Discard changes dialogs open with Cancel focused.

## Open Questions

## Decisions (Sprint)

## Plan

## Deliverables

## Model Hints

## Acceptance Tests

## Done
