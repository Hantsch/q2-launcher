---
id: 357
title: I switch the POV of an MVD2 demo with a key or a button
status: draft # draft -> ready -> in-progress -> done
kind: feature
created: 2026-12-10
---

## Requirement

While an MVD2 demo plays I want to jump to the next or previous player with a keyboard shortcut
and with buttons on the timeline, without opening the player picker each time.

Context:

- User feedback, 2026-12-10.
- Integrated mode has a player picker menu (story 319, `PovMenu.tsx`, `setPov` on the player API);
  engine mode shows the visible reason `replays.player.unavailable.povEngineMode`, a dm2 demo
  `replays.player.unavailable.povNeedsMvd2`.
- Timeline keys today: `,` / `.` step a frame (`DemoTimeline.tsx`); the key hint
  `replays-timeline-keys` lists them. Engine binds for demo playback live in the Controls tab
  (story 167).
- Fixture: `tests/engine/demos/two-players.mvd2` (two players). The user's untracked
  `shad_yin_kaktus_edlcc2026.mvd2` (map `kaktus`, game dir `opentdm`) is a local repro only.

## Acceptance Criteria

- [ ] **AC1** — With an MVD2 playing in integrated mode, a "Next player" and a "Previous player"
      button switch the watched player in client order and wrap around at the ends.
- [ ] **AC2** — A keyboard shortcut does the same for next and previous while the Demos view or
      cinema has focus; the timeline's key hint names the keys.
- [ ] **AC3** — After every switch the picker's check mark and the live player info show the new
      player.
- [ ] **AC4** — For a dm2 demo the buttons and the shortcut do nothing; the buttons are disabled
      with the visible reason the picker already shows.
- [ ] **AC5** — In engine mode the buttons are visible; whether they work there is settled in Open
      Questions — if not, they are disabled with the visible engine-mode reason.

## Open Questions


## Decisions (Sprint)

- POV switching is integrated mode only; engine mode keeps its visible unavailable reason. Keys `[` previous / `]` next, launcher-only (not bindable in the Controls tab). Defaults taken without a clarify round.

## Plan

## Deliverables

## Model Hints

## Acceptance Tests

## Done
