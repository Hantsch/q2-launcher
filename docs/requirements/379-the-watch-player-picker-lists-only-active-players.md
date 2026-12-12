---
id: 379
title: The watch-player picker lists only active players
status: draft # draft -> ready -> in-progress -> done
kind: feature
prototypes: none
created: 2026-12-12
---

## Requirement

The "Watch player" picker of an MVD2 demo lists only players who are in the game, not spectators,
so that every choice shows someone playing.

Context:

- User feedback, 2026-12-12.
- Picker: `PovMenu.tsx` (story 319), roster from the player API (`PovInfo`).

## Acceptance Criteria

- [ ] **AC1** — For an MVD2 demo with players and spectators, the picker lists exactly the players.
- [ ] **AC2** — A client who joins the game mid-demo appears once they play; one who goes to
      spectate disappears.
- [ ] **AC3** — If the watched player becomes a spectator, the picker shows no stale check mark.

## Open Questions

- Which demo field marks a spectator reliably across mods (OpenTDM, vanilla DM)? To be found in
  refine.

## Decisions (Sprint)

## Plan

## Deliverables

## Model Hints

## Acceptance Tests

## Done
