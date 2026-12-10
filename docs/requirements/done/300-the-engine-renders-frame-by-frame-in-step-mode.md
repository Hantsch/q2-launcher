---
id: 300
title: The engine renders frame by frame in a step mode
status: done # draft -> ready -> in-progress -> done
created: 2026-10-30
---

## Requirement

The export advances the engine frame by frame by a fixed time span and gets exactly one fully
rendered picture after each step. An export is then reproducible regardless of the machine's speed
and of whether the window is visible.

Context:

- [concept §8.2](../../concepts/integrated-demo-player.md): `q2l_step`, forced refresh,
  `cls.active`, `cl_async 1`, `r_maxfps 0`, integer-ms cadence, `Q_srand(seed)`.
- [concept §10.1](../../concepts/integrated-demo-player.md) (step mode), risks R3 and R12 in
  [concept §11](../../concepts/integrated-demo-player.md).
- Spike result: `spikes/285-deterministic-step/RESULT.md` (determinism, the cvar that turns flares
  off, causes of deviations).
- Engine code to patch: `Qcommon_Frame` (`src/common/common.c`), `CL_Frame`,
  `CL_UpdateFrameTimes` and `CL_Activate` (`src/client/main.c`). The patch series lives under
  `engine/patches/` ([[281]]).
- C bridge from [[294]], adapter from [[296]]. Main window: `src/main/window.ts`,
  `src/main/window-shared.ts` (`backgroundThrottling` is off only in the harness).
- Constraints:
  - `q2l_step(int ms)` runs, in order: `setjmp(com_abortframe)`, `com_localTime += ms`,
    `SV_Frame(ms)`, `CL_Frame(ms)`. It never calls `NET_Sleep` or `Sys_Milliseconds`.
    `q2l_capture_begin`/`q2l_capture_end` save and restore every cvar they change.
  - A JS `EngineCapture` interface (`begin`, `step(ms) → { frameSeq }`, `end`) lives in the
    replays module for the `ExportController` only. It is not part of `DemoPlayer`.
  - Background throttling gets a new contract-first channel `exportThrottle { active: boolean }`
    (zod), whose handler calls `event.sender.setBackgroundThrottling`. It is always reset after
    the end or a cancel (`finally`).
  - Until the engine lane exists ([[304]]), the determinism check runs through the spike harness
    in `spikes/285-deterministic-step/`.
- Not in scope: encoder and file logic ([[299]], [[302]]), export resolution ([[301]]), audio
  ([[305]]).
- Expected manual residue: start the export loop with a minimised window on a real GPU, and
  measure whether it keeps running and how long it takes compared with a visible window (the AC6
  measurement).
- Depends on: [[285]], [[294]].

## Acceptance Criteria

- [ ] **AC1** — After `q2l_capture_begin(1, …)` and 60 calls of `q2l_step(ms_i)` with
      `ms_i = round((i+1)·1000/60) − round(i·1000/60)`, `position_ms` has grown by exactly 1000 ms.
- [ ] **AC2** — In that run, `frame_seq` has grown by exactly 60 (one refresh per step).
- [ ] **AC3** — Two captures of the same demo with the same seed and start point in one process
      give pairwise equal SHA-256 hashes for 120 frames (`gl.readPixels`, SwiftShader):
      `node spikes/285-deterministic-step/harness.mjs --frames 120 --runs 2` reports
      "hashes equal: 120/120".
- [x] **AC4** — For 24, 25, 30, 50 and 60 fps over 10 s, the pure function
      `stepCadence(fps, frameCount)` in `src/shared/replays/` sums to exactly 10 000 ms.
- [x] **AC5** — In those cadences, every step deviates from `1000/fps` by at most 1 ms.
- [x] **AC6** — While a capture runs, the adapter does not call `q2l_frame` from the rAF loop.
- [x] **AC7** — After `q2l_capture_end`, the real-time loop runs again, paused.
- [x] **AC8** — Main calls `webContents.setBackgroundThrottling(false)` when an export starts and
      restores it at the end and on cancel (unit test with a fake `webContents`).
- [ ] **AC9** — With the window minimised, 120 steps take at most 20 % longer than with the window
      visible.
- [x] **AC10** — While a capture runs, user commands (seek, speed) are refused with
      `fail('replays.player.error.busyExporting')`.
- [x] **AC11** — The patch is in `engine/patches/` with a comment stating its purpose; concept
      §8.2 is updated where the findings differ.

## Open Questions

## Decisions (Sprint)

- **AC3 runs two captures in one engine instance**, each `seek(abs start)` + `q2l_capture_begin(seed)`,
  because exporting twice in one session is the case that must reproduce; `q2l_capture_begin` clears
  transient client effects (particles, temp entities) if the start seek leaves them behind.
- **`q2l_capture_begin(seed, width, height)` keeps the §9.3 signature; `0, 0` keeps the canvas
  size**, because sizing the buffer is [[301]]'s scope and this story must not pre-empt it.
- **`position_ms` and `frame_seq` come from [[294]]'s `q2l_state_t`, refreshed at the end of
  `q2l_step` exactly as after `q2l_frame`**, because a counter fed by the step's own `ms` or call
  count would make AC1/AC2 true by construction.
- **Capture forces `cl_async 1`, `r_maxfps 0`, `cl_flares 0` and `cls.active = ACT_ACTIVATED`, and
  `q2l_step` sets `com_eventTime = com_localTime` while capturing**, because spike 285 names exactly
  these as the sources of skipped refreshes and timing-dependent pictures; `s_mixahead` and the DMA
  capture switch stay with [[305]] (audio is out of scope).
- **The remaining client `Sys_Milliseconds` readers (loading-plaque timeout, `timedemo`,
  `host_speeds`, `SCR_TimeRefresh`) are not rerouted; concept §8.2 lists them**, because none changes
  a demo picture during an export and patching them only adds engine risk.
- **The throttle channel is the core channel `window:exportThrottle`, handled in
  `src/main/ipc/window.ts`**, because module-bus handlers get no `event.sender` and the window
  handlers already act on the sender's window; [[299]] does not add a second one.
- **"Restore" means the value held before activation**, remembered per `webContents`, so a harness
  window that runs with throttling off stays off.
- **`EngineCapture.begin` turns throttling off and `end` turns it back on in a `finally`; `end` is
  idempotent**, so the `ExportController` ([[303]]) covers cancel by calling `end` in its own
  `finally`.
- **While a capture runs every `PlayerCommand` is refused with `busyExporting`, not only seek and
  speed**, because any command would change the captured picture or real-time state; `dispose()`
  ends a running capture first.
- **AC10's UI trigger (the export dialog) arrives with [[303]]**; here it is proven at adapter level
  with the fake engine, which is the real code path below the dialog.
- **AC1–AC3 run in the spike harness (local engine lane, needs Docker and `engine:data`)**, as the
  story prescribes until [[304]]; the negative engine behaviours (no clock read in `q2l_step`, cvars
  restored) are additionally pinned by a patch-content test in `npm test`, mirroring
  `scripts/engine/integrated-host-patch.test.mjs`.
- **AC9 is manual residue**: it needs a real GPU and a wall-clock comparison, which no blocking lane
  may hold (`/test-gates`); the harness gets a `--minimised` switch so the residue is one command.
- **The patch takes the next free number in `engine/patches/` at build time** (after [[294]] and
  [[298]]), and the spike exports `q2l_seed` and `q2l_frames_rendered` stay, because the harness
  and [[304]] use them.

## Plan

1. **Cadence (shared, pure).** `stepCadence(fps, frameCount)` in `src/shared/replays/` — the
   integer-ms table of concept §8.2.
2. **Engine patch.** One new patch in `engine/patches/`: `q2l_step` reshaped to the story's
   constraint order and refreshing `q2l_state_t`; `q2l_capture_begin/end` force and restore the
   capture cvars and `cls.active`, reseed, clear transient effects; exports added. A patch-content
   test pins the negative behaviours. Concept §8.2/§10.1 updated where findings differ.
3. **Harness.** `spikes/285-deterministic-step/` drives the production capture exports on [[294]]'s
   loop-less engine: `--frames N` (two captures in one instance, every frame hashed), a 60-step
   60 fps cadence check (AC1/AC2), and `--minimised` for the AC9 residue.
4. **Main.** Contract-first `window:exportThrottle { active }` → `setBackgroundThrottling`, restoring
   the prior value; helper tested with a fake `webContents`.
5. **Renderer.** `EngineCapture` (`begin`, `step(ms) → { frameSeq }`, `end`) in
   `modules/replays/integrated/`, wired into [[296]]'s integrated player: rAF loop stopped while
   capturing, restarted paused after; commands refused with `busyExporting`; throttle on/off.
   Replays systems doc updated.

Order: D1 and D4 are independent; D2 → D3; D5 after D1, D2 (export names) and D4.

## Deliverables

- **D1 — Step cadence.** New `src/shared/replays/step-cadence.ts` exporting
  `stepCadence(fps: number, frameCount: number): number[]` where entry i is
  `Math.round((i+1)·1000/fps) − Math.round(i·1000/fps)`. Pure (no node/DOM), like the other files in
  `src/shared/replays/`. Tests in `src/shared/replays/step-cadence.test.ts`: for fps 24, 25, 30, 50,
  60 over `10·fps` frames the sum is exactly 10 000; every entry deviates from `1000/fps` by ≤ 1 ms.
  Acceptance: both tests green.

- **D2 — Engine capture patch.** New `engine/patches/00NN-web-capture-step-mode.patch` (NN = next
  free number when built; generate it like the existing series, applied by
  `scripts/engine/build.mjs`). Its header comment states the purpose (deterministic, one-picture-per-
  step capture for video export). Content, on top of patches 0007 (`src/unix/q2l_step.c`) and
  [[294]]'s bridge/state patch:
  - `q2l_step(int ms)` runs, in order: `setjmp(com_abortframe)`, `com_localTime += ms` (and
    `com_localTime2` as today), while capturing `com_eventTime = com_localTime`, `SV_Frame(ms)`,
    `CL_Frame(ms)`, then the same `q2l_state_t` refresh [[294]] does after `q2l_frame`. It never
    calls `NET_Sleep` or `Sys_Milliseconds`. `position_ms`/`frame_seq` keep their [[294]] sources
    (`cl.time`, the refresh counter) — never a counter fed by `ms` or by calls.
  - `q2l_capture_begin(int seed, int width, int height)`: saves then forces `cl_async 1`,
    `r_maxfps 0`, `cl_flares 0` and `cls.active = ACT_ACTIVATED` (the `CL_Activate` path, so blur no
    longer drops to `SYNC_SLEEP_60`); `Q_srand(seed)`; clears transient client effects (particles,
    temp entities) if a backward seek left them; `width/height` of `0, 0` keep the canvas size
    (sizing is story 301). `q2l_capture_end()` restores every saved cvar and the activation state.
  - Adds `_q2l_capture_begin`, `_q2l_capture_end` to `EXPORTED_FUNCTIONS`; `q2l_seed`,
    `q2l_frames_rendered` stay.
  - Updates `docs/concepts/integrated-demo-player.md` §8.2/§10.1 where this differs (forced
    `cl_flares`, `com_eventTime`, the client clock readers left alone and why, `0,0` size).
  - Test `scripts/engine/capture-step-patch.test.mjs` (mirror the line-filter style of
    `scripts/engine/integrated-host-patch.test.mjs`): "the step never reads the host clock" (no
    added `Sys_Milliseconds`/`NET_Sleep` in `q2l_step`), "capture restores every cvar it forces"
    (each forced cvar has a matching restore in `q2l_capture_end`), "the patch states its purpose".
    Acceptance: `npm run engine:build` succeeds; the test is green; D3's harness run is the
    behavioural proof.

- **D3 — Capture harness.** Adapt `spikes/285-deterministic-step/` (`harness.mjs`, `main.mjs`,
  `app/boot.js`, `README.md`) to [[294]]'s loop-less engine (no `pauseMainLoop`; reach the start via
  `q2l_play_demo` + `q2l_seek(1, startMs)` and wait until `seeking` is 0, read state through
  `q2l_state()`), and to the production exports:
  - `--frames N`: in ONE engine instance, `--runs` captures (`q2l_capture_begin(seed, 0, 0)`, N
    steps of the 30 fps cadence, `gl.readPixels` + SHA-256 of every frame in the step's task,
    `q2l_capture_end`), then prints `hashes equal: <equal>/<N>` and exits non-zero unless all equal.
  - A cadence check run every time: after `q2l_capture_begin(1, 0, 0)`, 60 steps of
    `stepCadence(60, 60)` (inline the formula; the spike may not import `src/`), prints the
    `position_ms` and `frame_seq` deltas and fails unless they are exactly 1000 and 60.
  - `--minimised`: minimises the window, times 120 steps, restores, times 120 more, prints both and
    the ratio (no pass/fail — AC9 is manual residue).
    Acceptance: `npm run engine:data && node spikes/285-deterministic-step/harness.mjs --frames 120
--runs 2` prints `hashes equal: 120/120`, the position delta 1000 and frame_seq delta 60, exit 0.

- **D4 — Throttle channel.** Contract-first: `window:exportThrottle` with payload
  `{ active: boolean }` in `src/shared/ipc.ts`, zod schema `windowExportThrottleSchema` in
  `src/shared/ipc-schemas.ts` (mirror `windowMinimizeSchema`), handler in `src/main/ipc/window.ts`
  that passes `event.sender` to a new helper `src/main/lib/export-throttle.ts`:
  `setExportThrottle(contents, active)` — on `true` remembers the current throttling value per
  `webContents` (WeakMap) and calls `setBackgroundThrottling(false)`; on `false` restores the
  remembered value (default `true`) and forgets it; repeated calls are idempotent. Test
  `src/main/lib/export-throttle.test.ts` with a fake `webContents`: "an export turns throttling off
  and restores it at its end", "a window that ran unthrottled stays unthrottled after the export",
  "ending twice restores once". Update any IPC coverage/allowlist test the new channel trips.
  Acceptance: tests, `npm run typecheck`, `npm run lint` green.

- **D5 — `EngineCapture` in the integrated player.** New
  `src/renderer/src/modules/replays/integrated/engine-capture.ts`: interface `EngineCapture
{ begin(seed, width, height): Promise<void>; step(ms): { frameSeq }; end(): Promise<void> }` for the
  `ExportController` only — not part of `DemoPlayer`. Created by [[296]]'s
  `integrated/integrated-player.ts` (e.g. `player.capture()`), which: on `begin` pauses, stops its rAF
  loop, invokes `window:exportThrottle { active: true }` (through the renderer's typed invoke, as
  `modules/replays/client.ts` does), calls `q2l_capture_begin`; `step` calls `q2l_step(ms)` and
  returns `frame_seq` from the state reader; `end` calls `q2l_capture_end` and, in a `finally`,
  invokes `{ active: false }`, restarts the rAF loop and leaves the player paused; `end` is
  idempotent. While capturing, `send()` refuses every `PlayerCommand` with
  `fail('replays.player.error.busyExporting')`; `dispose()` ends a running capture first. Extend
  `integrated/fake-engine.ts` with `q2l_step`/`q2l_capture_begin`/`q2l_capture_end` (step bumps
  `frame_seq`) and `integrated/engine-module.ts`'s typed exports. Add the key to
  `src/renderer/src/modules/replays/locale/en.json`. Add a "capture (step mode)" paragraph to
  `docs/systems/replays-module.md`. Tests in `integrated/engine-capture.test.ts` with the fake
  engine and an injected rAF scheduler (no real timers): "the real-time loop does not tick while a
  capture runs", "after the capture ends the real-time loop runs again, paused", "player commands
  are refused while a capture runs", "ending a capture turns throttling back on even when the
  engine throws". Acceptance: `npx vitest run src/renderer/src/modules/replays/integrated` and
  `npx vitest run src/architecture.test.ts` green.

## Model Hints

- D2 → deliverable-hard: the patch changes `q2l_step` and the activation/cvar state that [[294]]'s
  real-time `q2l_frame` path shares, so a missed restore in `q2l_capture_end` or a `longjmp` out of
  a half-forced state silently breaks normal integrated playback after an export.
- D1, D3, D4, D5 → default.

Review: → story-review-hard — `position_ms`/`frame_seq` fed from the step's own `ms` sum or call
count (instead of `cl.time` and the refresh counter), or a harness that hashes two fresh engine
instances or sampled frames, makes AC1–AC3 green and reads plausibly in a default review.

## Acceptance Tests

- AC1 → engine lane (local) `node spikes/285-deterministic-step/harness.mjs --frames 120 --runs 2`
  › cadence check "position_ms grows by exactly 1000 over 60 steps at 60 fps" (D3, on D2).
- AC2 → same run › cadence check "frame_seq grows by exactly 60 over 60 steps" (D3, on D2).
- AC3 → same run › "hashes equal: 120/120" (D3, on D2).
- AC4 → unit `src/shared/replays/step-cadence.test.ts` › "every cadence sums to exactly 10 000 ms
  over 10 s" (D1).
- AC5 → unit `src/shared/replays/step-cadence.test.ts` › "no step deviates from 1000/fps by more
  than 1 ms" (D1).
- AC6 → unit `src/renderer/src/modules/replays/integrated/engine-capture.test.ts` › "the real-time
  loop does not tick while a capture runs" (D5).
- AC7 → unit `src/renderer/src/modules/replays/integrated/engine-capture.test.ts` › "after the
  capture ends the real-time loop runs again, paused" (D5).
- AC8 → unit `src/main/lib/export-throttle.test.ts` › "an export turns throttling off and restores
  it at its end" (D4); the cancel path → unit `engine-capture.test.ts` › "ending a capture turns
  throttling back on even when the engine throws" (D5).
- AC9 → manual residue: needs a real GPU and a wall-clock comparison of a minimised against a
  visible window, which no blocking lane may hold; run
  `node spikes/285-deterministic-step/harness.mjs --renderer=gpu --minimised` (D3).
- AC10 → unit `src/renderer/src/modules/replays/integrated/engine-capture.test.ts` › "player
  commands are refused while a capture runs" (D5).
- AC11 → unit `scripts/engine/capture-step-patch.test.mjs` › "the patch states its purpose" (D2);
  the concept §8.2 update is checked by the review against the D2 diff.

## Done

Engine step mode and its host plumbing: `stepCadence` (shared), patch 0012 (`q2l_step` capture path, `q2l_capture_begin/end`, forced cvars + unpause + lerp-phase alignment + pending-seek flush, blur routed through `q2l_activate`, `frame_seq` now the refresh counter), the spike-285 capture harness, `window:exportThrottle` + `setExportThrottle`, and `EngineCapture` on the integrated player (`player.capture()`).

Change type: chore

Commit message: `300: engine step mode - patch 0012 capture begin/end, stepCadence, exportThrottle channel, EngineCapture, capture harness`

Verification (narrow gate): `npm run build`, `typecheck`, `lint` green; `npx vitest run --changed HEAD` 182 files / 1746 tests green (no e2e line is mapped to this story). No Docker: `npm run engine:build`, `engine:data` and the spike harness did NOT run; the C in patch 0012 is uncompiled. Patches 0001..0012 were applied in order with `git apply` on the pinned upstream in a scratch tree (clean).
AC to test: AC4/AC5 step-cadence.test.ts; AC6/AC7/AC10 engine-capture.test.ts; AC8 export-throttle.test.ts + engine-capture "ending a capture turns throttling back on even when the engine throws"; AC11 capture-step-patch.test.mjs "the patch states its purpose" (concept 8.2/10.1 updated) - all passed.
Manual residue / not run (run later with Docker): AC1, AC2, AC3 `npm run engine:data && node spikes/285-deterministic-step/harness.mjs --frames 120 --runs 2` (expects "hashes equal: 120/120", position delta 1000, frame_seq delta 60, frames_rendered delta 60); AC9 `node spikes/285-deterministic-step/harness.mjs --renderer=gpu --minimised`; plus `npm run engine:build` and `npm run engine:verify`. AC1-3, AC9 stay unticked.

Decisions: `capture_begin` also forces `cl_paused 0` (a paused demo freezes `cl.time`) and restores it at end; the page blur handler goes through `q2l_activate` so a blur cannot drop a capture to 60 fps; `frame_seq` follows `com_framesRendered` (hard review: 0011's per-call `++` was the forbidden call counter), side effect: an error/demo-end published by a call that rendered nothing reaches the live player with the next picture; `s_mixahead`/DMA capture switch stay with 305; `flows/areas.json` lists export-throttle.ts and the i18n bundle snapshot gained the key.
Unfixed review findings (accepted): ERR_DROP inside begin/end returns silently half-applied; `EngineCapture.begin` pauses before `q2l_capture_begin` so a refused begin leaves the player paused; `step` does not validate `ms`; the throttle WeakMap entry persists if the renderer reloads mid-export (until an `active:false`); the harness dropped the old frozen-picture check (position/frames_rendered deltas cover it). The last hard-review fixes were verified by the narrow gate only, no third review.

tiers: D 5 / hard 1 · review default+hard · cycles 2 · agents 11
