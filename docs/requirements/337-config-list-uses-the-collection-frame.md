---
id: 337
title: The config list uses the collection page frame
status: draft # draft -> ready -> in-progress -> done
kind: feature # feature | debt — debt counts against the profile's tech-debt-limit
created: 2026-12-02
---

## Requirement

The config list shares the editor's wide `max-w-[92rem]` frame, so its title sits elsewhere than on Library and Downloads, and its profiles are rows in one panel instead of items.

Source: design review [2026-12-02 baseline](../design/reviews/2026-12-02-baseline.md). Rules: DS-A1, DS-N3, DS-T5 in the [design system](../design/README.md). Screens: Config list.

## Acceptance Criteria

- [ ] **AC1** — The config list sits in an `mx-auto max-w-5xl p-6 space-y-4` frame; the profile editor keeps the wide frame.
- [ ] **AC2** — Profiles are `SelectableRow`s or item panels with the active one marked per DS-A1.
- [ ] **AC3** — Both panels on the screen use `Panel p-5` with a section header.

## Open Questions

## Decisions (Sprint)

## Plan

## Deliverables

## Model Hints

## Acceptance Tests

## Done
