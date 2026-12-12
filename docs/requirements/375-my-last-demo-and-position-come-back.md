---
id: 375
title: My last demo and its position come back
status: draft # draft -> ready -> in-progress -> done
kind: feature
prototypes: none
created: 2026-12-12
---

## Requirement

When I leave the Demos tab and come back, and when I restart the launcher, the demo I watched last
is loaded again at the point where I paused or stopped it, so that I can continue where I was.

Context:

- User feedback, 2026-12-12.
- Depends on [[374]]: the engine is freed when I leave, so coming back reloads the demo and seeks.

## Acceptance Criteria

- [ ] **AC1** — Leaving Demos while a demo plays or is paused, then returning, shows the same demo
      selected and loaded at the same position (± 1 s), paused.
- [ ] **AC2** — After a launcher restart, the Demos tab opens with the last demo loaded at its last
      position, paused.
- [ ] **AC3** — A demo that was played to the end comes back at its start.
- [ ] **AC4** — If the last demo no longer exists, Demos opens as without a last demo and shows no
      error.
- [ ] **AC5** — For an MVD2 demo the watched player is restored too.

## Open Questions

- ~~After coming back: paused (default) or continue playing if it was playing?~~ answered → Decisions (Sprint) → A004

## Decisions (Sprint)

- **(User)** Restored demo paused or playing: always paused, after a tab switch and after a restart.

## Plan

## Deliverables

## Model Hints

## Acceptance Tests

## Done
