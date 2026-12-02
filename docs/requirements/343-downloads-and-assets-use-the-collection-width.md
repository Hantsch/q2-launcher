---
id: 343
title: Downloads and Assets use the collection width
status: draft # draft -> ready -> in-progress -> done
kind: feature # feature | debt — debt counts against the profile's tech-debt-limit
created: 2026-12-02
---

## Requirement

Downloads and Assets use `max-w-3xl`, so their left edge does not line up with Library. Assets also replaces `EmptyState` with a hand-built notice, and Downloads shows a bare dash for an empty cache.

Source: design review [2026-12-02 baseline](../design/reviews/2026-12-02-baseline.md). Rules: DS-A1, DS-C9, DS-S1, DS-T2 in the [design system](../design/README.md). Screens: Downloads, Assets.

## Acceptance Criteria

- [ ] **AC1** — Downloads and Assets use `max-w-5xl`, or the design document records `max-w-3xl` as a reading-column exception for them.
- [ ] **AC2** — The Assets "coming in a later release" notice is an `EmptyState`; the highlights sit in a `Panel` with a section header on 14 px body text.
- [ ] **AC3** — An empty download cache shows "0 B · 0 items" or a skeleton while loading, never a bare dash.

## Open Questions

## Decisions (Sprint)

## Plan

## Deliverables

## Model Hints

## Acceptance Tests

## Done
