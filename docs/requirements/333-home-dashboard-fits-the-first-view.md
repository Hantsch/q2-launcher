---
id: 333
title: The home dashboard fits the first view
status: draft # draft -> ready -> in-progress -> done
kind: feature # feature | debt — debt counts against the profile's tech-debt-limit
created: 2026-12-02
---

## Requirement

The hero takes about 320 px, so the Config profiles tile runs under the action bar and at 940 only the top of one tile shows. The tiles are not aligned to the column and scroll inside themselves.

Source: design review [2026-12-02 baseline](../design/reviews/2026-12-02-baseline.md). Rules: DS-A5, DS-C1 in the [design system](../design/README.md). Screens: Home.

## Acceptance Criteria

- [ ] **AC1** — At 1280x800 both default tiles are fully visible without scrolling the page.
- [ ] **AC2** — The hero is capped at the height of reference `dashboard`.
- [ ] **AC3** — The two default tiles fill the row and align with the hero's left edge.
- [ ] **AC4** — Tile content is sized to its content, with no nested scrollbar in the default layout.
- [ ] **AC5** — The carousel's dots, counter and pause control are kit `IconButton`s with labels.

## Open Questions

## Decisions (Sprint)

## Plan

## Deliverables

## Model Hints

## Acceptance Tests

## Done
