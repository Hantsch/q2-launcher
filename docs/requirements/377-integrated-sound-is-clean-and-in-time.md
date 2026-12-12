---
id: 377
title: Integrated sound is clean and in time
status: draft # draft -> ready -> in-progress -> done
kind: feature
prototypes: none
created: 2026-12-12
---

## Requirement

The integrated player's sound is not distorted and not late: loud scenes do not clip and cut
frequencies, and a shot is heard when it is seen.

Context:

- User feedback, 2026-12-12: "sounds clipped like it is too loud and some frequencies get cut
  off, also slightly delayed sometimes".
- Audio path: engine software mixer → `audio-ring.ts` → `audio-worklet.ts` / `audio-output.ts`.
  Likely suspects: no headroom / hard clipping in the mix or the int16→float conversion, a sample
  rate mismatch with resampling, ring-buffer latency growing on underruns.
- Related: 307 (export A/V sync, blocked on TD-104) — this story is about live playback.

## Acceptance Criteria

- [ ] **AC1** — For a fixed loud test demo segment, the output buffer has no run of samples at full
      scale (no hard clipping).
- [ ] **AC2** — The output sample rate equals the audio context's rate, or the resampler passes a
      sine sweep test without aliasing above a named threshold.
- [ ] **AC3** — The ring buffer's latency stays below a named bound (e.g. 100 ms) for a 5-minute
      playback, including after a pause/resume and a seek.
- [ ] **AC4** — Volume 100 % is no louder than the installation's engine at the same `s_volume`
      (named tolerance).
- [ ] **AC5** — Manual residue expected: listening to a real demo — does it sound clean and in time?

## Open Questions

## Decisions (Sprint)

## Plan

## Deliverables

## Model Hints

## Acceptance Tests

## Done
