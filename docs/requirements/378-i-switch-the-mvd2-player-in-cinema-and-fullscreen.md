---
id: 378
title: I switch the MVD2 player in cinema and fullscreen
status: draft # draft -> ready -> in-progress -> done
kind: feature
prototypes: none
created: 2026-12-12
---

## Requirement

In cinema mode and in fullscreen I can switch the watched player of an MVD2 demo with the same
picker and previous/next buttons as on the normal timeline. For a demo without player views these
controls are not shown.

Context:

- User feedback, 2026-12-12. Story 357 added the picker and `[`/`]` keys on the normal strip and
  decided "the cinema bar gets none"; this reverses that decision.
- Depends on [[379]] and [[380]] for the picker's content and the cycle order.

## Acceptance Criteria

- [ ] **AC1** — With an MVD2 demo in cinema mode, the bar shows the previous button, the picker and
      the next button; each switches the watched player.
- [ ] **AC2** — The same in fullscreen.
- [ ] **AC3** — For a dm2 demo, cinema and fullscreen show none of these controls.
- [ ] **AC4** — A switch in cinema is kept when leaving cinema.

## Open Questions

## Decisions (Sprint)

## Plan

## Deliverables

## Model Hints

## Acceptance Tests

## Done
