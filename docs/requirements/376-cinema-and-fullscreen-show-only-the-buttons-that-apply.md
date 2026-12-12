---
id: 376
title: Cinema and fullscreen show only the buttons that apply
status: draft # draft -> ready -> in-progress -> done
kind: feature
prototypes: none
created: 2026-12-12
---

## Requirement

In cinema mode I see no fullscreen button. In fullscreen I see no "Exit cinema mode" button; the
fullscreen button reads "Exit fullscreen" and takes me back to the normal Demos view, the same as
leaving cinema.

Context:

- User feedback, 2026-12-12.
- Cinema lives in `src/renderer/src/modules/replays/cinema/`.

## Acceptance Criteria

- [ ] **AC1** — In cinema mode (not fullscreen) no fullscreen button is shown.
- [ ] **AC2** — In fullscreen no "Exit cinema mode" button is shown.
- [ ] **AC3** — In fullscreen the fullscreen button's tooltip and accessible name are "Exit
      fullscreen".
- [ ] **AC4** — Activating it leaves fullscreen and cinema and shows the normal Demos view, with the
      demo still at its position.
- [ ] **AC5** — Esc in fullscreen does the same as AC4.

## Open Questions

- ~~How does one reach fullscreen once cinema has no fullscreen button: a key (F11 / `f`), a button on
  the normal view, or both? (Default: a button on the normal timeline plus [[381]]'s shortcut.)~~ answered → Decisions (Sprint) → A005

## Decisions (Sprint)

- **(User)** How to reach fullscreen: only from the main Demos view, by its fullscreen button; cinema has no way into fullscreen.

## Plan

## Deliverables

## Model Hints

## Acceptance Tests

## Done
