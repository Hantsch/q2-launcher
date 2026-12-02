---
id: 344
title: Design token cleanup
status: draft # draft -> ready -> in-progress -> done
kind: debt # feature | debt — debt counts against the profile's tech-debt-limit
created: 2026-12-02
---

## Requirement

Twelve font sizes, twelve letter spacings, eight off-tier radii and several literal glow shadows are in use where the design system has a handful of tokens.

Source: design review [2026-12-02 baseline](../design/reviews/2026-12-02-baseline.md). Rules: DS-T2, DS-T4, DS-T6, DS-T7 in the [design system](../design/README.md). Screens: Shell chrome, Servers, Demos, Mods, Home, Library, Cinema overlay.

## Acceptance Criteria

- [ ] **AC1** — No `text-compact`, `text-base` or `text-xl` remains outside the documented exceptions.
- [ ] **AC2** — Letter spacing uses `tracking-title` or `tracking-label`; the scan reports no DS-T4 hit outside its `ALLOW` table.
- [ ] **AC3** — Radii are `xs`, `sm`, `md` or `full`; shadows are elevation tokens, and the flame glow is `shadow-flame`.
- [ ] **AC4** — `npm run design:scan` reports no DS-T1, DS-T2, DS-T4, DS-T6 or DS-T7 hit.

## Open Questions

## Decisions (Sprint)

## Plan

## Deliverables

## Model Hints

## Acceptance Tests

## Done
