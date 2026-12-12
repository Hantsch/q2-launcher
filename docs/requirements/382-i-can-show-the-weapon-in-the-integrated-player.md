---
id: 382
title: I can show the weapons list in the integrated player
status: draft # draft -> ready -> in-progress -> done
kind: feature
prototypes: none
created: 2026-12-12
---

## Requirement

The HUD menu of the integrated player has an option to show the weapons HUD — the list on the
right side of the screen of the weapons the watched player carries.

Context:

- User feedback, 2026-12-12: "provide the option to show the weapons hud".
- HUD menu today: 2D, status bar, crosshair, chat, demo bar, pause (`hud-options-store.ts`,
  0.10.0). R1Q2 installations keep the visible reason `hudR1q2`.

## Acceptance Criteria

- [ ] **AC1** — The HUD menu has a "Weapons" option, off by default.
- [ ] **AC2** — With it on, the weapons list is drawn on the right side in a dm2 and an MVD2 demo; with it
      off it is not.
- [ ] **AC3** — The choice survives switching demos and a restart.

## Open Questions

- ~~"Weapons HUD" means which: the gun model in view (`cl_gun`), the weapon/ammo inventory list, or
  both? (Default: the gun model.)~~ answered → Decisions (Sprint) → A007

## Decisions (Sprint)

- **(User)** What "weapons HUD" means: the engine HUD that lists the weapons the watched player carries on the right side of the screen (shown by a `hud` command), not the gun model.

## Plan

## Deliverables

## Model Hints

## Acceptance Tests

## Done
