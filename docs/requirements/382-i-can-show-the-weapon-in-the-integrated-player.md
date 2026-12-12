---
id: 382
title: I can show the weapon in the integrated player
status: draft # draft -> ready -> in-progress -> done
kind: feature
prototypes: none
created: 2026-12-12
---

## Requirement

The HUD menu of the integrated player has an option to show the weapon HUD, so that I see what the
watched player sees.

Context:

- User feedback, 2026-12-12: "provide the option to show the weapons hud".
- HUD menu today: 2D, status bar, crosshair, chat, demo bar, pause (`hud-options-store.ts`,
  0.10.0). R1Q2 installations keep the visible reason `hudR1q2`.

## Acceptance Criteria

- [ ] **AC1** — The HUD menu has a "Weapon" option, off by default.
- [ ] **AC2** — With it on, the chosen weapon element is drawn in a dm2 and an MVD2 demo; with it
      off it is not.
- [ ] **AC3** — The choice survives switching demos and a restart.

## Open Questions

- "Weapons HUD" means which: the gun model in view (`cl_gun`), the weapon/ammo inventory list, or
  both? (Default: the gun model.)

## Decisions (Sprint)

## Plan

## Deliverables

## Model Hints

## Acceptance Tests

## Done
