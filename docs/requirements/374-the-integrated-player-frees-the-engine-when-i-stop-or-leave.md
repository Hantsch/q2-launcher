---
id: 374
title: The integrated player frees the engine when I stop or leave
status: draft # draft -> ready -> in-progress -> done
kind: feature
prototypes: none
created: 2026-12-12
---

## Requirement

When I stop a demo or switch to another tab, the integrated engine stops cleanly and gives its
memory, audio and CPU back, so that the launcher stays light while I do something else.

Context:

- User feedback, 2026-12-12.
- The engine runs as WebAssembly in the launcher document (`src/renderer/src/modules/replays/integrated/`,
  audio worklet `audio-worklet.ts`, session tokens in main `integrated-session.ts`).
- [[375]] restores the demo and position when I come back; this story only frees.

## Acceptance Criteria

- [ ] **AC1** — After Stop, no engine frame runs and no audio plays; the audio context is closed or
      suspended.
- [ ] **AC2** — After switching from Demos to another tab while a demo plays, the same holds.
- [ ] **AC3** — Main's integrated data session of that play is closed (its file handles released).
- [ ] **AC4** — Playing and stopping ten demos in a row leaves the renderer's memory within a fixed
      bound of the first play (no growth per play).
- [ ] **AC5** — Playing again after a stop works without a restart.

## Open Questions

## Decisions (Sprint)

## Plan

## Deliverables

## Model Hints

## Acceptance Tests

## Done
