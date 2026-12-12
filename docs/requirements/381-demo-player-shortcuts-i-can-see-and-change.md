---
id: 381
title: Demo player shortcuts I can see and change
status: draft # draft -> ready -> in-progress -> done
kind: feature
prototypes: none
created: 2026-12-12
---

## Requirement

The demo player has keyboard shortcuts for play/pause, switching views (normal, cinema,
fullscreen), forward/backward, volume and adding a comment. Each control's tooltip names its key,
and I can change the keys in Settings.

Context:

- User feedback, 2026-12-12.
- Existing keys: `,` / `.` frame step (`DemoTimeline.tsx`), `[` / `]` POV (story 357), key hint
  `replays-timeline-keys`.
- Shortcuts act while the Demos view or cinema has focus and never while typing in a text field.

## Acceptance Criteria

- [ ] **AC1** — Default keys exist for: play/pause, cinema on/off, fullscreen on/off, seek back,
      seek forward, volume down, volume up, mute, add comment, previous/next player, frame step.
- [ ] **AC2** — Each control's tooltip shows its current key.
- [ ] **AC3** — Settings has a "Demo player shortcuts" section listing every action with its key;
      I can assign a new key and reset to the default.
- [ ] **AC4** — Assigning a key already used by another action is refused with a visible message
      naming that action.
- [ ] **AC5** — A changed key works immediately and survives a restart.
- [ ] **AC6** — No shortcut fires while focus is in a text field (comment text, search).

## Open Questions

- ~~Default keys: Space play/pause, C cinema, F fullscreen, ←/→ seek 5 s, ↓/↑ volume, M mute, N add
  comment, `[`/`]` player, `,`/`.` frame step — accept?~~ answered → Decisions (Sprint) → A006

## Decisions (Sprint)

- **(User)** Default shortcut keys: the proposed defaults, except previous/next player on `1` / `2` instead of `[` / `]`.

## Plan

## Deliverables

## Model Hints

## Acceptance Tests

## Done
