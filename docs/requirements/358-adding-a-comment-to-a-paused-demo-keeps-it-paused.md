---
id: 358
title: Adding a comment to a paused demo keeps it paused
status: draft # draft -> ready -> in-progress -> done
kind: feature
created: 2026-12-10
---

## Requirement

When I pause a demo to write a comment and then click the comment button, the demo starts playing
again. A paused demo must stay paused when I start a comment; a playing demo still pauses, as
today.

Context:

- User feedback, 2026-12-10. The user's setup had an r1q2 installation active (engine mode).
- `startComment()` in `DemoTimeline.tsx` sends `togglePause` only when the strip believes the demo
  plays. Suspected cause: the strip's pause state and the engine's disagree (a pause made in the
  engine window, by a bound key or the engine itself, does not reach the strip), so the toggle
  resumes instead. Story 362 has the same suspicion — refine checks whether one fix serves both.

## Acceptance Criteria

- [ ] **AC1** — A demo paused by the timeline button → Add comment → the demo stays paused and the
      comment field opens at the paused time.
- [ ] **AC2** — A demo paused in the engine window (bound pause key) → Add comment → the demo stays
      paused.
- [ ] **AC3** — A playing demo → Add comment → the demo pauses and the field opens (unchanged).
- [ ] **AC4** — AC1–AC3 hold in engine mode on an r1q2 and on a Q2PRO installation, and in
      integrated mode.

## Open Questions

## Decisions (Sprint)

## Plan

## Deliverables

## Model Hints

## Acceptance Tests

## Done
