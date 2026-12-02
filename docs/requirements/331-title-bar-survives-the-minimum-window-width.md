---
id: 331
title: The title bar survives the minimum window width
status: draft # draft -> ready -> in-progress -> done
kind: feature # feature | debt — debt counts against the profile's tech-debt-limit
created: 2026-12-02
---

## Requirement

At 940 px the title bar pushes Settings and the window controls off-screen on every screen, so the window cannot be closed or moved from its chrome.

Source: design review [2026-12-02 baseline](../design/reviews/2026-12-02-baseline.md). Rules: DS-A0, open question 6 in the [design system](../design/README.md). Screens: Shell chrome; every screen at 940 px.

## Acceptance Criteria

- [ ] **AC1** — At 940x620 the Settings button and the minimise, maximise and close buttons are fully visible on every screen.
- [ ] **AC2** — Below the `lg` breakpoint the nav items show icons only, each with an accessible name; at 1280x800 the labels stay.
- [ ] **AC3** — The installation rail does not clip the QUAKE II wordmark at 940.

## Open Questions

## Decisions (Sprint)

## Plan

## Deliverables

## Model Hints

## Acceptance Tests

## Done
