---
id: 361
title: A paused demo is silent
status: draft # draft -> ready -> in-progress -> done
kind: feature
created: 2026-12-10
---

## Requirement

When I pause a demo, sometimes the last sound keeps repeating (a stuttering loop) until I resume.
A paused demo must be silent — in every playback mode and on every engine.

Context:

- User feedback, 2026-12-10: found in engine mode with an r1q2 installation active, but the rule
  holds everywhere (user, 2026-12-10). Engine mode on r1q2 plays the demo in r1q2 itself
  (`demo-play.ts`, `engine === 'r1q2'`), on Q2PRO in Q2PRO.
- Integrated mode suspends its AudioContext on pause (`integrated/audio-output.ts`); refine checks
  whether the loop can occur there too (e.g. a pause that does not go through `pause(true)`).
- "Sometimes": refine finds the condition (pause from the timeline vs. a bound key, window focus,
  the engine's sound driver).
- Expected manual residue: hearing an external engine's sound output.

## Acceptance Criteria

- [ ] **AC1** — Pausing an engine-mode demo on an r1q2 installation: no sound plays while paused.
- [ ] **AC2** — Pausing an engine-mode demo on a Q2PRO installation: no sound plays while paused.
- [ ] **AC3** — Pausing a demo in integrated mode: no sound plays while paused.
- [ ] **AC4** — AC1–AC3 hold however the pause was made: timeline button, bound key, cinema
      controls, and the pause before a new comment.
- [ ] **AC5** — Resuming plays sound normally again in every mode.

## Open Questions

## Decisions (Sprint)

## Plan

## Deliverables

## Model Hints

## Acceptance Tests

## Done
