---
id: 293
title: Integrated playback has sound
status: done # draft -> ready -> in-progress -> done
created: 2026-10-30
---

## Requirement

As a user in integrated mode I want to hear the demo's sound and set the volume as usual, so that
playback feels no worse than in engine mode.

Context:

- [concept §8.4](../../concepts/integrated-demo-player.md) (audio). Spike result and patch: `spikes/286-dma-audio-pull/RESULT.md`, driver
  `snddma_web`.
- Volume today: `src/renderer/src/modules/replays/components/VolumeControl.tsx`, main side
  `src/main/modules/replays/playback-volume.ts`; persisted level `demoVolume` in
  `src/main/modules/replays/persisted.ts` (starts at 70). `/renderer-guidelines`.
- Worklet module as a file in the renderer bundle (`integrated/audio-worklet.ts`, a Vite asset
  URL); whether the `'self'` CSP covers worklets is checked by a test. Ring-buffer protocol from
  the spike (MessagePort blocks without `SharedArrayBuffer`). The `AudioContext` is created on the
  first Play click (user gesture), not at page load.
- Volume persistence: either the existing `demoVolume` path with a mode distinction or a new
  narrow contract-first handler `playbackVolume.remember`.
- Not in scope: audio capture for export ([[305]]), moving `VolumeControl` onto the `DemoPlayer`
  API ([[297]]).
- Depends on: [[286]], [[291]]

Expected manual residue: with the real engine and a retail demo, sound is in sync with the
picture, no clicks, volume and mute work, the level survives a restart.

## Acceptance Criteria

- [x] **AC1** — During integrated playback, the demo's sounds play through an AudioWorklet on the
      default output (engine started with `s_driver web`, `s_khz 48`).
- [x] **AC2** — A level or mute change in `VolumeControl` takes effect within the next audio
      block.
- [x] **AC3** — The level starts at the stored `demoVolume` (else 70), as in engine mode, and is
      stored at session end.
- [x] **AC4** — While paused the sound is silent (the last buffer does not loop) and resumes with
      playback.
- [x] **AC5** — Stop or leaving the view suspends or closes the `AudioContext`, and no worklet
      stays active (unit test with a fake `AudioContext`).
- [x] **AC6** — In a 10 s fake-engine run of `npm run ui:flow -- replays-play-integrated`, the
      worklet's underrun counter (read through a test hook) shows at most 1 underrun per minute.
- [x] **AC7** — `npm run ui:flow -- replays-volume` stays green (engine mode unchanged).

## Open Questions

## Decisions (Sprint)

- Persistence: the start level travels in the `integrated.prepare` result (`volumePercent` =
  `demoVolume`, else 70), and the end level through a new narrow invoke `integrated.volumeRemember`
  (`{ percent }`, int 0–100) that calls `rememberDemoVolume`, because main knows no integrated
  session and `playback.volume` is the engine channel's command, which a mode flag would muddle.
- The level is written once, when the integrated audio closes, and only if the user changed it in
  that session — the last unmuted level, never the muted 0 — mirroring engine mode's
  `takeChangedVolume` (story 237).
- Volume is a gain in the worklet (`percent/100`, mute = 0) and `s_volume` is pinned to `1` as a
  session cvar, because `s_volume` only reaches audio the mixer has not painted yet (~135 ms
  ahead, spike 286), which cannot meet AC2's "next audio block".
- If [[296]]'s integrated adapter maps `setVolume` to `q2l_set_volume`, this story re-points it to
  the audio gain, so there is exactly one volume path in integrated mode.
- Until [[297]] moves the timeline onto the player API, `VolumeControl` is the one timeline control
  unlocked in an integrated session; the store's `setVolume` routes an integrated session to the
  audio output instead of `playback.volume`, because AC2 needs the real control working now.
- Transport: the `MessagePort` with 1024-frame planar Float32 blocks, no `SharedArrayBuffer`,
  because the launcher has no cross-origin isolation and spike 286 measured no advantage for SAB.
- The pump is driven by the worklet's consumption messages, not by `requestAnimationFrame`, and
  keeps the worklet filled to a target of 4096 frames, so a throttled rAF cannot starve it.
- The worklet plays only after a 2048-frame prebuffer and counts under-runs only after that, because
  spike 286's under-runs looked start-up related and AC6 is about steady playback.
- Pause = `AudioContext.suspend()`, resume = `resume()`: the worklet stops being called, so nothing
  loops, nothing is consumed, and the engine paints no further than its mix-ahead.
- Stop, a new Play and leaving the view (the `EngineCanvas` unmount, which today does not call
  `stopIntegrated`) all close the context and disconnect the worklet; a new Play creates a new
  context.
- The `AudioContext` (48 kHz) is created synchronously in the Play path before its first `await`,
  so the click's user activation holds even if Electron's autoplay default ever changes.
- No audio device, a refused `addModule` or a failing context leaves playback running silently,
  with no refusal, because sound must never cost the picture.
- `s_auto_focus 0` joins the session cvars so sound keeps playing while focus is on the timeline or
  another window — the rule spike 286 asked for on client activation.
- AC6 reading: the 10 s flow asserts at most 1 under-run in the window (the smallest whole count),
  because demanding 0 under four parallel flow workers would make the gate timing-flaky
  (`/test-gates`).
- The worklet module loads under the built app's CSP is proven by the flow: the under-run hook is
  only fed once `addModule` succeeded, and the flow also asserts it consumed ≥ 8 s of frames.
- AC4 is proven at unit level against the fake engine's `paused` state: the user's pause trigger in
  integrated mode arrives with [[297]], whose flow walks it on the real surface.
- Test hook: `globalThis.__q2lAudio` (`{ underruns, consumedFrames, gain, state }`) is set only
  when the fixture engine announces `__q2lFakeEngine`, like `__q2lEngineConsole`; production
  exposes nothing.
- The CHANGELOG folds this into the unreleased "Demos can play inside the launcher" entry instead of
  adding a line (CLAUDE.md changelog rule).

## Plan

Builds after [[296]] (integrated adapter, `paused` events) and [[294]] (exports). Engine patch 0008
(`snddma_web`, `q2l_audio_take/consumed/capture`) is already in the build; no C change.

1. **Ring + worklet** (D1): pure `audio-ring.ts` (prebuffer, gain, under-run count, silence on
   empty) and `audio-worklet.ts` (an `AudioWorkletProcessor` over it, port protocol).
2. **Audio output** (D2): `audio-output.ts` owns `AudioContext` + `AudioWorkletNode`, pumps
   `q2l_audio_consumed` → `q2l_audio_take` → S16→Float32 blocks, `setVolume`, `pause`, `close`,
   test hook. Fake `AudioContext` unit tests.
3. **Session wiring** (D3): session cvars switch sound on (`s_driver web`, `s_khz 48`,
   `s_enable 1`, `s_volume 1`, `s_auto_focus 0`); Play creates the output, the session starts it,
   `paused` events suspend/resume, every stop path closes it; fake engine paints a tone; the
   integrated flow measures under-runs.
4. **Level contract** (D4): `integrated.prepare` returns `volumePercent`; new
   `integrated.volumeRemember` handler.
5. **Volume in the UI** (D5): store routes integrated volume to the output, session starts at the
   prepared level, `VolumeControl` unlocked in integrated mode, level remembered on close; flow
   step for restart persistence; systems doc + CHANGELOG.

## Deliverables

- [x] **D1 — Audio ring and worklet.** New `src/renderer/src/modules/replays/integrated/audio-ring.ts`:
      a pure class (no DOM) holding planar stereo Float32 blocks; `push(left, right)`,
      `pull(outL, outR)` fills one quantum (128 frames): silence until 2048 frames are buffered
      (prebuffer), then samples × `gain`; a quantum that gets fewer than 128 frames after the prebuffer
      filled outputs the rest as silence and counts one under-run; `setGain(g)` applies from the next
      `pull`; exposes `consumedFrames` and `underruns`. New
      `integrated/audio-worklet.ts`: `registerProcessor('q2l-audio', …)` wrapping the ring; port in:
      `{ type: 'block', left, right }` (transferred `Float32Array`s, 1024 frames),
      `{ type: 'gain', value }`; port out every 4th quantum: `{ type: 'status', consumedFrames,
underruns, buffered }`. It imports only `audio-ring.ts`. AudioWorklet globals are not in the DOM
      lib: declare `AudioWorkletProcessor`/`registerProcessor` in a local `audio-worklet-env.d.ts`.
      Tests in `integrated/audio-ring.test.ts`: "a gain change applies to the very next quantum",
      "an empty ring after the prebuffer counts one under-run and plays silence", "nothing counts as an
      under-run before the prebuffer fills".
- [x] **D2 — Audio output.** New `src/renderer/src/modules/replays/integrated/audio-output.ts`:
      `createAudioOutput({ createContext = () => new AudioContext({ sampleRate: 48000 }) })` returns
      `{ start(module), setVolume({ percent, muted }), pause(paused), close(), stats() }`. Created
      synchronously (it constructs the context at once); `start` loads the worklet with
      `import workletUrl from './audio-worklet.ts?worker&url'` (bundled into the renderer output,
      served from `'self'`), creates the `AudioWorkletNode` (`outputChannelCount: [2]`), connects to
      `destination`. Pump on each `status` message: `module._q2l_audio_consumed(consumedFrames)`, then
      while `buffered` < 4096 frames `n = module._q2l_audio_take(ptr, 1024)` into one buffer
      `_malloc`'d once (1024 × 4 bytes), read `HEAP16` at `ptr >> 1`, de-interleave S16LE to planar
      Float32 (`/ 32768`) and post transferred; one priming take on start. **Units:** take/consumed
      count stereo frames (4 bytes each), never mono samples. `setVolume` posts
      `{ type: 'gain', value: muted ? 0 : percent / 100 }` at once and remembers the last unmuted
      percent and whether it changed. `pause(true)` → `context.suspend()`, `pause(false)` →
      `resume()`. `close()` is idempotent: stops the pump, `port.close()`, `node.disconnect()`,
      `context.close()`, `_free`. Any failure in construct/`addModule`/node creation turns the output
      into a silent no-op (playback continues, no refusal). Test hook `globalThis.__q2lAudio =
{ underruns, consumedFrames, gain, state }` only when `'__q2lFakeEngine' in globalThis` (mirror
      `engine-loader.ts`'s `__q2lEngineConsole` gate). Extend `RawEngineModule` in
      `integrated/engine-module.ts` with `_q2l_audio_take`, `_q2l_audio_consumed`, `_malloc`, `_free`,
      `HEAP16`. Tests in `integrated/audio-output.test.ts` with a fake `AudioContext`/`AudioWorkletNode`
      and a fake module: "close disconnects the worklet, closes its port and closes the context" (AC5),
      "pause suspends the context and resume resumes it" (AC4), "a volume change posts the new gain at
      once; mute posts 0 and keeps the level" (AC2), "a status message reports consumption before it
      takes, in frames", "a context that cannot start leaves playback silent without throwing".
- [x] **D3 — Session wiring and fake-engine sound.** `integrated/integrated-session.ts`: replace
      `s_enable 0` in `SESSION_CVARS` with `s_enable 1`, `s_driver web`, `s_khz 48`, `s_volume 1`,
      `s_auto_focus 0`; `playIntegrated` creates the audio output before its first `await`, calls
      `start(module)` once the demo command ran, routes the integrated player's `paused` events
      ([[296]]) to `pause`, and `stopIntegrated` closes it; export `setIntegratedVolume(volume)` and
      `closeIntegratedAudio()` that act on the current output (no output → no-op). If [[296]]'s adapter
      maps `setVolume` to `q2l_set_volume`, re-point it to `setIntegratedVolume`.
      `integrated/EngineCanvas.tsx`: its unmount also calls `closeIntegratedAudio()`.
      `integrated/fake-engine.ts`: add `_q2l_audio_take`/`_q2l_audio_consumed`/`_malloc`/`_free`/`HEAP16`
      painting a deterministic 440 Hz tone up to `consumed + 4800` frames (returns 0 while the fake is
      paused); counters `audioTaken`, `audioConsumed`. Tests: `integrated/integrated-session.test.ts`
      › "a session starts the engine with the web sound driver at 48 kHz" (asserts the `+set` args),
      › "stop closes the audio output"; `integrated/EngineCanvas.test.tsx` › "leaving the view closes
      the audio output". Flow step in `scripts/flows/replays-play-integrated.mjs`: after the first Play,
      wait 10 s (set the fake's `demoPlayMs` long enough), then read `__q2lAudio`: `underruns` ≤ 1,
      `consumedFrames` ≥ 8 × 48000, the fake's `audioTaken` > 0, `mainArgs` contain `s_driver web` and
      `s_khz 48`; after Stop `__q2lAudio.state` is `'closed'`.
- [x] **D4 — Level contract and main handler.** `src/shared/modules/replays.ts`:
      `ReplaysIntegratedPrepareResult` gains `volumePercent: number`; new handler
      `integratedVolumeRemember: 'integrated.volumeRemember'` with schema
      `z.object({ percent: z.number().int().min(0).max(100) }).strict()` in the payload-schema map and
      `ReplaysHandler<'integrated.volumeRemember', void>` in the handler type map.
      `src/main/modules/replays/index.ts`: the prepare handler adds
      `volumePercent: replaysState(app.state).get().demoVolume ?? DEFAULT_VOLUME_PERCENT`; the new
      handler calls `rememberDemoVolume(app.state, percent)`. Tests in the existing replays main tests
      (where `integrated.prepare` is tested): "prepare answers the remembered demo volume, else 70",
      "volumeRemember stores the level"; schema table test in `src/shared/modules/replays.test.ts`:
      "volumeRemember rejects a level above 100 or a fraction".
- [x] **D5 — Volume in the integrated UI, docs.** `src/renderer/src/modules/replays/client.ts`:
      `integratedVolumeRemember(percent)`. `playback-store.ts`: `setVolume` for an integrated session
      updates the session's volume and calls `setIntegratedVolume`, never `playback.volume`;
      `useDemoPlay.ts`/`integrated-session.ts` hand the prepare's `volumePercent` to the store
      (session volume `{ percent, muted: false }`) and to the output (`setVolume`); in
      `integrated-session.ts`, `closeIntegratedAudio`/`stopIntegrated` call
      `integratedVolumeRemember` with the output's last unmuted level only when it changed
      (fire-and-forget, a failure is swallowed).
      `components/DemoTimeline.tsx`: `VolumeControl` is disabled only by `fullscreen` in an integrated
      session (the "controls coming soon" lock no longer applies to it, nor its `describedBy`);
      engine mode unchanged. No new component; `VolumeControl` as is (design system: timeline strip
      unchanged). Tests: `playback-store.test.ts` › "an integrated volume change sets the audio gain
      and never calls playback.volume", › "an integrated session starts at the prepared level". Flow
      step in `scripts/flows/replays-play-integrated.mjs`: the volume slider is enabled, set it to 40
      (`replays-timeline-volume`), `__q2lAudio.gain` is 0.4, Stop, Play again →
      `replays-timeline-volume-label` reads 40 %. Update `docs/systems/replays-module.md` (integrated
      sound, `integrated.volumeRemember`, `demoVolume` now written by both modes, remove "no sound
      yet") and fold "with sound" into the unreleased CHANGELOG entry "Demos can play inside the
      launcher (experimental)…".

## Model Hints

- D2 → deliverable-hard: the pump's consumed→take order, frames-vs-mono-samples units and the
  close path decide under-runs, A/V drift and a leaked context/worklet, and none of that shows in a
  type check.
- Review: → default

## Acceptance Tests

- AC1 → unit `src/renderer/src/modules/replays/integrated/integrated-session.test.ts` › "a session
  starts the engine with the web sound driver at 48 kHz"; e2e
  `scripts/flows/replays-play-integrated.mjs` (`replays-play-integrated`) — the worklet consumes
  ≥ 8 s of the fake engine's tone. Manual residue: audible sound in sync with a retail demo on the
  real engine — needs ears and retail game data.
- AC2 → unit `src/renderer/src/modules/replays/integrated/audio-ring.test.ts` › "a gain change
  applies to the very next quantum"; unit `integrated/audio-output.test.ts` › "a volume change
  posts the new gain at once; mute posts 0 and keeps the level"; e2e `replays-play-integrated`
  (slider to 40 → gain 0.4).
- AC3 → unit `src/main/modules/replays/` prepare test › "prepare answers the remembered demo
  volume, else 70" and › "volumeRemember stores the level"; unit `useDemoPlay.test.ts` › "an
  integrated session starts at the prepared level"; e2e `replays-play-integrated` (40 % survives
  Stop and a new Play). Manual residue: the level survives an app restart with the real engine —
  covered by the same persisted `demoVolume` path, listed per the story's expected residue.
- AC4 → unit `integrated/audio-output.test.ts` › "pause suspends the context and resume resumes
  it"; the integrated pause trigger is [[297]]'s, whose flow walks it.
- AC5 → unit `integrated/audio-output.test.ts` › "close disconnects the worklet, closes its port and
  closes the context"; unit `integrated/EngineCanvas.test.tsx` › "leaving the view closes the audio
  output"; unit `integrated/integrated-session.test.ts` › "stop closes the audio output".
- AC6 → e2e `scripts/flows/replays-play-integrated.mjs` (`replays-play-integrated`) — ≤ 1 under-run
  in the 10 s window; unit `integrated/audio-ring.test.ts` › "an empty ring after the prebuffer
  counts one under-run and plays silence" keeps the counter honest.
- AC7 → e2e `scripts/flows/replays-volume.mjs` (`replays-volume`), unchanged.

## Done

Integrated playback now has sound: an `AudioWorklet` ring (`audio-ring.ts`, `audio-worklet.ts`) fed by `audio-output.ts`
pumping `q2l_audio_consumed` then `q2l_audio_take`; the session starts the engine with `s_driver web`, `s_khz 48`,
`s_volume 1`; level via `integrated.prepare.volumePercent` and the new `integrated.volumeRemember`; `VolumeControl` works in
integrated sessions and the player's `setVolume` now drives the audio gain.

Change type: feat

Commit message: `293: integrated playback sound — AudioWorklet ring + audio output, web sound driver cvars, volume gain/persistence via integrated.volumeRemember`

Verification (narrow gate): build, typecheck, lint green; `npx vitest run --changed HEAD` green (71 files, 971 tests); flows `replays-play-integrated` and `replays-volume` green; `ui:flows --affected --parallel=4 --shard=1/2,2/2` ran: only `replays-mod-warning`, `replays-mod-install`, `mods-install` red, caused by a production `npm run build` output; on a `build:dev` build they pass (checked on bare HEAD and on the tree). Review: 1 cycle (default tier), FAIL(minor) fixed: failed/refused Play closes the audio output, paused->audio wiring test, prepared-level test moved to `useDemoPlay.test.ts` (mapping updated), stale docs, flow `mainArgs` race, dead worklet fallback.
AC -> test: AC1 integrated-session "a session starts the engine with the web sound driver at 48 kHz" + flow; AC2 audio-ring/audio-output tests + flow (gain 0.4); AC3 main prepare/volumeRemember tests + useDemoPlay test + flow (40 %); AC4 audio-output pause test + player test "pausing the player pauses the audio output"; AC5 close/stop/EngineCanvas tests + flow (`closed`); AC6 flow (<=1 underrun, >=8 s consumed); AC7 `replays-volume` green. All passed.
Manual residue: sound in sync with a retail demo on the real engine, no clicks, level survives an app restart (needs ears and retail data). Not run: engine build (Docker unavailable; no C change in this story).
Decisions: Decisions (Sprint) followed as written. Added: `pauseIntegratedAudio` export; the pump counts frames posted minus consumed rather than the status `buffered` (blocks in flight); `_q2l_audio_consumed` gets the worklet's running total (matches web.c); the flow installs a one-shot `__q2lFakeEngine` setter to set `demoPlayMs` before the fake registers; prepared start level is not written back (`takeChangedVolume` cleared after applying it).
tiers: D 5 / hard 1 · review default · cycles 1 · agents 12
