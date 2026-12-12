---
id: 371
title: Demos play only in the integrated player
status: draft # draft -> ready -> in-progress -> done
kind: feature
prototypes: none
created: 2026-12-12
---

## Requirement

Demos always play inside the launcher. The separate engine window and the switch between engine
and integrated playback are gone from the Demos screen, so that there is one way to watch a demo.

Context:

- User feedback, 2026-12-12 (two items: "disable engine window, only integrated" and "hide the
  engine switching option, use integrated as default").
- Today `playback-mode-store.ts` keeps an engine/integrated choice; engine mode starts the
  installation's executable (Demo browser, S28-S29). Integrated playback covers dm2, MVD2 and r1q2
  installations since S44/S49.
- Linux: integrated playback works there too, so nothing becomes unavailable per platform.

## Acceptance Criteria

- [ ] **AC1** — The Demos screen shows no engine/integrated switch anywhere (timeline, settings,
      cinema).
- [ ] **AC2** — Playing a demo always opens it in the integrated player, also for a user whose saved
      choice was engine mode.
- [ ] **AC3** — No playback action of the Demos screen starts an external engine window.
- [ ] **AC4** — Texts that explained an engine-mode limitation no longer appear.

## Open Questions

- ~~Remove the engine-mode code path entirely, or keep it unreachable behind no UI? (Default: remove
  the UI and the persisted choice; remove dead code in the same story where it is cheap.)~~ answered → Decisions (Sprint) → A002

## Decisions (Sprint)

- **(User)** How much of engine mode goes: the UI and the persisted choice; dead code removed where cheap.

## Plan

## Deliverables

## Model Hints

## Acceptance Tests

## Done
