---
id: 342
title: Choice dialogs use ChoiceCard
status: draft # draft -> ready -> in-progress -> done
kind: feature # feature | debt — debt counts against the profile's tech-debt-limit
created: 2026-12-02
---

## Requirement

Remove installation, the bootstrap steps, the retail upgrade and the icon picker hand-build their choice cards from raw buttons; the description sits outside the card.

Source: design review [2026-12-02 baseline](../design/reviews/2026-12-02-baseline.md). Rules: DS-C1 in the [design system](../design/README.md). Screens: Dialogs.

## Acceptance Criteria

- [ ] **AC1** — The kit exports `ChoiceCard` (radio semantics, description inside the card); the reference shows it.
- [ ] **AC2** — Remove installation, the three bootstrap steps, the retail upgrade dialog and the icon picker use it where a choice is made.
- [ ] **AC3** — The design scan reports no raw choice-card button in those files.

## Open Questions

## Decisions (Sprint)

## Plan

## Deliverables

## Model Hints

## Acceptance Tests

## Done
