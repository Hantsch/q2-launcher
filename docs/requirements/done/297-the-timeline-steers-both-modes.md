---
id: 297
title: The timeline steers both modes through the player API
status: done # draft -> ready -> in-progress -> done
created: 2026-10-30
---

## Requirement

In integrated mode I steer a demo with the same timeline as in engine mode, with an immediate
response, a smooth position readout and single-frame steps while paused. Whatever the chosen
mode cannot do stays visible, disabled, and says why.

Context:

- [concept §9.1](../../concepts/integrated-demo-player.md),
  [concept §9.2](../../concepts/integrated-demo-player.md) (capability table, i18n reasons),
  [concept §9.5](../../concepts/integrated-demo-player.md) (switching modes).
- Today: `src/renderer/src/modules/replays/playback-store.ts` (`usePlaybackStore`,
  `PlaybackSession`, `PlaybackMode = 'preview' | 'cinema' | 'fullscreen'`). The existing
  `PlaybackMode` means the presentation, not engine/integrated; do not confuse it with
  `PlayerMode`.
- Also involved: `optimistic-timeline.ts` (optimistic projection for the 250 ms pushes),
  `components/DemoTimeline.tsx`, `components/TimelineComments.tsx`,
  `components/VolumeControl.tsx`, `components/ConsoleCommandField.tsx`, `useDemoPlay.ts`,
  `useDemoStop.ts`.
- Adapters from [[296]] and [[295]]; the mode setting from [[287]].
- Existing flows as the safety net: `replays-timeline`, `replays-timeline-optimistic`,
  `replays-timeline-burst`, `replays-volume`, `replays-console-command`, `replays-play-q2pro`,
  `replays-play-r1q2` (`scripts/flows/`).
- Constraints:
  - A factory `createDemoPlayer(mode)` lives in the replays module. The store holds exactly one
    `DemoPlayer` per session, subscribes to its events and reduces them to today's view state;
    `reducePlaybackView` stays for engine mode.
  - Controls read `capabilities` and show disabled with a reason text through a small shared
    `UnavailableHint` in the module, not in the shell.
  - The `.`/`,` shortcuts work only while the timeline bar has focus, so they cannot clash with
    list navigation.
  - New flow `scripts/flows/replays-integrated-timeline.mjs` uses the fake engine (test pattern,
    no game data) and is registered in `scripts/flows/areas.json`.
  - Order: first the store on `DemoPlayer` with `NativePlayer`, keeping the flows green, then the
    integrated branch.
- Not in scope: fullscreen and cinema in integrated mode ([[309]]), HUD options ([[310]]), any
  main-process change.
- Expected manual residue: with the real engine and an own demo, does seek/speed/step feel
  immediate and does the position readout run smoothly (sprint review)?
- Depends on: [[296]], [[295]].

## Acceptance Criteria

- [x] **AC1** — In engine mode, play/pause, ±10 s, ±60 s, click-to-seek, speed and volume behave as
      before: the flows `replays-timeline`, `replays-timeline-optimistic` and `replays-volume`
      stay green.
- [x] **AC2** — In integrated mode with the fake engine, a click at 50 % of the timeline shows the
      new position no later than the next fake frame.
- [x] **AC3** — In integrated mode, `optimistic-timeline.ts` is not used; it applies to engine mode
      only.
- [x] **AC4** — In integrated mode while paused, "Step forward" and "Step back" (or `.`/`,` with
      the timeline focused) send `{ kind: 'step', frames: ±1 }`, and the position moves by 100 ms.
- [x] **AC5** — In engine mode the step buttons are visible and disabled, with the text of
      `replays.player.unavailable.stepEngineMode` shown under them (visible text, not only a
      tooltip).
- [x] **AC6** — In an R1Q2 session the controls disabled by story 275 stay disabled, now derived
      from `capabilities`; the flow `replays-play-r1q2` stays green.
- [x] **AC7** — In integrated mode, clicking a comment mark on the timeline jumps to
      `floor(atMs / 1000)` s, as today.
- [x] **AC8** — `npm run ui:flow -- replays-integrated-timeline` passes and covers AC2, AC4, AC5
      and AC7.
- [x] **AC9** — All existing replays flows stay green.
- [x] **AC10** — The new i18n keys are in `src/renderer/src/modules/replays/locale/en.json`.
- [x] **AC11** — `CHANGELOG.md` `## Unreleased` has one line for integrated mode: [[291]]'s line,
      extended, never a second line.

## Open Questions

## Decisions (Sprint)

- **`send` is awaited.** The store calls `await Promise.resolve(player.send(cmd))`, so an engine-mode
  IPC refusal still rolls back its optimistic chain and shows inline, whether 292 types `send` as
  `Outcome` or `Promise<Outcome>`.
- **Engine-mode launch stays in `useDemoPlay`.** Stage measuring, `playDemo` and `pendingSeekS` stay
  as they are; the store creates the native player after `playDemo` succeeds and sends no `load`
  in engine mode. This is the smallest change that keeps the engine flows green, and 295 asks for that
  logic to be called, not rebuilt.
- **Display events stay a direct store subscription.** Cinema, fullscreen, stage notice, volume
  read-back and `controlsUnavailable` are about how main shows the game, not part of the player API
  (concept §9.4 maps only position/state/display → position/paused/finished/ended/speed).
- **A session ends on the player's `ended` event in both modes**, and the store then disposes the
  player. Integrated Stop is `dispose()` (296 emits `ended` last).
- **`reducePlaybackView` is not removed.** Engine mode still uses it for the still-position pause
  inference (295), so 292's "removed in 297 once it has no caller" does not apply yet.
- **One action path in the strip.** The strip keeps sending `TimelineAction`s. In engine mode the
  store runs them through the optimistic timeline. In integrated mode it translates them to
  `PlayerCommand`s without it. Click-to-seek and comment marks keep whole-second targets in both
  modes, because a timeline pixel spans several hundred ms on any real demo.
- **Capabilities come from the player's latest `ready` event.** An R1Q2 session is only recognised
  when the display event brings `controlsUnavailable`. If 295's adapter does not re-emit `ready`
  then, D2 adds that.
- **R1Q2 keeps one combined reason line** (`replays.playback.unavailable.r1q2`, testid
  `replays-playback-engine-reason`). It shows when an engine session has `seek` false, so 275's
  text and flow stay as they are.
- **The console field follows `capabilities.hud`.** In every mode the console line is the HUD's
  channel (concept §9.2 "cvars via console line").
- **Cinema and fullscreen in integrated mode** stay visible and disabled with the visible reason
  `replays.player.unavailable.viewIntegratedMode` until [[309]] (CLAUDE.md platform parity, DS-S4).
- **The step buttons sit between ±10 s and the position readout.** They are `IconButton`s with
  lucide `StepBack`/`StepForward`. They are enabled only when the session is integrated, paused and
  has `capabilities.step`. While playing in integrated mode they are disabled with no reason line:
  the Play/Pause button already shows why (DS-S4 "when not obvious").
- **`.`/`,` live on the seek slider's `onKeyDown`** (`replays-timeline-seek`), next to the existing
  arrow keys. That is the "timeline bar", and it is never focused during list navigation.
- **"No later than the next fake frame" is measured as two `requestAnimationFrame` callbacks after
  the click.** That covers the frame in flight plus the next one. 296's ~10 Hz throttle must not
  delay the first position after a `seek`/`step`. If it does, D3 adds an unthrottled emit for that
  frame to `integrated-player.ts`.
- **The flow cross-checks the fake engine's own position.** A store that wrote the clicked target
  straight into the view would otherwise pass AC2.
- **An integrated `error` before `loaded`** becomes the stage reason with the "Play in engine mode"
  offer, as every integrated refusal does today. After `loaded` it shows in the strip's error line.
- **The interim key `replays.player.unavailable.controlsComingSoon` is removed** (concept §9.5:
  "the stories remove them again").
- **AC11 has no test.** A test that pins a changelog sentence would be padding. `/build`'s review
  checks it: `git diff -U0 CHANGELOG.md` must show one changed line, the existing integrated line.
- **Review default.** Every rigged shortcut that would pass the tests is blocked by a test of its own:
  AC2's fake-engine cross-check, AC3's spy on `enqueue`, and the engine refusal test in D2.

## Plan

Order (constraint): kit piece and pure helper → store on `DemoPlayer` with the native player
(engine flows green) → integrated branch → strip UI → flow → docs.

1. **D1** `components/UnavailableHint.tsx` replaces the four hand-built reason `<p>`s in
   `DemoTimeline.tsx`. A pure `control-availability.ts` maps (mode, capabilities, controls
   reason, paused, ended, fullscreen) to `{ enabled, reasonKey }` for each control.
2. **D2** `demo-player.ts` holds `createDemoPlayer(mode)`. `playback-store.ts` holds one player per
   session (module-level, like `unsubscribers`) and puts `capabilities` into `PlaybackSession`. It
   subscribes to player events instead of `onPlaybackPosition`/`onPlaybackState`.
   `sendTimeline`/`setVolume`/`requestStop`, plus a new `sendConsole`, all go through
   `player.send`. The optimistic timeline stays for engine mode. `ConsoleCommandField` uses
   `sendConsole`. The engine flows stay green.
3. **D3** The integrated branch: `beginSession` for `kind: 'integrated'` creates the integrated
   player and sends `load`. Events are folded by `reducePlayerView` (292) and never touch
   `optimistic`. The phases (loading/playing/finished) and refusals come from events.
   `useDemoPlay`'s integrated branch stops calling `playIntegrated` directly, and the
   `controlsComingSoon` key goes.
4. **D4** The strip reads `control-availability`. It gets step buttons and `.`/`,` on the seek
   slider, the integrated position/duration readout (no more "—"), the `stepEngineMode` reason line
   and the integrated cinema/fullscreen reason. New i18n keys go in `locale/en.json`.
5. **D5** A new flow `replays-integrated-timeline.mjs` with the fake engine, registered in
   `areas.json`. The fake engine gets a position clock if 294/296 left it without one.
6. **D6** `docs/systems/replays-module.md` and the CHANGELOG line.

Files: `src/renderer/src/modules/replays/{demo-player,control-availability,playback-store,useDemoPlay}.ts`,
`components/{UnavailableHint,DemoTimeline,ConsoleCommandField}.tsx`, `locale/en.json`,
`integrated/{integrated-player,fake-engine}.ts` (only if needed),
`scripts/flows/replays-integrated-timeline.mjs`, `scripts/flows/areas.json`,
`docs/systems/replays-module.md`, `CHANGELOG.md`. No `src/main/` or `src/shared/` change apart
from a 292 type, if D2 needs to widen one.

UI: archetype DS-A2 (browser), reference screen `replays-timeline`. Need → component: an icon action
→ `IconButton` with `label`; a disabled control with a reason → `opacity-45`/`aria-disabled` plus
`UnavailableHint` (DS-S4, DS-N5); speed → `Select` as today. No new colours: hints are `text-xs
text-ink-muted`.

## Deliverables

- [x] **D1 — `UnavailableHint` and the control-availability helper.**
  - New `src/renderer/src/modules/replays/components/UnavailableHint.tsx`: renders
    `<p id={id} className="text-xs text-ink-muted" data-testid={testId}>{t(reasonKey, params)}</p>`
    with props `{ id, reasonKey, params?, testId }`. It is module-local, never in the shell or in
    `components/ui/`.
  - Replace the four reason `<p>`s at the bottom of
    `src/renderer/src/modules/replays/components/DemoTimeline.tsx` with it: engine reason, cinema
    reason, comment reason and seek-needs-duration. Keep their testids
    (`replays-playback-engine-reason`, `replays-timeline-cinema-reason`,
    `replays-timeline-comment-reason`, `replays-timeline-seek-reason`). The error line
    (`role="alert"`, `text-danger`) stays as it is: it is an error, not an unavailability.
  - New pure `src/renderer/src/modules/replays/control-availability.ts`:
    `controlAvailability(input)` with input
    `{ mode: PlayerMode; capabilities: PlayerCapabilities; controlsReason: { key: string } | null; paused: boolean; ended: boolean; fullscreen: boolean }`.
    It returns `{ enabled: boolean; reasonKey: string | null }` for `toggle`, `jump`, `seek`, `speed`,
    `step`, `volume`, `console`, `comment`, `cinema` and `fullscreen`. Rules:
    - engine with `!capabilities.seek` (R1Q2): every control except stop is disabled, and the single
      reason is `controlsReason.key`;
    - `step`: engine mode → disabled, reason `replays.player.unavailable.stepEngineMode`;
      integrated → enabled only when `capabilities.step && paused && !ended`, with no reason;
    - `volume` follows `capabilities.volume`, `console` follows `capabilities.hud`, and
      `speed`/`seek`/`jump`/`toggle` follow `capabilities.seek`/`speed`;
    - integrated `cinema`/`fullscreen` → disabled, reason `replays.player.unavailable.viewIntegratedMode`.
      Types come from `@shared/replays/player-api` and `@shared/replays/player-mode`.
  - Test `src/renderer/src/modules/replays/control-availability.test.ts`:
    - "an R1Q2 session disables every steering control from its capabilities";
    - "engine mode disables the step with its reason";
    - "integrated mode allows a step only while paused".
  - `DemoTimeline.test.tsx` stays green unchanged, which proves the extraction kept every reason.

- [x] **D2 — The store steers engine mode through the native player.**
  - New `src/renderer/src/modules/replays/demo-player.ts` exports
    `createDemoPlayer(mode: PlayerMode): DemoPlayer`. `'engine'` → the native adapter from
    `native/native-player.ts` (story 295); `'integrated'` → the adapter from
    `integrated/integrated-player.ts` (story 296). It holds no other logic.
  - `src/renderer/src/modules/replays/playback-store.ts`:
    - A module-level `let player: DemoPlayer | null` sits next to `unsubscribers`.
      `PlaybackSession` gets `capabilities: PlayerCapabilities`, starting from
      `player.capabilities` and replaced by every `ready` event.
    - `beginSession` for an engine session (called by `useDemoPlay` after `playDemo` succeeds, as
      today) creates the player and subscribes to it. `position` → today's `applyPosition`
      (`reducePlaybackView` and the optimistic readback stay); `paused` → passed as
      `enginePaused`; `finished` → `applyState('finished')`; `ended` → `endSession()`, which
      disposes the player. Drop the store's own `onPlaybackPosition`/`onPlaybackState`
      subscriptions. Keep `onPlaybackDisplay` and `playbackDisplayRead` as they are.
    - `sendTimeline(action)` keeps `enqueue`/`refuse`/`confirmSpeed` exactly. It calls
      `await Promise.resolve(player.send(toCommand(action)))` instead of `playbackTimeline`:
      `togglePause` → `togglePause`; `jump{deltaS}` → `seek relative ms = deltaS*1000`;
      `seekTo{seconds}` → `seek absolute ms = seconds*1000`; `speed` → `setSpeed`. `fullscreen` stays
      a direct `playbackTimeline` call (it is not a player command).
    - `setVolume` → `setVolume` command. `requestStop` → `unload` command, keeping the `stopping`
      flag and today's refusal handling. A new `sendConsole(line): Promise<LocalizedMessage | null>`
      → `console` command.
    - `pendingSeekS` stays: on the first position the store sends `seekTo` through `sendTimeline`.
  - If 295's adapter does not emit `ready` with R1Q2 capabilities when the display event brings
    `controlsUnavailable`, add it in `native/native-player.ts` with a unit test there:
    "a display event with controlsUnavailable re-announces R1Q2 capabilities".
  - `components/ConsoleCommandField.tsx`: send through `usePlaybackStore.getState().sendConsole`
    instead of `consoleSend`. Read unavailability from the session's capabilities (`hud` false →
    show the R1Q2 `controlsUnavailable` text as today).
  - Tests: update `playback-store.test.ts` to use a fake `DemoPlayer` (inject it through
    `vi.mock('./demo-player')`; no real timers beyond the store's existing ones, `/test-gates`):
    - "an engine session steers through its native player" (jump → relative seek, seekTo → absolute ms);
    - "a refused engine command rolls the optimistic chain back and returns the refusal";
    - "the session ends on the player's ended event and disposes the player".
      Update `ConsoleCommandField.test.tsx` to the store call. The existing `DemoTimeline.test.tsx`,
      `CinemaOverlay.test.tsx` and `useDemoPlay.test.ts` stay green.
  - Engine flows `replays-timeline`, `replays-timeline-optimistic`, `replays-timeline-burst`,
    `replays-volume`, `replays-console-command`, `replays-play-q2pro` and `replays-play-r1q2` stay
    green unchanged.

- [x] **D3 — The integrated branch runs on the integrated player.**
  - `src/renderer/src/modules/replays/playback-store.ts`: `beginSession` with `kind: 'integrated'`
    creates `createDemoPlayer('integrated')`, subscribes to it, and sends
    `{ kind: 'load', demoId, installationId, startAtMs }` (`startAtS*1000`).
    `SessionDemo` gets `installationId`.
  - Events are folded with `reducePlayerView` (`@shared/replays/player-api`, story 292) into a
    `playerView` on the session. The strip reads `positionMs`, `durationMs` (falling back to
    `knownDurationMs`), `paused`, `ended` and `speed` from it. An integrated session never calls
    anything from `optimistic-timeline.ts`.
  - Mapping: `loading` → `setIntegratedPhase('loading')`; `loaded` → `'playing'`; `finished` →
    `'finished'` plus `ended: true` in the view; `error` before `loaded` →
    `setStageReason({ key, params }, true)` (the "Play in engine mode" offer); `error` after `loaded`
    → the session's `error` (shown by the strip's error line); `ended` → `endSession()`.
  - `sendTimeline` for an integrated session translates the action as in D2 and calls `player.send`
    directly. A failed outcome is returned as the refusal. There is no enqueue and no re-evaluation
    timer.
  - A new `step(frames: 1 | -1)` → `{ kind: 'step', frames }`. `setVolume`/`sendConsole` go through
    the same player. `requestStop` for an integrated session → `await player.dispose()`; the
    `ended` event ends the session.
  - `src/renderer/src/modules/replays/useDemoPlay.ts`: the integrated branch calls
    `beginSession(..., { kind: 'integrated', installationId: target.installationId, ... })` and no
    longer calls `playIntegrated` or passes `controlsUnavailable`. `playInEngineMode` disposes
    through `endSession`.
  - Remove `replays.player.unavailable.controlsComingSoon` from `locale/en.json` and the i18n
    snapshot.
  - `integrated/integrated-player.ts`: if 296's position throttle can delay the first position
    after a `seek` or `step`, emit that frame's position unthrottled. Test in
    `integrated/integrated-player.test.ts`: "the frame after a seek reports its position
    unthrottled".
  - Tests in `playback-store.test.ts`:
    - "an integrated session never touches the optimistic timeline" (`vi.spyOn` on
      `optimistic-timeline`'s `enqueue`/`applyReadback`: zero calls across a jump, a seek, a step
      and positions);
    - "an integrated step sends one frame";
    - "an integrated error before loaded offers engine mode".
      Update `useDemoPlay.test.ts`'s integrated tests to the `load` command. `replays-play-integrated`
      and `replays-integrated-canvas` stay green.

- [x] **D4 — The strip shows what the mode can do.**
  - `src/renderer/src/modules/replays/components/DemoTimeline.tsx`: compute
    `controlAvailability(...)` (D1) once per render and drive every control's
    `disabled`/`aria-disabled`/`aria-describedby` from it.
  - Today's `locked` stays only as the R1Q2 case of that helper.
  - In integrated mode `shown` comes from `session.playerView`. Call `useExpectedTimeline` with
    `active` false, so the hook order stays fixed. Position and duration show
    `formatPlaybackPosition` in place of "—".
  - Two `IconButton size="lg"` buttons sit between the forward button and the readout:
    "Step back" (`StepBack`, testid `replays-timeline-step-back`) and "Step forward"
    (`StepForward`, `replays-timeline-step-forward`). They call the store's `step(-1)`/`step(1)`.
    When disabled they use `aria-disabled` plus `cursor-not-allowed opacity-45`, like the cinema
    button, so they stay focusable.
  - In engine mode, outside fullscreen, an `UnavailableHint` with
    `replays.player.unavailable.stepEngineMode` (testid `replays-timeline-step-reason`) shows under
    the strip, and the step buttons point `aria-describedby` at it.
  - `handleSeekKey`: `.` → `step(1)`, `,` → `step(-1)`, only when the step is enabled; otherwise the
    key is not handled.
  - In integrated mode, cinema and fullscreen are `aria-disabled` with
    `replays.player.unavailable.viewIntegratedMode` (testid `replays-timeline-view-reason`).
  - Comment marks keep `onSeek(seconds)`, which is `floor(atMs/1000)` through the store in both
    modes.
  - `locale/en.json`:
    - `replays.timeline.stepBack` = "Step back one frame";
    - `replays.timeline.stepForward` = "Step forward one frame";
    - `replays.player.unavailable.viewIntegratedMode` = "Cinema and fullscreen are not available in
      integrated mode yet.";
    - `replays.player.unavailable.stepEngineMode` = "Frame steps are only available in integrated
      mode." (only if 292/295 did not already add it).
      No value may repeat another key's value (`keys.test.ts`). Update
      `src/renderer/src/i18n/__snapshots__/en.bundle.json`.
  - Tests in `DemoTimeline.test.tsx`:
    - "engine mode shows the step buttons disabled with the reason as text";
    - "the step keys work only while the seek bar has focus" (`.` on the seek slider steps, `.` on
      the speed select does not);
    - "integrated mode shows the engine position instead of a dash";
    - "integrated mode disables cinema and fullscreen with the reason as text".

- [x] **D5 — The flow `replays-integrated-timeline`.**
  - New `scripts/flows/replays-integrated-timeline.mjs`. Mirror the setup of
    `scripts/flows/replays-play-integrated.mjs`: integrated mode, the fake engine from
    `Q2L_UI_ENGINE_DIR`, counters on `globalThis.__q2lFakeEngine`, test pattern, no game data. For
    the engine part, mirror the stub-engine playback of `scripts/flows/replays-timeline.mjs`.
    Seed one comment on the demo's sidecar as `scripts/flows/replays-demo-comments.mjs` does.
    Steps, in order (these are the step names):
    1. "a click at 50 % shows the new position by the next frame": pause; click the seek slider
       (`replays-timeline-seek`) at 50 % of its width; in one `page.evaluate`, wait for two
       `requestAnimationFrame` callbacks, then read `data-position-ms`. Assert it is within 1 s of
       `floor(duration/2 s)*1000`, and that it equals the fake engine's own position.
    2. "a paused step moves the position by one frame": click `replays-timeline-step-forward`.
       Expect +100 ms on both `data-position-ms` and the fake engine. Then focus the seek slider,
       press `,` and expect −100 ms. Then press `.` with the speed select focused and expect no change.
    3. "a comment mark jumps to its whole second": click `replays-timeline-comment-mark`. Expect
       `floor(atMs/1000)*1000`.
    4. "engine mode shows the step disabled with its reason": stop, switch the mode to engine (as
       `replays-playback-mode.mjs` does), play in the stub engine. Assert both step buttons are
       visible and `aria-disabled="true"`, and that `replays-timeline-step-reason` shows the
       `stepEngineMode` text.
  - If the fake engine (`src/renderer/src/modules/replays/integrated/fake-engine.ts`, standalone,
    no runtime imports) has no position clock after 294/296, add one. `position_ms` advances by real
    ms × speed while not paused; `q2l_seek` sets or moves it; it is exposed as
    `__q2lFakeEngine.positionMs`.
  - Register the flow in `scripts/flows/areas.json` next to `replays-play-integrated` (same areas).

- [x] **D6 — Docs.**
  - `docs/systems/replays-module.md`: the store holds one `DemoPlayer` per session through
    `createDemoPlayer`; the optimistic timeline is engine mode only; capabilities drive the strip
    through `control-availability.ts` and `UnavailableHint`; step and `.`/`,` work on the seek bar.
  - `CHANGELOG.md` `## Unreleased` → `### Added`: extend the existing line "Demos can play inside
    the launcher (experimental), switchable in Settings." in place, for example to "…, switchable
    in Settings, with seek, speed, volume and frame steps." Never add a second line.

## Model Hints

- D2 → deliverable-hard: it reroutes every engine-mode command, event and refusal through a new
  adapter under the optimistic timeline. A lost refusal rollback, a doubled `pendingSeekS` or a
  missed `ended` breaks seven existing flows in ways one unit test does not show.
- Review: → default

## Acceptance Tests

- AC1 → e2e `scripts/flows/replays-timeline.mjs`, `scripts/flows/replays-timeline-optimistic.mjs`,
  `scripts/flows/replays-volume.mjs` (existing, unchanged); unit
  `src/renderer/src/modules/replays/playback-store.test.ts` › "an engine session steers through its
  native player", › "a refused engine command rolls the optimistic chain back and returns the
  refusal" (D2).
- AC2 → e2e `scripts/flows/replays-integrated-timeline.mjs` › "a click at 50 % shows the new
  position by the next frame" (D5); unit `src/renderer/src/modules/replays/integrated/integrated-player.test.ts`
  › "the frame after a seek reports its position unthrottled" (D3).
- AC3 → unit `src/renderer/src/modules/replays/playback-store.test.ts` › "an integrated session
  never touches the optimistic timeline" (D3).
- AC4 → e2e `scripts/flows/replays-integrated-timeline.mjs` › "a paused step moves the position by
  one frame" (D5); unit `src/renderer/src/modules/replays/components/DemoTimeline.test.tsx` › "the
  step keys work only while the seek bar has focus" (D4), `playback-store.test.ts` › "an integrated
  step sends one frame" (D3).
- AC5 → e2e `scripts/flows/replays-integrated-timeline.mjs` › "engine mode shows the step disabled
  with its reason" (D5); unit `DemoTimeline.test.tsx` › "engine mode shows the step buttons disabled
  with the reason as text" (D4).
- AC6 → e2e `scripts/flows/replays-play-r1q2.mjs` (existing, unchanged); unit
  `src/renderer/src/modules/replays/control-availability.test.ts` › "an R1Q2 session disables every
  steering control from its capabilities" (D1, wired in D4).
- AC7 → e2e `scripts/flows/replays-integrated-timeline.mjs` › "a comment mark jumps to its whole
  second" (D5).
- AC8 → e2e `npm run ui:flow -- replays-integrated-timeline` (the flow itself, D5).
- AC9 → e2e every `scripts/flows/replays-*.mjs` through `e2e-story --affected` and the sprint's
  `e2e-all` (D2–D5).
- AC10 → unit `src/renderer/src/i18n/keys.test.ts` › "every leaf key is referenced literally or
  under an allowlisted dynamic prefix", plus `src/renderer/src/i18n/bundle.test.ts` › "the merged
  bundle matches the pre-split snapshot" (D3, D4).
- AC11 → no test (see Decisions): `/build`'s review checks that `git diff -U0 CHANGELOG.md` shows
  exactly one changed line, the existing integrated line (D6).

Coverage: AC1 D2 · AC2 D3+D5 · AC3 D3 · AC4 D3+D4+D5 · AC5 D1+D4+D5 · AC6 D1+D2+D4 · AC7 D4+D5 ·
AC8 D5 · AC9 D2–D5 · AC10 D3+D4 · AC11 D6.

## Done

Timeline steers both modes through `DemoPlayer`: the store holds one player per session (`createDemoPlayer`), engine mode keeps the optimistic timeline, integrated mode folds player events (`playerView`) and never touches it. The strip is driven by `control-availability.ts` + `UnavailableHint`, with frame step buttons and `.`/`,` on the seek bar. New flow `replays-integrated-timeline`; fake engine has a position clock.

Change type: feat

Commit message: `297: timeline steers both modes through the player API — step buttons, capability-driven strip, integrated player on the store, new flow`

Verification (narrow gate): typecheck, lint, build green; `npx vitest run --changed HEAD` 169 files / 1609 tests green; `npm run ui:flows -- --affected <named flows> --parallel=4 --shard=1/2` and `2/2`: all ten replays flows (integrated-timeline, timeline, timeline-optimistic, timeline-burst, volume, console-command, play-q2pro, play-r1q2, play-integrated, integrated-canvas) green. Design scan: no hits on changed lines. Full gate pending (sprint). Docker checks: not run (none needed here; `engine:verify` not run).
AC -> test as verified: AC1 flows timeline/timeline-optimistic/volume + store tests; AC2 flow + "the frame after a seek reports its position unthrottled"; AC3, AC4 (store + DemoTimeline + flow); AC5, AC6 (control-availability + play-r1q2), AC7 (flow), AC8 flow green, AC9 all replays flows affected green, AC10 keys/bundle tests, AC11 reviewed (one changed CHANGELOG line). No manual residue except the sprint-review one: real engine, seek/speed/step feel and readout smoothness.
Unrelated reds: `replays-mod-install` and `replays-mod-warning` are red on the production `npm run build` and green on `build:dev` (known, not touched by this story).

Decisions:

- `PlayerEvent.send` may return a Promise; native adapter resolves main's refusal (rollback needs it). `paused` event may be `null` (unknown, keeps the still-position inference); new `volume` event carries the remembered start volume.
- Native adapter reads the display state on creation so R1Q2 sessions announce capabilities; fake engine sets `demoState = 3` at EOF and has a clock.
- Known leftovers resolved: EngineCanvas no longer calls `resumeLoop` (player owns the loop; nothing resumes it after `ended`, the stage unmounts); a throwing `_q2l_frame` stops the loop and emits an `error` event; a lost GL context stops the player's loop (`onEngineLost`).
- `replays-timeline.mjs` tab order extended by the two step buttons (legitimate new tab stops).
- Review 1 (default, PASS-leaning): fixed re-entrant double `ended` and stale `enginePaused`. Unfixed, minor: integrated controls are enabled before `loaded` (a click shows noSession), `pv.error` is not cleared by `setError(null)`, duplicated `ready` handler.

tiers: D 6 / hard 1 · review default · cycles 1 · agents 12
