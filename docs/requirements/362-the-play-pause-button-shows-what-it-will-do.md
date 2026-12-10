---
id: 362
title: The play/pause button shows what it will do
status: ready # draft -> ready -> in-progress -> done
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

- **Root cause.** On Q2PRO an engine-side pause (bound key, `pause` in the console) already reaches
  the strip through the `$cl_paused` poll within ~250 ms; the wrong face comes from the demo's end:
  on `Demo finished` main stops the position push and `applyState('finished')` keeps the last
  `paused`, while the toggle's icon/label read only `paused || startFailed`, so a finished demo shows
  Pause (integrated: `reducePlayerView` keeps `paused` at `ended` too). Reason: traced in
  `playback-control.ts`, `playback-store.ts` (`applyState`), `DemoTimeline.tsx`, `CinemaOverlay.tsx`.
- **A finished demo's toggle shows Play and is inert** (`aria-disabled`, no hint of its own: the
  strip's visible state text already reads "Finished"); a seek in integrated mode clears `ended` and
  re-enables it. Reason: neither engine resumes a finished demo on `pause`, so an active Play would
  not do what it shows.
- **One face rule for strip and cinema.** The icon/label decision moves into one pure helper used by
  `DemoTimeline` and `CinemaOverlay`. Reason: the two components carry the same expression today and
  the bug is in both.
- **r1q2 in engine mode stays as it is**: the launcher has no channel to r1q2 (`engine-less`
  channel, `paused: null` always; replays-module.md: "R1Q2 has no … pause"), so every steering
  control incl. the toggle is visible, disabled, with the R1Q2 reason as text. AC4's r1q2 part is
  that state; r1q2 users who want a live toggle use integrated mode (story 363). Reason: the strip
  cannot show a pause state no engine reports, and CLAUDE.md's parity rule asks for exactly a
  disabled control with visible reason.
- **Integrated mode has no "bound key in the engine window"** (no keyboard focus reaches the
  integrated engine), so AC3's key case is proven on engine mode only. Reason: replays-module.md,
  integrated mode: "no focus or keys for the engine".
- **Out of scope: a launcher click and an engine key landing within one poll.** The pause chain then
  reads the engine's state as stale until its 5 s give-up, then shows the truth. Reason: telling
  them apart needs the engine's ACK in the renderer (an IPC change); the window self-heals and is
  not the reported symptom.
- **Proof stays in existing flows** (`replays-timeline`, `replays-integrated-timeline`,
  `replays-cinema`), no new flow. Reason: every case is a step on a path those flows already walk.

## Plan

1. D1 — one pure rule for the toggle's face (`toggle-face.ts`): Play when paused, ended or the start
   failed, else Pause. `DemoTimeline` and `CinemaOverlay` take icon and label from it;
   `controlAvailability` makes the toggle inert at the demo's end. Unit + component tests, systems
   doc, changelog.
2. D2 — e2e proof in the existing flows: engine mode (Q2PRO stub) pause by the key lever, seek, speed
   and the end; integrated mode toggle/seek/speed; cinema's toggle label.

Order: D1, then D2. Story 358 reads the same `paused`; this story does not change its value outside
the end, so 358 builds on it unchanged.

## Deliverables

- **D1 — the toggle's face follows the state, and a finished demo shows Play.**
  New `src/renderer/src/modules/replays/toggle-face.ts`: `toggleShowsPlay({ paused, ended, failed }):
boolean` — true when `failed || ended || paused`. Pure, no React. Test
  `toggle-face.test.ts` beside it.
  `components/DemoTimeline.tsx` (toggle at ~line 385: label `common.action.play` /
  `replays.timeline.pause`, icon `Play` / `Pause`) and `cinema/CinemaOverlay.tsx` (~line 204,
  `cinema-toggle`) use the helper instead of their own `paused || startFailed` / `paused` expression;
  `startComment`, `enterFullscreen` and cinema's fullscreen resume keep reading `paused` as today.
  `control-availability.ts`: `toggle` is `NO_REASON` (disabled, no reason key) when `ended` and the
  session has not failed, in engine and integrated mode; the R1Q2-locked branch is untouched. In
  `CinemaOverlay` the toggle is `aria-disabled` and its click/Space does nothing while `ended`.
  UI: no new control or style — the strip's archetype and `IconButton` from
  `components/ui/Button.tsx` as today (design system `docs/design/README.md`); disabled is the kit's
  `aria-disabled` look.
  Tests: `toggle-face.test.ts` › "a playing demo shows Pause, a paused one Play", "a finished or
  failed demo shows Play"; `control-availability.test.ts` › "a finished demo's toggle is inert";
  `components/DemoTimeline.test.tsx` › "a finished demo's toggle reads Play and sends nothing" (engine
  session with `view.ended`, and integrated with `playerView.ended`); `cinema/CinemaOverlay.test.tsx`
  › "the cinema toggle reads Play when paused or finished and Pause while playing".
  Docs: `docs/systems/replays-module.md`, the `DemoTimeline`/`CinemaOverlay` line: the toggle shows
  Play when paused or finished, Pause while playing; inert at the end. `CHANGELOG.md` under
  `## Unreleased` / `### Fixed`: "Demo timeline: play/pause shows Play when paused or finished, Pause
  while playing."

- **D2 — the flows prove the face on every path.** No product code.
  `scripts/flows/replays-timeline.mjs` (engine mode, stub engine `scripts/lib/stub-engine.cjs`,
  which mirrors Q2PRO's `$cl_paused`): `setup()` also passes
  `Q2L_UI_ENGINE_KEYS_FILE: files.keysFile` (`replaysTimelineEngineFiles()` in
  `scripts/lib/fixture/replays-play.mjs` already returns it; mirror `scripts/flows/replays-fullscreen.mjs`
  for writing the file). In the existing "play/pause toggles the engine's pause" step, assert the
  toggle's `aria-label` reads `Pause` before and `Play` after the first click, `Pause` after the
  second. New steps, before the final "the game exits" step:
  "a pause from the engine window flips the toggle" — write `pause\n` to the keys file, poll the label
  to `Play`, write it again, poll to `Pause` (no launcher command logged);
  "seek and speed keep the toggle's face" — paused: a bar click and a speed change, label stays
  `Play`; playing: the same, label stays `Pause`;
  "a finished demo's toggle reads Play" — resume, press `End` on the seek bar, wait for the strip's
  state text "Finished", label `Play` and `aria-disabled="true"`.
  `scripts/flows/replays-integrated-timeline.mjs`: in its pause step assert the label `Play` after the
  pause and `Pause` after resuming; after a seek click and a speed change the label is unchanged.
  `scripts/flows/replays-cinema.mjs`: in "a paused demo keeps the controls up" assert
  `cinema-toggle`'s `aria-label` is `Play`, and `Pause` after "Space resumes".
  Labels are read via `getAttribute('aria-label')`, as `replays-timeline-optimistic.mjs` does;
  waits use the flow's own budget (`FLOW_WAIT_BUDGET_MS`), never a fixed sleep.

## Model Hints

Review: → default

## Acceptance Tests

- AC1 → unit `src/renderer/src/modules/replays/toggle-face.test.ts` › "a playing demo shows Pause, a
  paused one Play"; e2e `scripts/flows/replays-timeline.mjs` › "play/pause toggles the engine's pause"
- AC2 → same tests as AC1 (one behaviour seen twice)
- AC3 → e2e `scripts/flows/replays-timeline.mjs` › "a pause from the engine window flips the toggle",
  "seek and speed keep the toggle's face", "a finished demo's toggle reads Play"; unit
  `src/renderer/src/modules/replays/components/DemoTimeline.test.tsx` › "a finished demo's toggle
  reads Play and sends nothing"; `src/renderer/src/modules/replays/control-availability.test.ts` › "a
  finished demo's toggle is inert"
- AC4 → engine Q2PRO: the AC3 steps of `scripts/flows/replays-timeline.mjs` (stub speaks Q2PRO's
  `$cl_paused`); r1q2: e2e `scripts/flows/replays-play-r1q2.mjs` › "every steering control is visible
  but disabled, with the reason as text" (existing; see Decisions); integrated: e2e
  `scripts/flows/replays-integrated-timeline.mjs` (its pause step, extended in D2); cinema: e2e
  `scripts/flows/replays-cinema.mjs` › "a paused demo keeps the controls up" and unit
  `src/renderer/src/modules/replays/cinema/CinemaOverlay.test.tsx` › "the cinema toggle reads Play when
  paused or finished and Pause while playing"
- Manual residue: a real Q2PRO/r1q2 binary in place of the stub — the stub mirrors Q2PRO's
  `$cl_paused`, the real engines are not in the UI fixture.

## Done
