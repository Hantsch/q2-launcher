---
id: 380
title: Next and previous player visit every player
status: draft # draft -> ready -> in-progress -> done
kind: feature
prototypes: none
created: 2026-12-12
---

## Requirement

Pressing "next player" repeatedly visits every player once before it comes back to the first;
"previous" does the same in reverse. I never have to go backwards to reach a player I skipped.

Context:

- User feedback, 2026-12-12: "sometimes I have to cycle back to get to earlier players".
- `adjacentPov` in `src/renderer/src/modules/replays/pov-cycle.ts` orders by client number; the
  roster it gets may change between presses or include spectators ([[379]]), or `current` may not
  match the engine's actual POV.

## Acceptance Criteria

- [ ] **AC1** — With N players, N presses of next from any start watch every player exactly once
      and return to the start.
- [ ] **AC2** — The same for previous, in reverse order.
- [ ] **AC3** — The order is the one the picker shows.
- [ ] **AC4** — It holds on `tests/engine/demos/two-players.mvd2` and on a fixture with at least four
      players, in the real integrated player.

## Open Questions

## Decisions (Sprint)

## Plan

## Deliverables

## Model Hints

## Acceptance Tests

## Done
