---
id: 389
title: The volume control reaches the integrated player's mixer
status: draft # draft -> ready -> in-progress -> done
kind: debt # feature | debt — debt counts against the profile's tech-debt-limit
prototypes: none
created: 2026-12-13
---

## Requirement

Found while building story 377 (S51): the engine export `_q2l_set_volume` (engine patch 0011) sets
`s_volume` with `Cvar_Set(..., FROM_CODE)`, which skips the cvar's `changed` callback, so `snd_vol`
never updates and a runtime volume change through that export does nothing. The session sets
`s_volume` with `+set` at launch and is unaffected; a user changing the volume while a demo plays is
not. A player who moves the volume slider during playback must hear the new level.

## Acceptance Criteria

- [ ] **AC1** — After `_q2l_set_volume(0.25)` during playback, the engine's mixer volume (`snd_vol`)
      equals the new value within one frame.
- [ ] **AC2** — In the integrated player, moving the volume control during playback changes the
      captured output level (engine lane, shareware data).

## Open Questions

## Decisions (Sprint)

## Plan

## Done
