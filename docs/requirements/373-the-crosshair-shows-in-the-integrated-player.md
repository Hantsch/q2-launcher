---
id: 373
title: The crosshair shows in the integrated player
status: draft # draft -> ready -> in-progress -> done
kind: feature
prototypes: none
created: 2026-12-12
---

## Requirement

When the HUD menu's crosshair option is on, I see a crosshair in the integrated player.

Context:

- User feedback, 2026-12-12: "crosshair is not showing in integrated player".
- The HUD menu has a Crosshair option since 0.10.0 (`hud-options-store.ts`, locale
  `replays...hud.crosshair`). The crosshair image or a `crosshair` value of 0 may be the cause;
  [[372]] applies the installation's config.
- R1Q2 installations show the visible reason `hudR1q2` for HUD options; that stays.

## Acceptance Criteria

- [ ] **AC1** — With Crosshair on, the integrated player draws a crosshair at the screen centre in a
      dm2 demo and in an MVD2 demo.
- [ ] **AC2** — With Crosshair off, none is drawn.
- [ ] **AC3** — The choice survives switching demos and restarting the launcher.

## Open Questions

## Decisions (Sprint)

## Plan

## Deliverables

## Model Hints

## Acceptance Tests

## Done
