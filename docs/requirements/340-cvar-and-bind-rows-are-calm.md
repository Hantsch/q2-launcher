---
id: 340
title: Cvar and bind rows are calm
status: draft # draft -> ready -> in-progress -> done
kind: feature # feature | debt — debt counts against the profile's tech-debt-limit
created: 2026-12-02
---

## Requirement

In the config profile, cvar rows overlap (slider, value input, number), controls rows show up to four icon buttons with an always-visible red delete, and bound keys are solid flame blocks.

Source: design review [2026-12-02 baseline](../design/reviews/2026-12-02-baseline.md). Rules: DS-T9, DS-C1, DS-C4, DS-N3, DS-A3 in the [design system](../design/README.md). Screens: Config profile.

## Acceptance Criteria

- [ ] **AC1** — A cvar row is the label and cvar name on the left and one `sm` control on the right; slider, input and value do not overlap at 1280x800 and 940x620.
- [ ] **AC2** — Controls rows show the same set of action icons; the delete action appears on hover and focus or inside a `Menu`.
- [ ] **AC3** — A bound key slot uses the neutral selected look, not a flame fill.
- [ ] **AC4** — The Settings tab groups its info blocks as hints under one section header, filter and rows.

## Open Questions

## Decisions (Sprint)

## Plan

## Deliverables

## Model Hints

## Acceptance Tests

## Done
