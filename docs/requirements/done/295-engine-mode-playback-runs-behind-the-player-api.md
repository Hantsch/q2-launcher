---
id: 295
title: Engine-mode playback runs behind the player API
status: done # draft -> ready -> in-progress -> done
created: 2026-10-30
---

## Requirement

A user who stays in engine mode notices nothing: the demo controls behave exactly as before. The
existing cfg/exec channel (Windows) and stdin channel (Linux) stay, but the renderer reaches them
through the same `DemoPlayer` interface as integrated mode. The UI then knows only one interface.

Context:

- [concept §9.4](../../concepts/integrated-demo-player.md) (the command → channel mapping table),
  [concept §9.2](../../concepts/integrated-demo-player.md) (capabilities per mode),
  [concept §6](../../concepts/integrated-demo-player.md) (today's playback).
- Today's channels stay unchanged:
  - main: `src/main/modules/replays/playback-control.ts`, `playback-timeline.ts`,
    `playback-volume.ts`, `playback-console.ts`, `playback-stop.ts`,
    `playback-channel/{windows-channel,linux-channel,engine-less-channel,protocol}.ts`.
  - Contract: `src/shared/modules/replays.ts`, with the handlers `playbackTimeline`,
    `playbackVolume`, `playbackConsoleSend`, `playbackStop` and `demoPlay`, and the events
    `playbackPosition`, `playbackState` and `playbackDisplay`.
  - Actions: `src/shared/replays/timeline.ts` (`timelineActionSchema`, `SPEED_STEPS`,
    `JUMP_STEP_S`).
- Renderer client: `src/renderer/src/modules/replays/client.ts`. R1Q2 marks its controls as
  unavailable through `controlsUnavailable` (`engine-less-channel.ts`, story 275).
- Constraints:
  - New file `src/renderer/src/modules/replays/native/native-player.ts`. It uses the existing
    client functions and event subscriptions; no new IPC channels.
  - `load` calls the existing `demoPlay` path, including the stage rect and `startAtS`
    (`useDemoPlay.ts`, `pendingSeekS` in `playback-store.ts`); that logic is called, not rebuilt.
  - Deriving a pause from a standing position stays in `reducePlaybackView`. The adapter passes on
    the engine's own pause state when it has one.
  - `setHud` and `console` go through `playbackConsoleSend`. The HUD lines arrive with [[310]];
    until then `setHud` returns `fail('replays.player.error.notImplemented')`.
  - Tests use fake client and event bus and injected time, with no real timers (`/test-gates`).
- Not in scope: rebuilding the store, the timeline or cinema ([[297]], [[309]]); any change to the
  cfg protocol, to `scripts/lib/stub-engine.cjs` or to main handlers; export in engine mode.
- The adapter is not yet wired into the UI ([[297]] does that), but is fully tested.
- Depends on: [[292]].

## Acceptance Criteria

- [x] **AC1** — `send({ kind: 'seek', target: { kind: 'absolute', ms: 65400 } })` in a running
      engine session calls `playbackTimeline({ kind: 'seekTo', seconds: 65 })` (ms rounded to s).
- [x] **AC2** — `send({ kind: 'pause' })` sends no `togglePause` when the last
      `playback.position` reported `paused: true`. It sends exactly one when it reported
      `paused: false`.
- [x] **AC3** — A pushed `playback.position { positionMs: 12000, durationMs: 90000, paused: false }`
      becomes the event `{ kind: 'position', positionMs: 12000, durationMs: 90000 }`.
- [x] **AC4** — A change of the pushed pause state additionally emits `{ kind: 'paused', … }`.
- [x] **AC5** — `playback.state` `finished` emits `finished`.
- [x] **AC6** — `playback.state` `ended` emits `ended`, and no event follows it.
- [x] **AC7** — For a Q2PRO session the capabilities are `step: false` and `export: false`;
      `seek`, `speed`, `volume` and `hud` are true; `formats` is `['dm2', 'mvd2']`.
- [x] **AC8** — For an R1Q2 session (`controlsUnavailable` set), `seek`, `speed`, `volume` and
      `hud` are false.
- [x] **AC9** — `send({ kind: 'step', frames: 1 })` returns
      `fail('replays.player.unavailable.stepEngineMode')` and sends nothing over IPC.
- [x] **AC10** — `npx vitest run src/renderer/src/modules/replays/native` passes, with one test
      each for AC1–AC9.
- [x] **AC11** — The existing engine-mode flows `replays-timeline` and `replays-play-r1q2` stay
      green.
- [x] **AC12** — No file under `src/main/` changes (`git diff --stat -- src/main` is empty).
- [x] **AC13** — The new i18n keys (`replays.player.unavailable.stepEngineMode`, …) are in
      `src/renderer/src/modules/replays/locale/en.json`.

## Open Questions

## Decisions (Sprint)

- **`load` goes through an injected `launch` port** `(req: { demoId; installationId; startAtS? }) => Promise<Outcome<void>>`;
  [[297]] binds it to `useDemoPlay`'s `play(false, startAtS)`. Reason: stage measurement lives in
  a hook and `pendingSeekS` in the store, so a port calls that logic without moving or rebuilding it.
- **`send` is synchronous and fire-and-forget:** it checks locally, starts the IPC call and returns
  `ok`. A later `fail` emits `{ kind: 'error', key, params }`; a rejected call emits
  `replays.timeline.error` (existing key). Reason: `DemoPlayer.send` returns `Outcome<void>`, not a promise (concept §9.1).
- **Seek mapping:** `relative` ±10000/±60000 ms → `jump` (±10/±60 s). Other offsets →
  `seekTo` from the last pushed position. `absolute` → `seekTo` `Math.max(0, Math.round(ms/1000))`.
  `percent` → `seekTo` from the last pushed `durationMs`. Without the needed position or duration
  the result is `fail('replays.player.error.notSeekableYet')` (new key). Reason: `timelineActionSchema`
  accepts only those jump deltas and whole-second `seekTo`, and the cfg protocol stays unchanged.
- **Pause dedupe uses an expected state.** It starts as playing and is set to the toggled value
  when the adapter sends `togglePause`. Each pushed non-null `paused` overwrites it; a `null` leaves
  it alone, and no still-position inference happens in the adapter. Reason: two `pause` commands
  inside one 250 ms push interval must not toggle back.
- **Capabilities are a getter:** `ENGINE_MODE_CAPABILITIES` until a `playback.display` push
  carries a non-null `controlsUnavailable`, then `R1Q2_CAPABILITIES` (both from [[292]]). Each
  change emits `ready { mode: 'engine', capabilities }`, the first one included. Reason: the R1Q2
  signal reaches the renderer only through the display push.
- **Capability gate:** `seek`, `setSpeed`, `setVolume`, `setHud` and `step` with a false capability
  return `fail(unavailableReason(capabilities, feature))` ([[292]]) and send no IPC. `play`, `pause`,
  `togglePause` and `console` pass through as today, and main's engine-less channel refuses them.
  Reason: R1Q2 behaviour stays the same, and a disabled control has an i18n reason.
- **`setHud` with `hud: true` and `setPov` return `fail('replays.player.error.notImplemented')`.**
  Reason: the HUD lines arrive with [[310]] and POV switching with story 319.
- **Invalid commands:** `send` validates with [[292]]'s `playerCommandSchema` first. A rejection is
  `fail('replays.player.error.invalidCommand')` (new key) with no IPC. Reason: the schema already
  carries `checkLine`, so the adapter needs no second check.
- **`ended` is terminal.** After emitting `ended` the adapter drops its three IPC subscriptions and
  emits nothing more. Every later `send` returns `fail('replays.playback.error.noSession')`
  (existing key). Reason: AC6, and concept §9.1 says "always last".
- **`dispose` only detaches.** It unsubscribes and stops emitting; it never calls `playbackStop`
  (`unload` does). Reason: an engine-mode user notices nothing, and today leaving the view does
  not stop the game.
- **Event mapping:** a `playback.position` with a non-null `positionMs` → `position`. A
  `playback.position` whose non-null `paused` differs from the last emitted one → `paused`. A
  `playback.display` whose `speed` differs from the last emitted one → `speed`. `playback.state`
  `finished` → `finished` and `ended` → `ended`. `playing` emits nothing. Reason: concept §9.4,
  where volume is not a `PlayerEvent`.
- **Client is injected:** `createNativePlayer({ client, launch })`. `client` is a
  `NativePlayerClient` interface with exactly the 6 client.ts functions and 3 `on*` subscriptions
  used here, and `nativePlayerClient` is the default object built from `client.ts`. Reason: the
  tests need a fake client and bus without `vi.mock` on the module, and the adapter needs no timer,
  so no clock is injected.
- **i18n:** `replays.player.unavailable.stepEngineMode` comes from [[292]]'s `unavailableReason`
  key set. D1 adds only the keys still missing when it is built, and updates the
  `bundle.test.ts` merged-bundle snapshot. Reason: two stories must not write the same key.
- **AC12 is a diff check, not a test:** `git diff --stat <story base> -- src/main` must be empty,
  run in /build's verify and review. Reason: "no file changes" is a property of the diff, and no
  test can observe it.

## Plan

1. Precondition: [[292]] is done, so `src/shared/replays/player-api.ts` exports `PlayerCommand`,
   `PlayerEvent`, `DemoPlayer`, `playerCommandSchema`, `ENGINE_MODE_CAPABILITIES`,
   `R1Q2_CAPABILITIES` and `unavailableReason`. Import them and redefine nothing.
2. New `src/renderer/src/modules/replays/native/native-player.ts`:
   `createNativePlayer({ client, launch }): DemoPlayer` with `mode: 'engine'`. It subscribes to the
   three playback events on creation, and `send` follows the command table in D1, which mirrors
   concept §9.4 plus the decisions above.
3. Tests in `native/native-player.test.ts` use a fake client that records calls, a fake event bus
   that pushes payloads, and no timers. There is one behaviour test per AC1–AC9, plus the
   i18n-resolves test for AC13.
4. Add the missing keys to `locale/en.json` and refresh the `bundle.test.ts` snapshot.
5. Add one line for `native/` to `docs/systems/replays-module.md`.
6. Leave `src/main`, `useDemoPlay.ts`, `playback-store.ts`, `client.ts` and the stub engine alone.
   No UI wiring ([[297]]).
7. Regression: run the flows `replays-timeline` and `replays-play-r1q2` unchanged.

## Deliverables

- [x] **D1 — Native `DemoPlayer` adapter for engine mode, with its tests.** Files:
      `src/renderer/src/modules/replays/native/native-player.ts` (new),
      `src/renderer/src/modules/replays/native/native-player.test.ts` (new),
      `src/renderer/src/modules/replays/locale/en.json`, the snapshot of
      `src/renderer/src/i18n/bundle.test.ts`, and `docs/systems/replays-module.md`. Do not touch
      `src/main/**`, `client.ts`, `useDemoPlay.ts`, `playback-store.ts` or `scripts/lib/stub-engine.cjs`.

  **Shared contract.** Import from `@shared/replays/player-api` (story 292): `DemoPlayer`,
  `PlayerCommand`, `PlayerEvent`, `PlayerCapabilities`, `playerCommandSchema`,
  `ENGINE_MODE_CAPABILITIES`, `R1Q2_CAPABILITIES` and `unavailableReason`. Import
  `ok`/`fail`/`Outcome` from `@shared/types`, and the payload types `ReplaysPlaybackPosition`,
  `ReplaysPlaybackState` and `ReplaysPlaybackDisplay` from `@shared/modules/replays`. Import
  `TimelineAction` from `@shared/replays/timeline`.

  **Exports.**
  - `interface NativePlayerClient { playbackTimeline; playbackVolume; consoleSend; playbackStop;
onPlaybackPosition; onPlaybackState; onPlaybackDisplay }`. The signatures are exactly those in
    `src/renderer/src/modules/replays/client.ts`.
  - `nativePlayerClient: NativePlayerClient`, built from those client.ts functions.
  - `createNativePlayer(deps: { client: NativePlayerClient; launch: (req: { demoId: string;
installationId: string; startAtS?: number }) => Promise<Outcome<void>> }): DemoPlayer`.

  **`send(cmd)` is synchronous.**
  1. After `ended`, return `fail('replays.playback.error.noSession')`.
  2. If `playerCommandSchema.safeParse` fails, return
     `fail('replays.player.error.invalidCommand')`.
  3. Otherwise dispatch per the table below. Each IPC call is fire-and-forget:
     - a resolved `!ok` emits `{ kind: 'error', key: error.key, params }`;
     - a rejection emits `{ kind: 'error', key: 'replays.timeline.error' }`;
     - `send` returns `ok(undefined)`.
  4. A capability-gated command whose capability is false returns
     `fail(unavailableReason(this.capabilities, feature))` and makes no IPC call.

  | Command       | Action                                                                                                                                                                                                                                                                                                                                                                                                |
  | ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | `load`        | `launch({ demoId, installationId, startAtS: Math.round(startAtMs / 1000) })`. Omit `startAtS` when `startAtMs` is absent.                                                                                                                                                                                                                                                                             |
  | `togglePause` | `playbackTimeline({ kind: 'togglePause' })`, then flip the expected pause state.                                                                                                                                                                                                                                                                                                                      |
  | `pause`       | Send `togglePause` only when the expected state is "playing", else nothing.                                                                                                                                                                                                                                                                                                                           |
  | `play`        | Send `togglePause` only when the expected state is "paused", else nothing.                                                                                                                                                                                                                                                                                                                            |
  | `seek`        | Gate: `seek`. `relative` with ms ∈ {±10000, ±60000} → `{ kind: 'jump', deltaS: ms / 1000 }`. Other `relative` → `seekTo` `Math.max(0, Math.round((lastPositionMs + ms) / 1000))`. `absolute` → `seekTo` `Math.max(0, Math.round(ms / 1000))`. `percent` → `seekTo` `Math.round(percent / 100 * lastDurationMs / 1000)`. Missing position or duration → `fail('replays.player.error.notSeekableYet')`. |
  | `setSpeed`    | Gate: `speed`. `playbackTimeline({ kind: 'speed', value })`.                                                                                                                                                                                                                                                                                                                                          |
  | `setVolume`   | Gate: `volume`. `playbackVolume({ percent, muted })`.                                                                                                                                                                                                                                                                                                                                                 |
  | `setHud`      | Gate: `hud`. Otherwise `fail('replays.player.error.notImplemented')`; the HUD lines are story 310.                                                                                                                                                                                                                                                                                                    |
  | `setPov`      | `fail('replays.player.error.notImplemented')`.                                                                                                                                                                                                                                                                                                                                                        |
  | `step`        | Gate: `step`, which is always false in engine mode, so it returns `replays.player.unavailable.stepEngineMode`.                                                                                                                                                                                                                                                                                        |
  | `console`     | `consoleSend(line)`.                                                                                                                                                                                                                                                                                                                                                                                  |
  | `unload`      | `playbackStop()`.                                                                                                                                                                                                                                                                                                                                                                                     |

  The expected pause state starts as "playing". It is overwritten by every pushed `paused` that is
  not `null`; a `null` leaves it alone, and the adapter makes no still-position inference.

  **Events.** Subscribe to the three `on*` functions in `createNativePlayer`. `subscribe(listener)`
  returns an unsubscribe function.
  - **position:** a non-null `positionMs` emits `{ kind: 'position', positionMs, durationMs }` and
    stores `lastPositionMs`/`lastDurationMs`. A non-null `paused` that differs from the last emitted
    one also emits `{ kind: 'paused', paused }`.
  - **state:** `finished` emits `{ kind: 'finished' }`. `ended` emits `{ kind: 'ended' }`, then
    drops all three IPC subscriptions, and nothing is emitted after it. `playing` emits nothing.
  - **display:** the capabilities are `R1Q2_CAPABILITIES` when `controlsUnavailable` is non-null,
    else `ENGINE_MODE_CAPABILITIES`. On a change, the first one included, emit
    `{ kind: 'ready', mode: 'engine', capabilities }`. A `speed` that differs from the last emitted
    one emits `{ kind: 'speed', value }`.
  - `capabilities` is a getter returning the current set.
  - `dispose()` drops the IPC subscriptions and listeners and resolves. It never calls
    `playbackStop`.

  **i18n.** Add to `locale/en.json` under `replays.player` only the keys still missing:
  - `error.notImplemented`: "This is not available in the player yet."
  - `error.invalidCommand`: "The player cannot carry out this command."
  - `error.notSeekableYet`: "The demo has not reported its position yet — try again in a moment."
  - `unavailable.stepEngineMode`: "Frame stepping is only available in integrated mode." Story 292
    may already have added this one.

  Then run `npx vitest run src/renderer/src/i18n/bundle.test.ts -u` and check that the snapshot
  diff contains only those keys.

  **Systems doc.** Add one bullet to `docs/systems/replays-module.md` next to the `integrated/`
  bullet: "`native/native-player.ts` — the engine-mode `DemoPlayer` (story 295): maps player
  commands onto the existing playback handlers and the playback events onto `PlayerEvent`s; not
  yet wired into the UI".

  **Tests** in `native-player.test.ts` use a fake `NativePlayerClient`:
  - each call method is a `vi.fn` resolving `ok(undefined)`;
  - each `on*` stores its listener, so the test can push payloads and assert the unsubscribe;
  - `launch` is a `vi.fn`;
  - no fake timers and no real timers. Await one microtask flush only for the error-event case.

  The test names are listed under Acceptance Tests. Done when
  `npx vitest run src/renderer/src/modules/replays/native` is green, `npm run typecheck` and
  `npm run lint` are green, and `git diff --stat -- src/main` is empty.

## Model Hints

- D1 → default.
- Review: → default.

## Acceptance Tests

- AC1 → unit `src/renderer/src/modules/replays/native/native-player.test.ts` › "an absolute seek
  becomes a whole-second seekTo"
- AC2 → unit `src/renderer/src/modules/replays/native/native-player.test.ts` › "pause toggles only
  when the engine last reported playing"
- AC3 → unit `src/renderer/src/modules/replays/native/native-player.test.ts` › "a pushed position
  becomes a position event"
- AC4 → unit `src/renderer/src/modules/replays/native/native-player.test.ts` › "a changed engine
  pause state emits a paused event"
- AC5 → unit `src/renderer/src/modules/replays/native/native-player.test.ts` › "a finished demo
  emits finished"
- AC6 → unit `src/renderer/src/modules/replays/native/native-player.test.ts` › "ended is the last
  event and detaches from IPC"
- AC7 → unit `src/renderer/src/modules/replays/native/native-player.test.ts` › "a Q2PRO session
  offers seek, speed, volume and hud but no step or export"
- AC8 → unit `src/renderer/src/modules/replays/native/native-player.test.ts` › "an R1Q2 session
  offers no seek, speed, volume or hud"
- AC9 → unit `src/renderer/src/modules/replays/native/native-player.test.ts` › "step is refused in
  engine mode without IPC"
- AC10 → the AC1–AC9 lines above, run as `npx vitest run src/renderer/src/modules/replays/native`.
- AC11 → e2e `scripts/flows/replays-timeline.mjs` › `replays-timeline`, and e2e
  `scripts/flows/replays-play-r1q2.mjs` › `replays-play-r1q2`. Both are existing flows and run
  unchanged.
- AC12 → diff check, not a test: `git diff --stat <story base> -- src/main` is empty. It runs in
  /build's verify and review, because a diff property cannot be observed by a test.
- AC13 → unit `src/renderer/src/modules/replays/native/native-player.test.ts` › "every key the
  native player refuses with exists in the English locale". The test drives step, setHud, setPov,
  an early percent seek and an invalid command, and resolves each returned key in `locale/en.json`.

## Done

Added `createNativePlayer` (`native/native-player.ts`): the engine-mode `DemoPlayer` that maps player commands onto the existing playback handlers and the playback pushes onto `PlayerEvent`s. It is not wired into the UI yet ([[297]]); no `src/main` change.

Change type: refactor
Commit message: `295: native DemoPlayer adapter — engine-mode commands/events behind the player API, 3 i18n keys`

Verification (narrow gate): build, typecheck, lint green; `npx vitest run --changed HEAD` 164 files / 1487 tests green; `npx vitest run src/renderer/src/modules/replays/native` 19 tests green (re-run by the fix agent after review); `ui:flow -- replays-timeline` and `-- replays-play-r1q2` green; `git diff --stat HEAD -- src/main` empty. Review 1: PASS; findings (circular AC7 assertion, missing AC8 ready assert, untested seek/pause-dedupe/speed/dispatch decisions) fixed with 6 added tests, tests re-run green. Full regression gate pending (sprint). Docker checks: none needed/not run.
AC → test: AC1–AC9 and AC13 → the named tests in `native-player.test.ts`, passed; AC10 → native dir run; AC11 → both flows; AC12 → empty diff. No manual residue.

Decisions:

- `native-player.test.ts` uses `vi.mock('../client')` stubs only so the module imports under vitest (client.ts touches `window`); the injected fake client is what is driven.
- `unavailable.stepEngineMode` already existed (292, wording "Frame steps are only available in integrated mode."); only `error.notImplemented`, `error.invalidCommand`, `error.notSeekableYet` were added.
- `emit` drops all events after `ended` (also covers a late IPC rejection); `setHud` is refused with `notImplemented` for any `hud` value once the capability gate passes.

tiers: D 1 / hard 0 · review default · cycles 1 · agents 5
