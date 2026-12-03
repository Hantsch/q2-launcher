---
id: 305
title: Audio is captured per step
status: done # draft -> ready -> in-progress -> done
created: 2026-10-30
---

## Requirement

After each engine step, the export gets exactly the audio samples that belong to that time slice.
The sound in the video is then gapless and in sync with the picture.

Context:

- [concept §8.4](../concepts/integrated-demo-player.md): own driver `snddma_web`, capture
  operation, `s_khz 48` → 48 samples per ms, `s_mixahead 0`, `cls.active`, one refresh per step.
- [concept §10.1](../concepts/integrated-demo-player.md): audio timestamps follow engine time.
- Spike result: `spikes/286-dma-audio-pull/RESULT.md` (driver prototype, measurements).
- Engine code: `src/client/sound/dma.c` (`DMA_Update`, `s_drivers[]`),
  `inc/client/sound/dma.h` (`dma_t`), `src/client/sound/main.c` (`S_Update`).
- The driver's real-time operation is [[293]], the step mode [[300]], the export controller
  [[302]].
- Constraints:
  - Engine patch: a capture branch in `snddma_web` (`begin_painting`/`submit` without a callback).
    `q2l_step` advances `dma.samplepos` by `48·ms`. After `S_Update`, the newly painted samples
    are copied into a linear capture buffer.
  - `q2l_capture_begin` sets `s_khz 48` and `s_mixahead 0`, and saves and restores both.
  - JS reads through `HEAP16` into a reused `Int16Array` and copies for the `AudioSample`.
  - Until [[306]] there is no audio track in the MP4. A developer switch `--dump-wav` writes a
    debug WAV for checking.
- Not in scope: encoding and fallback ([[306]]), the sync check ([[307]]), the UI option
  ([[308]]).
- Expected manual residue: listen to the debug WAV. Is it gapless, free of clicks, with audible
  shots?
- Depends on: [[286]], [[300]].

## Acceptance Criteria

- [x] **AC1** — During capture, `q2l_step(17)` makes `q2l_audio_take` return exactly 816 stereo
      frames (17 × 48), and `q2l_step(16)` exactly 768.
- [x] **AC2** — Over 300 steps of the 60 fps cadence, the captured frames total 48 × the sum of the
      step milliseconds: `npm run test:engine -- --only audio-capture` checks AC1 and AC2.
- [x] **AC3** — The pure function `audioFramesForStep(ms, sampleRate)` in `src/shared/replays/`
      returns the integer `48·ms` at 48 000 Hz.
- [x] **AC4** — `audioFramesForStep` throws for any rate other than 48 kHz.
- [x] **AC5** — During capture, the controller turns the samples into a Mediabunny `AudioSample`
      (`s16`, 2 channels, 48 kHz) whose timestamp is the cumulative engine ms × 1000 µs.
- [x] **AC6** — Over 60 steps with the fake engine, the audio timestamps have no gaps.
- [x] **AC7** — Calling `q2l_audio_take` with a buffer that is too small returns only what fits. A
      second call returns the rest, and nothing is lost.
- [x] **AC8** — While a capture runs, the real-time output (the AudioWorklet from [[293]]) is
      silent or detached; only the controller drains the capture buffer.
- [x] **AC9** — With the sound option "off", the controller never calls `q2l_audio_take`, and no
      audio track is created.
- [x] **AC10** — `npm run engine:smoke -- --capture 1280x720 --frames 300 --dump-wav` writes a
      5.0 s WAV to `.engine-test/`.
- [x] **AC11** — The patch is in `engine/patches/`; concept §8.4 is updated where findings differ.

## Open Questions

## Decisions (Sprint)

- **The driver's capture switch is flipped inside `q2l_capture_begin`/`q2l_capture_end`, not by
  JS** — patch 0012 keeps all forcing in begin so an `ERR_DROP` cannot leave the client half-forced,
  and the host then needs no new export.
- **`s_khz 48` and `s_mixahead 0` join 0012's `q2l_capture_cvars` save/force/restore table** — one
  mechanism for every forced cvar; the session already pins `s_khz 48` (story 293), so forcing it is
  a no-op guard there.
- **`q2l_audio_capture(1)` is the last call of begin** (after the queued-seek flush and the clock
  reset) — anything begin itself runs may paint, and only what the steps paint may reach the host.
- **New patch `0013-…`, no edit of 0008/0012** — the series stays append-only, and the patch test
  can read one file.
- **The controller asserts every encoded step's take equals `audioFramesForStep(ms, 48000)` and
  fails the export otherwise** — a short take is a silent gap that breaks sync, worse than a failed
  export (it also catches a sound device not at 48 kHz).
- **Audio is taken only for steps whose video frame is encoded**; pre-roll audio is drained and
  dropped once before frame 0, and a step that reports `ended` is not taken — audio and video keep
  the same step bookkeeping (spike 286, open point "loading frames").
- **Audio timestamps start at 0 on frame 0 and are the running sum of the ms handed to
  `q2l_step`**, in seconds for Mediabunny (`cumulativeMs / 1000`) — concept §10.1; a 0 ms step
  yields no sample.
- **Until [[306]] the samples go to an injected `audioTrack` dependency, and `useExport` passes
  `audio: false`** — the story says no audio track in the MP4 before 306; 306 supplies the
  `AudioSampleSource` track and turns it on, 308 makes it the user's option.
- **Only `runRangeExport` captures audio; the legacy fixed-count `exportFrames` stays video-only** —
  the range exporter is the only user path (`useExport`).
- **Real-time output is _held_ during a capture, not closed** — `AudioOutput.hold(true)` suspends
  the context and makes worklet status messages call neither `_q2l_audio_consumed` nor
  `_q2l_audio_take`; closing would need a new context and module wiring for a player left paused.
- **The worklet's pre-capture tail (≤ 4096 frames) is not flushed on release** — the player
  returns paused to the pre-export position, so the tail belongs there; a resume blip is out of
  scope.
- **`audioFramesForStep` also throws for a non-integer or negative `ms`** — `q2l_step` takes an
  `int`, so a fractional ms would desynchronise silently.
- **`test:engine` comes from [[304]]** (built first this sprint); 305 adds the `audio-capture` case
  and `--only <case>` if 304 did not — the lane is the only place the real driver can be counted.
- **`engine:smoke --dump-wav` steps the 60 fps cadence (17/16/17) instead of 17 ms** — 300 frames
  are then exactly 5000 ms = 5.0 s (AC10); without the switch the picture smoke stays unchanged.
- **The WAV writer moves from `spikes/286-dma-audio-pull/main.mjs` into `scripts/lib/wav.mjs`**
  with the sample rate as a parameter — the second user extracts it rather than copying it.
- **`timescale ≠ 1` is not handled** — export speed is [[308]]; the driver receives the stepped
  (game) ms.
- **No `CHANGELOG.md` entry** — nothing user-visible changes until 306 puts sound into the MP4.

## Plan

1. **Shared math (D1):** `audioFramesForStep(ms, sampleRate)` in
   `src/shared/replays/audio-frames.ts`.
2. **Engine (D2, hard):** patch `0013` — capture begin forces `s_khz 48`/`s_mixahead 0` through
   0012's cvar table and turns the driver's capture on last; end turns it off and restores. Patch
   test; `audio-capture` case in `scripts/engine/test-engine.mjs` (from 304) with `--only`;
   concept §8.4/§10.1 updated. Run `npm run engine:build` then the lane.
3. **Debug WAV (D3):** `--dump-wav` in `engine:smoke` (spike 284 harness), WAV writer extracted to
   `scripts/lib/wav.mjs`.
4. **Integrated layer (D4):** `AudioOutput.hold`, `holdIntegratedAudio`, `EngineCapture.takeAudio`
   (reused scratch + copy), hold/release in capture begin/finish; fake engine yields exactly
   `48·ms` per step while capturing.
5. **Export (D5):** `runRangeExport` with `audio: boolean` and an `audioTrack` dependency: drain
   after pre-roll, per encoded step take + assert + `AudioSample`; `useExport` passes `false`.

Order: D1 → D2 → D3 (needs the rebuilt engine) → D4 → D5. D4/D5 do not need the engine build.

## Deliverables

- [x] **D1 — `audioFramesForStep`.** New `src/shared/replays/audio-frames.ts`: export
      `AUDIO_SAMPLE_RATE = 48000` and `audioFramesForStep(ms: number, sampleRate: number): number`
      returning `48 * ms`. It throws a `RangeError` for any `sampleRate !== 48000` and for an `ms`
      that is not a non-negative integer (`q2l_step` takes an `int`). Pure: no node, DOM or
      electron (`src/shared/` rule). Mirror `src/shared/replays/step-cadence.ts` and its test.
      Tests in `src/shared/replays/audio-frames.test.ts`: "a step of ms milliseconds is 48·ms frames
      at 48 kHz" (17 → 816, 16 → 768, 0 → 0) and "any rate other than 48 kHz throws" (44100, 22050) plus fractional/negative ms throwing.

- [x] **D2 — Engine: capture begin owns the sound settings; the `audio-capture` lane case.** - New `engine/patches/0013-web-capture-takes-the-sound-per-step.patch`, applied after 0012
      (`git format-patch` style like 0012, a commit message stating the why). In
      `src/unix/q2l_step.c`: add `{ "s_khz", "48" }` and `{ "s_mixahead", "0" }` to
      `q2l_capture_cvars` (saved on the first begin, forced, restored by end like the others).
      As the **last** statement of `q2l_capture_begin` call `q2l_audio_capture(1)` (it drops what
      was painted so far and puts the play position on `s_paintedtime`; anything begin itself ran
      — the queued-seek flush — must not reach the host). In `q2l_capture_end` call
      `q2l_audio_capture(0)` before the cvar restore. Declare `q2l_audio_capture` in
      `inc/client/sound/dma.h` under `__EMSCRIPTEN__` next to the 0008 hooks; guard calls with
      `#if USE_SNDDMA` like 0008 does in `q2l_step.c`. Do not edit 0001–0012. - Patch test `scripts/engine/audio-capture-patch.test.mjs`, mirroring
      `scripts/engine/capture-step-patch.test.mjs` (`fileSection`/`addedIn`/`body` helpers — copy
      the three small helpers; there is no shared module for them yet): "capture begin forces 48 kHz
      and no mix-ahead and switches the driver to capture last", "capture end switches the driver
      back". - Run `npm run engine:build` (Docker) so the artefact carries 0013. - Lane case: in `scripts/engine/test-engine.mjs` (created by story 304; its test page beside
      it) add a case `audio-capture` and, if 304 has none, `--only <case>` selecting one case.
      Boot the engine with `+set s_enable 1 +set s_driver web +set s_khz 48`, play
      `tests/engine/demos/move-fire.dm2` (fallback: the first test demo), warm up until 3
      consecutive steps render a frame (spike 286's `warmupSteps`), `q2l_capture_begin(1, 0, 0)`,
      then 300 steps of the 60 fps cadence (`round((i+1)·1000/60) − round(i·1000/60)`). After each
      step call `_q2l_audio_take` into a `_malloc`'d scratch of `0x8000` frames and require
      exactly `48·ms` frames (fails naming step, ms, expected, got); require the total to equal
      `48 × Σms` (= 240 000). Then one more `q2l_step(17)` and `take(dst, 100)` → 100, a second
      take with the full scratch → 716, a third → 0. Then `q2l_capture_end`. Prints
      `audio-capture: 300/300 steps exact, 240000 frames, split take 100+716` and exits non-zero
      on any mismatch. Prior art: `spikes/286-dma-audio-pull/app/boot.js` (capture mode). - Concept `docs/concepts/integrated-demo-player.md`: §10.1's bullet "Sound (`s_mixahead`, the
      DMA driver's capture switch) is not part of the engine's capture begin" becomes what 0013
      does; §8.4 "Capture" names the begin/end switch and `s_khz`/`s_mixahead` in the cvar table;
      add any finding from the lane run that differs.

- [x] **D3 — `engine:smoke --dump-wav` writes a debug WAV.** - Extract `wav(pcm)` from `spikes/286-dma-audio-pull/main.mjs:23-39` into
      `scripts/lib/wav.mjs` as `wavBytes(pcm: Int16Array, sampleRate: number, channels = 2):
    Buffer` (44-byte RIFF/WAVE header, S16LE); 286's `main.mjs` imports it. Test
      `scripts/lib/wav.test.mjs`: "the header declares 48 kHz stereo 16-bit and the data length
      of the samples". - `spikes/284-demo-frame-in-electron/harness.mjs`: accept `--dump-wav` (only together with
      `--capture`, else `fail(...)` like the existing `--bridge` check); pass it to the page like
      `Q2L_SPIKE_CAPTURE`. `app/boot.js`: with dump-wav, boot with
      `s_enable 1 s_driver web s_khz 48` instead of `s_enable 0`; steps follow the 60 fps cadence
      (inline formula as in D2) instead of the fixed 17 ms; after each step take all frames (loop
      `_q2l_audio_take` into a `0x8000`-frame scratch until it returns less than asked) and
      collect them. `main.mjs`: write `.engine-test/capture-<W>x<H>.wav` with `wavBytes`, print
      `wav: <path> <frames> frames, <s.sss> s` and exit non-zero unless frames = 48 × Σms.
      Without `--dump-wav` the smoke behaves exactly as before. - Run `npm run engine:smoke -- --capture 1280x720 --frames 300 --dump-wav` once and record
      its `wav:` line (5.000 s) in `## Done`.

- [x] **D4 — Integrated layer: real-time sound held during a capture; capture reads the audio.**
      Files under `src/renderer/src/modules/replays/integrated/`: - `audio-output.ts`: add `hold(held: boolean)` to `AudioOutput`. While held the context is
      suspended and `onStatus` returns before `_q2l_audio_consumed` and `fill()` (a status already
      queued in the port must not drain the capture buffer); release only clears the gate — the
      context stays suspended until the existing `pause(false)` resumes it. Tests in
      `audio-output.test.ts` (reuse its fake `AudioContext`/`AudioWorkletNode`/module): "a held
      output never takes or reports consumption, even for a status already queued", "after release
      the next status pumps again". - `integrated-session.ts`: export `holdIntegratedAudio(held: boolean)` next to
      `pauseIntegratedAudio` (`audio?.hold(held)`). - `engine-capture.ts`: add `holdAudio(held)` to `CaptureHost` (wired to
      `holdIntegratedAudio` where the host is built); `begin` holds before `_q2l_capture_begin`,
      `finish` releases after `_q2l_capture_end` (also on the refused-begin path). Add
      `takeAudio(): Int16Array` to `EngineCapture`: on first use `_malloc` a scratch of `0x8000`
      frames (4 bytes each), reused for the capture and freed in `finish`; loop
      `_q2l_audio_take(ptr, 0x8000)` until it returns fewer than asked, re-reading `module.HEAP16`
      after every take (memory growth replaces it), and return a fresh interleaved copy of exactly
      the frames taken. Tests in `engine-capture.test.ts`: "begin holds the real-time sound and the
      end releases it", "takeAudio returns everything painted since the last take, across several
      takes". - `fake-engine.ts`: while between `_q2l_capture_begin` and `_q2l_capture_end`, each
      `_q2l_step(ms)` appends exactly `48·ms` frames of its 440 Hz tone (continuing its phase) to a
      capture queue that `_q2l_audio_take(ptr, max)` drains up to `max` frames, ignoring pause and
      `consumed`; begin empties the queue. Outside a capture it behaves as today. Test in
      `fake-engine.test.ts`: "while capturing, each step yields exactly 48 frames per ms". - `docs/systems/replays-module.md` "Capture (step mode)" paragraph: begin holds the real-time
      sound, `takeAudio`, end releases.

- [x] **D5 — Export: per-step `AudioSample`s with engine-time timestamps.**
      `src/renderer/src/modules/replays/export/export-controller.ts`: - `RangeExportOptions` gets `audio: boolean`; `RangeExportDeps` gets
      `audioTrack?: (output) => { add(sample: AudioSample): Promise<void> }` (306 will supply the
      `AudioSampleSource`); `ExportMediabunny` adds `AudioSample` to its `Pick`. - `audio: false` → never call `capture.takeAudio` and never call `audioTrack`. `audio: true`
      without `audioTrack` is a programming error (throw before the save dialog). - `audio: true`: open the track after `output` is created; after the pre-roll loop call
      `capture.takeAudio()` once and drop it; in the frame loop, for every step whose frame is
      encoded (not the `ended` step) call `takeAudio()` right after the video frame is taken,
      require `pcm.length / 2 === audioFramesForStep(stepMs, AUDIO_SAMPLE_RATE)` (D1) or throw an
      `Error` naming step and counts (the existing failure path ends the export), and for a
      non-empty take `await track.add(new mb.AudioSample({ data: pcm, format: 's16',
    numberOfChannels: 2, sampleRate: 48000, timestamp: cumulativeMs / 1000 }))`, where
      `cumulativeMs` is the sum of the `stepMs` of the encoded steps before this one (0 for frame
      0); then add `stepMs`. - `useExport.ts`: pass `audio: false` (until 306). - Tests in `export-controller.test.ts`, extending its existing fake capture with a
      `takeAudio` that returns `48·ms` frames per step (and a spy): "with sound, each step becomes
      an s16 stereo 48 kHz sample stamped at the engine time so far" (also asserts `stepped ms`
      17/16/17 → stamps 0, 17 000, 33 000 µs via `Math.round(timestamp·1e6)`), "60 steps leave no
      gap between consecutive samples" (`round((t_i + frames_i/48000)·1e6) === round(t_{i+1}·1e6)`
      and total = `48 × Σms`), "with sound off, no audio is taken and no track is opened",
      "pre-roll audio never reaches the track", "a short take fails the export". - `docs/systems/replays-module.md` `export/` line: `export-controller.ts` takes the step's
      audio when asked.

## Model Hints

- D2 → deliverable-hard: a new engine patch on top of 0012 whose ordering inside
  `q2l_capture_begin` (driver capture on only after the queued-seek flush and with the forced
  cvars already applied, the original `s_khz`/`s_mixahead` restored on end) decides whether the
  first step yields exactly its own frames, and it must be rebuilt in Docker and proven in the real
  engine lane, where a wrong order passes the patch test but miscounts.
- Review: → default

## Acceptance Tests

- AC1 → engine `scripts/engine/test-engine.mjs` › case `audio-capture`
  (`npm run test:engine -- --only audio-capture`; per-step exact count, 17 → 816 / 16 → 768).
- AC2 → engine `scripts/engine/test-engine.mjs` › case `audio-capture` (300 steps, total
  `48 × Σms`).
- AC3 → unit `src/shared/replays/audio-frames.test.ts` › "a step of ms milliseconds is 48·ms frames
  at 48 kHz".
- AC4 → unit `src/shared/replays/audio-frames.test.ts` › "any rate other than 48 kHz throws".
- AC5 → unit `src/renderer/src/modules/replays/export/export-controller.test.ts` › "with sound, each
  step becomes an s16 stereo 48 kHz sample stamped at the engine time so far".
- AC6 → unit `src/renderer/src/modules/replays/export/export-controller.test.ts` › "60 steps leave
  no gap between consecutive samples"; the fake engine's per-step count by
  `src/renderer/src/modules/replays/integrated/fake-engine.test.ts` › "while capturing, each step
  yields exactly 48 frames per ms".
- AC7 → engine `scripts/engine/test-engine.mjs` › case `audio-capture` (split take 100 + 716, then
  0).
- AC8 → unit `src/renderer/src/modules/replays/integrated/audio-output.test.ts` › "a held output
  never takes or reports consumption, even for a status already queued" and
  `src/renderer/src/modules/replays/integrated/engine-capture.test.ts` › "begin holds the real-time
  sound and the end releases it".
- AC9 → unit `src/renderer/src/modules/replays/export/export-controller.test.ts` › "with sound off,
  no audio is taken and no track is opened".
- AC10 → engine command `npm run engine:smoke -- --capture 1280x720 --frames 300 --dump-wav`
  (exits non-zero unless the WAV holds 240 000 frames = 5.0 s); header shape by unit
  `scripts/lib/wav.test.mjs` › "the header declares 48 kHz stereo 16-bit and the data length of the
  samples". Manual residue: listen to `.engine-test/capture-1280x720.wav` — gapless, no clicks,
  audible shots — an ear is the only judge of audible quality.
- AC11 → unit `scripts/engine/audio-capture-patch.test.mjs` › "capture begin forces 48 kHz and no
  mix-ahead and switches the driver to capture last"; the concept update is a doc change checked by
  the story review and `npm run check:docs`.

No AC describes a user action (no export option UI before [[308]]), so no flow is added.

## Done

Per step, the engine capture now hands the export exactly 48·ms stereo frames: patch 0013 forces `s_khz 48`/`s_mixahead 0` in capture begin and switches the driver to capture last; the controller turns each take into an `AudioSample` stamped with cumulative engine time (off until 306: `useExport` passes `audio: false`).

Change type: test
Commit: 305: audio captured per step (patch 0013, audioFramesForStep, hold/takeAudio, export AudioSample, --dump-wav)

Verification (narrow gate: typecheck, lint, build green; `vitest run --changed HEAD` 33 files/465 tests; `vitest run scripts/engine scripts/lib` 182 passed). Engine lane after 0013, in order: engine:build, engine:verify, engine:smoke --bridge, spike 285, budget --parity, budget, test:engine all green (golden 58/58 equal; `audio-capture: 300/300 steps exact, 240000 frames, split take 100+716`). `engine:smoke -- --bridge` failed once on ac7 (paused-overlay) and passed on rerun (spike never calls capture begin/end; ran while vitest ran). `engine:smoke -- --capture 1280x720 --frames 300 --dump-wav`: `wav: .engine-test\capture-1280x720.wav 240000 frames, 5.000 s`. The plain capture smoke once exited -1073741819 at Electron teardown, rerun 0.
AC map: AC1/AC2/AC7 engine case `audio-capture`; AC3/AC4 `audio-frames.test.ts`; AC5/AC6/AC9 `export-controller.test.ts` (+ `fake-engine.test.ts`); AC8 `audio-output.test.ts` + `engine-capture.test.ts`; AC10 smoke run + `wav.test.mjs`; AC11 `audio-capture-patch.test.mjs`, concept §8.4/§10.1 updated.
Manual residue: listen to `.engine-test/capture-1280x720.wav` (gapless, no clicks, audible shots).
Deviations/decisions: D5 adds audio after `encodeFrame` (a failing add cannot leak the frame); the 17/16/17 stamp test starts at frame 1 since frame 0's step is the pre-roll remainder (7 ms in the fake). Finding: `s_khz` is a sound cvar; forcing another rate would queue `snd_restart` and drop capture mode, safe because session and lane boot with `s_khz 48` (in concept). The lane cannot see the order inside begin (nothing there moves `s_paintedtime` today); the patch test pins it. `--only <name>` also selects one demo. Review: PASS (default tier). Unfixed minor notes: duplicate `TAKE_FRAMES` constant in engine-capture.ts vs audio-output.ts; near-redundant "states its purpose" patch test; fake-engine/engine-capture frame-count overlap.
tiers: D 5 / hard 1 · review default · cycles 1 · agents 8
