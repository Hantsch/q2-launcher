---
id: 296
title: Integrated playback runs behind the player API
status: done # draft -> ready -> in-progress -> done
created: 2026-10-30
---

## Requirement

The demo UI reaches the WebAssembly engine only through the `DemoPlayer` interface. Timeline,
store and export send typed commands and receive typed events in integrated mode, and never know
about `q2l_*` calls or console syntax.

Context:

- [concept §9.1](../../concepts/integrated-demo-player.md) (types),
  [concept §9.3](../../concepts/integrated-demo-player.md) (exports, `q2l_state_t`, "state struct
  instead of callbacks"), [concept §7](../../concepts/integrated-demo-player.md) (architecture).
- Contract from [[292]]: `src/shared/replays/player-api.ts` (`PlayerCommand`, `PlayerEvent`,
  `PlayerCapabilities`, `DemoPlayer`).
- Exports and state layout from [[294]]. Engine host and canvas from [[290]]/[[291]] under
  `src/renderer/src/modules/replays/`.
- The duration comes from the launcher's index (`knownDurationMs`, `PlaybackSample` in
  `src/shared/replays/timeline.ts`), not from the engine, which knows it only at the end.
- Free console lines are checked like today with `checkLine`, which lives in main
  (`src/main/modules/replays/playback-channel/protocol.ts`). It is pure; [[292]] moves it to
  `src/shared/` so the renderer can use it.
- Constraints:
  - Files: `src/renderer/src/modules/replays/integrated/integrated-player.ts` and the fake engine
    module `integrated/fake-engine.ts`, used by unit tests and ui:flows.
  - A small reader (`readState(heap, ptr)`) uses the fixed offsets from [[294]]. A unit test
    checks them against `q2l_state_layout.json`, so a C ↔ TS layout break is red.
  - The adapter keeps the previous snapshot and emits `map`, `pov` and `hud` only on change.
    `position` is throttled; the time source is injectable (no `Date.now()` in tests,
    `/test-gates`).
  - `step` (`frames: ±1`) is accepted only while paused, otherwise
    `fail('replays.player.error.stepWhilePlaying')`.
  - No imports from other modules, the shell untouched (`src/architecture.test.ts`).
- Not in scope: rebuilding store and timeline ([[297]]), capture and export ([[300]]), HUD UI
  ([[310]]). No change to the C bridge beyond bug fixes in [[294]]'s area.
- Depends on: [[292]], [[294]].

## Acceptance Criteria

- [x] **AC1** — With the fake engine module,
      `send({ kind: 'seek', target: { kind: 'absolute', ms: 65000 } })` calls exactly
      `q2l_seek(1, 65000)` and returns `ok`.
- [x] **AC2** — When the fake engine's `paused` changes from 0 to 1 between frames, the adapter
      emits exactly one `{ kind: 'paused', paused: true }`.
- [x] **AC3** — In a following frame with an unchanged state, the adapter emits no event.
- [x] **AC4** — With a new `position_ms` on each of 60 frames within one second, the adapter emits
      at most 11 `position` events (about 10 Hz).
- [x] **AC5** — In that run, `latestPosition()` returns the value of the last frame.
- [x] **AC6** — When `error_seq` increases with an error text, the adapter emits
      `{ kind: 'error', key: 'replays.integrated.error.engine', params: { detail } }`, never prose as
      the key.
- [x] **AC7** — A `console` command containing a control character returns
      `fail('replays.playback.error.invalidCommand')`, and `q2l_console` is not called.
- [x] **AC8** — The adapter's capabilities are `step`, `export`, `hud`, `seek`, `speed` and
      `volume` true, with `formats` `['dm2']` (MVD2 only with [[319]]).
- [x] **AC9** — After `dispose()` the rAF loop has stopped and the last event is
      `{ kind: 'ended' }`; nothing follows it.
- [x] **AC10** — A layout test compares the TS offsets with `q2l_state_layout.json` and fails on a
      mismatch.
- [x] **AC11** — `npx vitest run src/renderer/src/modules/replays/integrated` and
      `npx vitest run src/architecture.test.ts` pass.
- [x] **AC12** — The new i18n keys are in `src/renderer/src/modules/replays/locale/en.json`.

## Open Questions

## Decisions (Sprint)

- **The adapter owns the frame loop.** Its rAF tick calls `_q2l_frame(realMs)`, then `readState`,
  then diffs — concept §9.3 reads the struct "after each `q2l_frame`", and AC9 speaks of the
  adapter's own loop. While a player lives, nothing else ticks the engine: on `load` it calls the
  host's `pauseLoop()`; retiring `pollEnd` and wiring the player into the UI is [[297]].
- **Time and frames are injected.** `createIntegratedPlayer(deps)` takes `now()`,
  `requestFrame`/`cancelFrame` and `loadEngine()` (default `engineLoader.load`), so the tests drive
  frames and the clock by hand (`/test-gates`: no `Date.now()`, no real rAF).
- **`load` reuses `playIntegrated`.** It goes through `integrated-session.ts`, so prepare, MEMFS and
  token release are not duplicated. Hook mapping: `onLoading` → `loading {progress: null}`,
  `onPlaying` → `loaded`, `onRefused` → `error {key, params}`. `onFinished` is ignored, because
  `finished` comes from `demo_state` 3 so it is not reported twice.
- **The duration comes from an injected lookup.** `durationOf(demoId): number | null` feeds
  `loaded`/`position.durationMs`, because the engine knows the duration only at the end (concept
  §9.3). [[297]] supplies it from the index.
- **`startAtMs`** becomes `_q2l_seek(1, startAtMs)` after `loaded`, the same path as an absolute
  seek.
- **`step` is `_q2l_seek(0, ±100)` while paused** (concept §9.1 [A]). If [[294]]'s AC13 records
  that this does not hold, the D calls [[294]]'s `q2l_step_frame(±1)` instead. Only that one line
  changes.
- **`setVolume`** sends `_q2l_set_volume(muted ? 0 : percent / 100)`. **`setHud`** sends one
  `q2l_set_cvar` per given option, through a JS map from option to cvar (`draw2d`→`scr_draw2d`,
  `chatHud`→`scr_chathud`, `crosshair`, `demoBar`→`scr_demobar`, `showPause`→`scr_showpause`). This
  matches the engine allowlist of [[294]] AC12.
- **`setPov`** returns `fail('replays.player.error.povNeedsMvd2')`, because dm2 has one POV and
  MVD2 waits for [[319]].
- **Validation order.** `send` first parses with `playerCommandSchema` ([[292]]). Any refusal
  returns `fail('replays.playback.error.invalidCommand')`, the existing key. A `console` line also
  passes shared `checkLine` before `q2l_console`, as the requirement asks.
- **Session end.** Both `unload` and `dispose()` end the session: the demo stops (`stopIntegrated`),
  the loop is cancelled and `ended` is emitted exactly once. After that, every command returns
  `fail('replays.playback.error.noSession')` (existing key). The same answer comes for every command
  except `load` before `loaded`.
- **`ready {mode: 'integrated', capabilities}`** is the first event of a session and is emitted
  when `load` is accepted. `capabilities` is [[292]]'s `INTEGRATED_CAPABILITIES`, not a local copy.
- **Diffing.**
  - An unchanged `frame_seq` emits nothing.
  - `paused`, `seeking`, `speed`, `map` (non-empty), `pov` (`pov_client` + `pov_name`) and `hud`
    (`stats[4]`) are emitted on change.
  - A rising `error_seq` emits `error {key: 'replays.integrated.error.engine', params: {detail}}`.
  - `position` is leading-edge throttled to one per 100 ms of `now()`, and only when the value
    changed.
  - `latestPosition()` returns the value of the last frame read, throttle or not.
- **The layout file is committed.** The reader test reads `q2l_state_layout.json` from the
  repository: [[294]] keeps it under `engine/` (expected `engine/q2l_state_layout.json`), not only in
  the uncommitted `resources/engine/`. That way the test runs in `pr-unit` without Docker.
- **The fake engine writes the struct with its own offsets.** It is standalone by design and takes
  no runtime imports. A round-trip test pins it to the reader, so fake drift is red as well.
- **Exports are called directly.** Numeric exports go through `_q2l_*`; string exports
  (`q2l_console`, `q2l_set_cvar`) go through `ccall` with `'string'`, as `runConsole` does today.
  The state is read from `HEAPU8` at `_q2l_state()`. If the [[294]] build does not export `HEAPU8`,
  adding it to the link flags counts as a bug fix in [[294]]'s area.

## Plan

Pure adapter work in the renderer's `replays/integrated/`. No main, IPC, shell or UI changes.

1. **State reader** (`engine-state.ts`): `STATE_LAYOUT` holds the offsets and sizes of
   `q2l_state_t`. `readState(heap, ptr)` returns an `EngineState` (DataView, little-endian,
   NUL-terminated strings). A test pins `STATE_LAYOUT` to the committed `q2l_state_layout.json`.
2. **Fake engine** (`fake-engine.ts`, `engine-module.ts`):
   - `RawEngineModule` gains the [[294]] exports and `HEAPU8`.
   - The fake implements them: it logs every call, writes its state struct into its own heap on
     each `_q2l_frame`, and offers harness setters to change state between frames.
   - A round-trip test proves that the fake's struct reads back through `readState`.
3. **Adapter** (`integrated-player.ts`): `createIntegratedPlayer(deps)` returns a `DemoPlayer` plus
   `latestPosition()`.
   - Commands are validated, then mapped to `q2l_*`; `load` and `unload` go through
     `integrated-session.ts`.
   - The rAF loop runs frame → read → diff → emit, with the position throttle.
   - `dispose` stops the loop and emits `ended` last.
   - New i18n keys go into `locale/en.json`.
   - `docs/systems/replays-module.md` (integrated host bullet) names the adapter.

Order: D1 → D2 → D3. D2's round-trip test needs D1's reader, and D3 is tested against D2's fake.

## Deliverables

- [x] **D1 — State layout reader.** New `src/renderer/src/modules/replays/integrated/engine-state.ts`:
  - It exports `STATE_LAYOUT` (field → `{ offset, size }` for `version`, `frame_seq`, `demo_state`,
    `position_ms`, `frames_read`, `file_progress` (f32), `paused`, `seeking`, `speed` (f32),
    `pov_client`, `stats` (4 × i16), `error_seq`, `map[64]`, `pov_name[32]`, `error[256]`, plus
    the total `size`) and `STATE_VERSION`.
  - It exports `readState(heap: Uint8Array, ptr: number): EngineState`, with camelCase fields,
    `stats` as a 4-tuple and strings decoded up to the first NUL. It reads through a `DataView` on
    `heap.buffer` at `heap.byteOffset + ptr`, little-endian, without copying the heap.
  - The struct is as in concept §9.3. Take the offsets from [[294]]'s committed
    `engine/q2l_state_layout.json` (if [[294]] put it elsewhere in the repo, use that path).
  - The file is pure: no DOM, no imports from other modules.
  - Test `engine-state.test.ts`:
    - It reads the JSON with `readFileSync` (pattern: `src/renderer/src/styles/side-tokens.test.ts`)
      and compares every field's offset and size and the total size with `STATE_LAYOUT`. A missing
      or extra field fails, with test name "the TS state offsets match the engine's layout file".
    - It also decodes a hand-built buffer at a non-zero `ptr`, with test name "readState decodes
      every field from the heap at the state pointer".
- [x] **D2 — Fake engine speaks the bridge.**
  - `src/renderer/src/modules/replays/integrated/engine-module.ts`: `RawEngineModule` gains
    `HEAPU8: Uint8Array` and the [[294]] exports: `_q2l_frame(realMs)`, `_q2l_state(): number`,
    `_q2l_set_paused(p)`, `_q2l_seek(mode, value)`, `_q2l_set_speed(scale)` and
    `_q2l_set_volume(v)`. `q2l_console`, `q2l_set_cvar` and `q2l_play_demo` keep going through
    `ccall`.
  - `src/renderer/src/modules/replays/integrated/fake-engine.ts` (stays standalone, with no runtime
    imports):
    - It implements those exports.
    - Every bridge call is appended to `counters.bridgeCalls: [name, ...args][]`, with the `q2l_`
      name without the underscore, e.g. `['q2l_seek', 1, 65000]`.
    - `counters.state` is a mutable plain object with the struct fields. The harness may set it
      between frames.
    - Each `_q2l_frame` bumps `frame_seq` (only while a demo is loaded) and writes the struct into
      `HEAPU8` at a fixed pointer, with its own offset table that copies concept §9.3.
    - `_q2l_set_paused` and `_q2l_seek` update `counters.state` like the engine would: `seek` 1
      sets `position_ms`, `seek` 0 adds to it.
    - Existing counters, the rAF paint loop and `_q2l_demo_eof` stay. `ui:flows` still loads the
      fake through `scripts/lib/fixture/replays-play.mjs`, so it must keep transpiling on its own.
  - Test in `fake-engine.test.ts`: "the fake engine's state struct reads back through readState".
    It sets fields, ticks `_q2l_frame` and asserts `readState(raw.HEAPU8, raw._q2l_state())`.
- [x] **D3 — IntegratedPlayer adapter.** New `src/renderer/src/modules/replays/integrated/integrated-player.ts`.
  - `createIntegratedPlayer(deps?)` returns `DemoPlayer & { latestPosition(): number | null }`.
    - It uses `DemoPlayer`, `PlayerCommand`, `PlayerEvent`, `playerCommandSchema` and
      `INTEGRATED_CAPABILITIES` from `@shared/replays/player-api` ([[292]]), and `checkLine` from
      its new place in `src/shared/` ([[292]]).
    - It reads the state with `readState` (D1).
    - `deps`:
      - `now()` and `requestFrame`/`cancelFrame` (default `performance.now` and rAF);
      - `loadEngine()` (default `engineLoader.load`);
      - `play`/`stop` (default `playIntegrated`/`stopIntegrated` from `./integrated-session`);
      - `durationOf(demoId)` (default `() => null`).
  - **Commands:**
    - schema refusal → `fail('replays.playback.error.invalidCommand')`;
    - `seek` relative/absolute/percent → `_q2l_seek(0|1|2, ms|percent)`;
    - `play`/`pause` → `_q2l_set_paused(0|1)`;
    - `togglePause` → inverts the last read `paused`;
    - `setSpeed` → `_q2l_set_speed`;
    - `step` while not paused → `fail('replays.player.error.stepWhilePlaying')`; while paused →
      `_q2l_seek(0, frames * 100)`;
    - `setVolume` → `_q2l_set_volume(muted ? 0 : percent / 100)`;
    - `setHud` → one `q2l_set_cvar` per given option (map: `draw2d`→`scr_draw2d`,
      `chatHud`→`scr_chathud`, `crosshair`→`crosshair`, `demoBar`→`scr_demobar`,
      `showPause`→`scr_showpause`; booleans as `'0'`/`'1'`);
    - `setPov` → `fail('replays.player.error.povNeedsMvd2')`;
    - `console` → `checkLine`, then `ccall('q2l_console', …)`. A refused line never reaches the
      engine.
    - Before `loaded`, and after `ended`, every command except `load` returns
      `fail('replays.playback.error.noSession')`.
  - **`load`:**
    - It emits `ready {mode: 'integrated', capabilities}`.
    - It calls the host's `pauseLoop()` (from `loadEngine()`) and starts the adapter's rAF loop.
    - It calls `play({demoId, installationId}, hooks)` with this mapping: `onLoading` →
      `loading {progress: null}`; `onPlaying` → `loaded {map, durationMs: durationOf(demoId), pov}`
      from the current state, then `_q2l_seek(1, startAtMs)` if one was given; `onRefused` →
      `error {key, params}`; `onFinished` is ignored.
  - **Loop tick:**
    - `_q2l_frame(now() - last)`, then `readState`.
    - If `frame_seq` is unchanged, it emits nothing.
    - It emits `paused`, `seeking`, `speed`, `map` (non-empty), `pov`, `hud` (`{health, armor,
ammo, frags}` from `stats`) only on change.
    - It emits `finished` once when `demo_state` turns 3.
    - It emits `error {key: 'replays.integrated.error.engine', params: {detail: error}}` when
      `error_seq` rises, never the prose as the key.
    - It emits `position {positionMs, durationMs}` when the value changed and at least 100 ms of
      `now()` have passed since the last `position` (leading edge).
    - `latestPosition()` always returns the last read `position_ms`.
  - **`unload`/`dispose()`:** they cancel the frame request, await `stop()`, emit `ended` exactly
    once as the last event, and then stop notifying listeners. `dispose()` resolves after that.
  - **`locale/en.json`** gets these keys:
    - `replays.integrated.error.engine`: "The demo stopped with an engine error: {{detail}}";
    - `replays.player.error.stepWhilePlaying`: "Pause the demo to step frame by frame.";
    - `replays.player.error.povNeedsMvd2`: "Switching the point of view needs an MVD2 demo."
  - **`docs/systems/replays-module.md`:** the `integrated/` bullet names `integrated-player.ts` (the
    `DemoPlayer` adapter, which owns the frame loop and diffs the state struct) and
    `engine-state.ts`.
  - Tests in `integrated-player.test.ts` (fake engine from D2, manual frame queue and clock, mocked
    `play`/`stop`) are listed under Acceptance Tests below.

## Model Hints

- D3 → deliverable-hard: the frame loop, throttle and `ended`-last lifecycle interleave with
  `integrated-session.ts`'s async play/stop, which has its own rAF `pollEnd` and stop races. A wrong
  order there loses or duplicates `finished`/`ended`, or ticks the engine twice per frame, without
  any single command test noticing.
- Review: → default

## Acceptance Tests

- AC1 → unit `src/renderer/src/modules/replays/integrated/integrated-player.test.ts` › "an absolute seek calls q2l_seek once with mode 1 and the milliseconds"
- AC2 → unit `src/renderer/src/modules/replays/integrated/integrated-player.test.ts` › "a pause between frames emits exactly one paused event"
- AC3 → unit `src/renderer/src/modules/replays/integrated/integrated-player.test.ts` › "a frame with an unchanged state emits nothing"
- AC4 → unit `src/renderer/src/modules/replays/integrated/integrated-player.test.ts` › "sixty position changes in one second emit at most eleven position events"
- AC5 → unit `src/renderer/src/modules/replays/integrated/integrated-player.test.ts` › "sixty position changes in one second emit at most eleven position events" (also asserts `latestPosition()` equals the last frame's value)
- AC6 → unit `src/renderer/src/modules/replays/integrated/integrated-player.test.ts` › "a rising error_seq emits the engine error key with the text as detail"
- AC7 → unit `src/renderer/src/modules/replays/integrated/integrated-player.test.ts` › "a console line with a control character is refused and never reaches the engine"
- AC8 → unit `src/renderer/src/modules/replays/integrated/integrated-player.test.ts` › "the integrated player can step, export, show the HUD, seek, change speed and volume, and plays dm2"
- AC9 → unit `src/renderer/src/modules/replays/integrated/integrated-player.test.ts` › "dispose stops the frame loop and ended is the last event"
- AC10 → unit `src/renderer/src/modules/replays/integrated/engine-state.test.ts` › "the TS state offsets match the engine's layout file"
- AC11 → run: `npx vitest run src/renderer/src/modules/replays/integrated` and `npx vitest run src/architecture.test.ts` (existing architecture test, unchanged)
- AC12 → unit `src/renderer/src/modules/replays/integrated/integrated-player.test.ts` › "every key the player emits or refuses with exists in the replays locale"

No e2e line: the story has no user action. The adapter is not wired into the UI until [[297]],
whose flow `replays-integrated-timeline` walks it through the real surface.

## Done

Integrated playback now runs behind `DemoPlayer`: `integrated-player.ts` owns the rAF loop, maps validated
commands to `q2l_*`, diffs the state struct (`engine-state.ts`) into typed events and ends with `ended` last.
The fake engine speaks the bridge (call log, mutable state struct). Not wired into the UI (that is [[297]]).

Change type: chore

Commit message: `296: integrated DemoPlayer adapter — state reader, bridge-speaking fake engine, frame loop and diffing, 3 i18n keys`

Verification: narrow gate. `npm run typecheck`, `npm run lint`, `npx vitest run --changed HEAD` (172 files, 1617 tests), `npx vitest run src/renderer/src/modules/replays/integrated` and `src/architecture.test.ts` green. Every AC1-AC12 test ran and passed. No e2e (no user action; [[297]]'s flow walks it). Docker-dependent checks (engine build, C bridge compile): not run. Review: stage 1 PASS, one fix cycle (a vacuous test rewritten, two tests added).

Decisions:

- `_q2l_frame` gets `Math.floor(now())` (absolute real time, like the host loop), not a delta, per `engine-module.ts`; the fake ignores the argument, so it is unasserted.
- `bridgeCalls` skips `q2l_frame` and `q2l_state` (per-tick noise); seek mode 2 scales a fixed 60000 ms in the fake.
- After `ended`, `load` is refused (as in the native player); `unload` is allowed while loading; a failed `loadEngine` emits the existing `replays.integrated.error.engineStartFailed`.
- `engine-state.test.ts` reads the layout JSON with `node:fs`: added to `tsconfig.web.json` exclude, `tsconfig.node.json` include (with `engine-state.ts`) and the allowlist in `architecture.test.ts`; `en.bundle.json` snapshot regenerated for the 3 keys.
- Unfixed review findings, deliberate: no `resumeLoop()` after `ended` and `EngineCanvas`'s `resumeLoop()` on attach would double-tick once wired (both [[297]]); a second `load` on a live session and `dispose()` on a never-loaded player (no `ended`) are unguarded/untested; a throwing `_q2l_frame` freezes the loop silently.
- `npm run check:docs` fails only on pre-existing links to `docs/concepts/integrated-demo-player.md` in older done stories.

tiers: D 3 / hard 1 · review default · cycles 1 · agents 7
