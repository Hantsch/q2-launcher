---
id: 365
title: I set launch parameters per installation
status: draft # draft -> ready -> in-progress -> done
kind: feature
created: 2026-12-10
---

## Requirement

Each installation gets a text field for extra launch parameters (for example
`+set rate 25000 +exec mine.cfg`). They are saved with the installation and added to every launch
of it — Play and Join alike.

Context:

- User feedback, 2026-12-10; "every launch" confirmed by the user.
- The model exists without a UI: `Installation.launchArgs` (`src/shared/types/installation.ts`),
  `installations:update` accepts it (≤ 64 arguments, ≤ 500 characters each,
  `src/shared/ipc-schemas.ts`), and `buildLaunchArgs` already adds it to every launch, after the
  engine and mod switches and before `+map` / `+connect` (`src/main/services/launch-plan.ts`).

## Acceptance Criteria

- [ ] **AC1** — The installation's settings in Library show a "Launch parameters" text field with
      the current value.
- [ ] **AC2** — Saving stores the value for that installation only; it is still there after a
      restart.
- [ ] **AC3** — Play and Join of that installation start the game with those parameters.
- [ ] **AC4** — A quoted value stays one argument (`+set name "a b"`); unbalanced quotes or input
      over the limits is refused with a visible reason and nothing is saved.
- [ ] **AC5** — An empty field adds no parameters.

## Open Questions


## Decisions (Sprint)

- Launch parameters apply to normal launches only, not to engine-mode demo playback (which builds its own arguments). Default taken without a clarify round.

## Plan

## Deliverables

## Model Hints

## Acceptance Tests

## Done
