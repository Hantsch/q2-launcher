---
id: 362
title: The play/pause button shows what it will do
status: draft # draft -> ready -> in-progress -> done
kind: feature
created: 2026-12-10
---

## Requirement

The timeline's toggle button must show Pause while the demo plays and Play while it is paused.
Today it sometimes shows the wrong one.

Context:

- User feedback, 2026-12-10. The user's setup had an r1q2 installation active (engine mode).
- `DemoTimeline.tsx` picks the icon and label from `paused`: in integrated mode the player's own
  view, in engine mode the optimistic timeline (`shown.paused`). Suspected cause: a pause made in
  the engine window (bound key from story 167, the engine's own pause) or the demo's end never
  reaches the strip. Story 358 has the same suspicion.

## Acceptance Criteria

- [ ] **AC1** — While the demo plays, the button shows the Pause icon and the label "Pause".
- [ ] **AC2** — While the demo is paused, the button shows the Play icon and the label "Play".
- [ ] **AC3** — AC1 and AC2 hold after pausing or resuming from the timeline, from a bound key in
      the engine window, and after a seek or a speed change.
- [ ] **AC4** — AC1–AC3 hold in engine mode on r1q2 and Q2PRO, in integrated mode, and in cinema's
      controls.

## Open Questions

## Decisions (Sprint)

## Plan

## Deliverables

## Model Hints

## Acceptance Tests

## Done
