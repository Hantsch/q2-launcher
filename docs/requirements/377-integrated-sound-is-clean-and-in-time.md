---
id: 377
title: Integrated sound is clean and in time
status: in-progress # draft -> ready -> in-progress -> done
kind: feature
prototypes: none
created: 2026-12-12
---

## Requirement

The integrated player's sound is not distorted and not late: loud scenes do not clip and cut
frequencies, and a shot is heard when it is seen.

Context:

- User feedback, 2026-12-12: "sounds clipped like it is too loud and some frequencies get cut
  off, also slightly delayed sometimes".
- Audio path: engine software mixer → `audio-ring.ts` → `audio-worklet.ts` / `audio-output.ts`.
  Likely suspects: no headroom / hard clipping in the mix or the int16→float conversion, a sample
  rate mismatch with resampling, ring-buffer latency growing on underruns.
- Related: 307 (export A/V sync, blocked on TD-104) — this story is about live playback.

## Acceptance Criteria

- [ ] **AC1** — For a fixed loud test demo segment, the output buffer has no run of samples at full
      scale (no hard clipping).
- [ ] **AC2** — The output sample rate equals the audio context's rate, or the resampler passes a
      sine sweep test without aliasing above a named threshold.
- [ ] **AC3** — The ring buffer's latency stays below a named bound (e.g. 100 ms) for a 5-minute
      playback, including after a pause/resume and a seek.
- [ ] **AC4** — Volume 100 % is no louder than the installation's engine at the same `s_volume`
      (named tolerance).
- [ ] **AC5** — Manual residue expected: listening to a real demo — does it sound clean and in time?

## Open Questions

## Decisions (Sprint)

- **(User)** Blocker (Docker / shareware data): install and resume — Docker Desktop and Node 24.22.1 installed, shareware data cached on 2026-12-13 (A012).

- Cause of the clipping: the session mixes at `s_volume 1` and the slider is a gain applied after the engine's int16 clip (`Q_clip_int16` in Q2PRO's `TransferPaintBuffer`), so loud scenes clip inside the engine whatever the slider says; the fix moves headroom into the engine mix, because a gain after the clip cannot undo it.
- Headroom: the session mixes at `s_volume 0.25` (−12 dB), the launcher restores ×4 in float and a stereo-linked peak limiter (instant attack, ~50 ms release, ceiling 0.97) keeps the result below full scale; 12 dB leaves ~84 dB of int16 range, far above Q2's 8/16-bit 22 kHz assets.
- AC1 "no run at full scale" means no two consecutive output samples with |x| ≥ 32767/32768; the "fixed loud segment" is `move-fire.dm2`'s fire window 85–110 plus up to four loud shareware sounds started in the same frame, chosen so the unmodified `s_volume 1` mix does clip (checked as a precondition, so the test cannot pass on a quiet stimulus).
- AC2 holds by its first clause: the mixer runs at `s_khz 48` and the context at 48000, both taken from `AUDIO_SAMPLE_RATE` (`src/shared/replays/audio-frames.ts`); the export and its goldens are pinned to 48 kHz, so moving to 44.1 kHz is out of scope.
- No change to Q2PRO's point-sampling sfx resampler (22050 → 48000) in this story: AC2 is met without it and an engine patch would reach the export goldens; if the AC5 listen still hears harshness, it becomes a follow-up story (linear interpolation in `DMA_UploadSfx`).
- Story 372 applies the installation's `.cfg` files: the session's sound cvars (`s_enable`, `s_driver`, `s_khz`, `s_volume`, `s_mixahead`) always win over them, because each one is a precondition of AC1–AC4.
- AC3 latency is the paint lead, `s_paintedtime − consumed frames` (the ring is a subset of it, since the pump never takes past `s_paintedtime`); the bound is 100 ms (4800 frames), reached by `s_mixahead 0.07` (Q2PRO's default 0.1 alone is ~107 ms with the 512-frame status cadence) while keeping ~70 ms against frame hitches.
- A seek flushes the worklet ring and counts the dropped frames as consumed: otherwise pre-seek sound plays after the jump, and uncounted frames would hold `posted − consumed` above the fill target and silence the output for good.
- AC3's "5-minute playback" is a simulated clock in a unit test (frames counted, no wall clock), per the rule that load and speed are proven by cost; the real engine's lead is checked in the engine lane over `move-fire.dm2` with a pause and a seek.
- AC4's "installation's engine at the same `s_volume`" is read as the same id-derived DMA mix at `s_volume = slider/100` without headroom (the native engine's audio cannot be captured in a test); tolerance: RMS within ±0.5 dB on a segment that does not clip, and the peak never above it.
- The export takes its sound from the same engine instance, so it gets the same ×4 restore and limiter in `engine-capture.ts` `takeAudio()`; without it every export would turn 12 dB quieter.

## Plan

Three causes, three fixes, one shared helper; no engine patch.

1. **Clipping (AC1, AC4).** The engine clips its int16 mix at `s_volume 1` before the slider gain
   ever applies. The session mixes at `s_volume 0.25`; the launcher restores ×4 in float and runs a
   stereo-linked peak limiter (new pure helper `src/shared/replays/audio-limiter.ts`) — in the live
   pump (`audio-output.ts` `fill()`) and in the export's `takeAudio()` (`engine-capture.ts`), so
   both keep today's level without the hard clip. The slider gain stays in the worklet.
2. **Rate (AC2).** Already equal (48 kHz both); `s_khz` and the context rate are derived from
   `AUDIO_SAMPLE_RATE`, and the session's sound cvars win over the installation's config (372).
3. **Latency (AC3).** `s_mixahead 0.07` caps the paint lead under 100 ms; a seek flushes the
   worklet ring (dropped frames count as consumed); `stats()` exposes the queued frames and the
   flush count for the fixture flow.
4. **Proof.** Unit tests for limiter, level and a simulated 5-minute pump; the engine lane
   (`npm run test:engine`, part of `verify:release`) runs the real mixer on a loud segment and
   measures the real paint lead; the existing integrated flow walks pause, resume and seek.

Order: D1 → D2 → D3 → D4 → D5 (D5 only needs D1 and D2's cvars).
Docs: `docs/systems/replays-module.md` (D3) and `CHANGELOG.md` `### Fixed` (D3).

## Deliverables

- **D1 — Headroom limiter (shared, pure).** New `src/shared/replays/audio-limiter.ts`: export
  `HEADROOM_VOLUME = 0.25` and a class `HeadroomLimiter` with
  `process(s16: Int16Array, outLeft: Float32Array, outRight: Float32Array): void` (interleaved
  stereo int16 → planar float: `x / 32768 / HEADROOM_VOLUME`, then a stereo-linked peak limiter:
  per frame `target = min(1, CEILING / max(|L|, |R|))`, `env = target` when lower (instant attack),
  else `env += (1 − env) · releaseCoef` with a ~50 ms release at `AUDIO_SAMPLE_RATE`; output `x ·
env`; `CEILING = 0.97`) and `processInt16(s16: Int16Array): Int16Array` (same chain, back to
  interleaved int16, rounded, for the export). State (the envelope) carries across calls; no node,
  no DOM. Test in `src/shared/replays/audio-limiter.test.ts` › "an overdriven signal leaves no run
  of full-scale samples" (a sine at 4× full scale after restore: no two consecutive samples at
  |x| ≥ 32767/32768, none above `CEILING`); a signal below `CEILING` after restore passes unchanged (±1 LSB) — the level
  parity of AC4; the envelope recovers to 1 within the release after a peak.
- **D2 — Live output mixes with headroom at the context's rate.** Files:
  `src/renderer/src/modules/replays/integrated/integrated-session.ts` (`SESSION_CVARS`:
  `s_volume` → `String(HEADROOM_VOLUME)`, add `['s_mixahead', '0.07']`, `s_khz` →
  `String(AUDIO_SAMPLE_RATE / 1000)`), `audio-output.ts` (default context
  `new AudioContext({ sampleRate: AUDIO_SAMPLE_RATE })`; `fill()` converts each take through one
  `HeadroomLimiter` per output instead of `/ 32768`), `fake-engine.ts` (its tones at amplitude
  2000 so the restored fixture tone stays below the ceiling), and the config filter story 372 added
  (find it from `SESSION_CVARS` / the `.cfg` apply step in the renderer `integrated-session.ts` or
  `src/main/modules/replays/`): `s_enable`, `s_driver`, `s_khz`, `s_volume`, `s_mixahead` from an
  installation `.cfg` never apply — drop them in the filter, or send `SESSION_CVARS` after the
  config, whichever the 372 code makes the single place. Update the expected session-cvar list in
  `scripts/flows/replays-play-integrated.mjs` (step "the engine got the manifest under /q2, …").
  Tests: `audio-output.test.ts` › "the output context runs at the engine's mixing rate" (context
  rate equals `s_khz · 1000` from `SESSION_CVARS`) and › "volume 100 % plays at the engine's own
  s_volume level" (an int16 take at `HEADROOM_VOLUME` comes out equal to the same mix at
  `s_volume 1`, ±1 LSB, below the ceiling); `integrated-session.test.ts` › "an installation config
  cannot change the session's sound cvars" (a cfg with `s_khz 22`, `s_volume 1`,
  `s_mixahead 0.3` leaves the session values in effect).
- **D3 — The export keeps its level.** File:
  `src/renderer/src/modules/replays/integrated/engine-capture.ts` — `takeAudio()` passes the
  drained frames through one `HeadroomLimiter.processInt16` per capture (created at begin,
  dropped at end) before returning them. Test in `engine-capture.test.ts` › "a capture's sound
  comes back at the s_volume 1 level without clipping" (a take at `HEADROOM_VOLUME` equals the
  4× level; an overdriven take has no full-scale run). Docs: `docs/systems/replays-module.md`
  (Integrated mode paragraph: the session mixes with 12 dB headroom, restored and limited in the
  live output and in `takeAudio`; `s_mixahead 0.07`; a seek flushes the queued sound; the session's
  sound cvars win over the installation's config) and one `CHANGELOG.md` line under `## Unreleased`
  › `### Fixed`: "Integrated player sound no longer clips in loud scenes and stays in time."
- **D4 — Sound stays in time across pause, resume and seek.** Files: `audio-ring.ts`
  (`flush(): number` drops every queued block and adds the dropped frames to `consumed`, keeps
  `primed`), `audio-worklet.ts` (message `{ type: 'flush' }` → `ring.flush()`, then a status
  post at once), `audio-output.ts` (`flush()` on `AudioOutput`: posts the flush, sets `postedFrames`
  to the consumed count the next status reports; `stats()` gains `queuedFrames` = posted − consumed
  and `flushes`), `integrated-session.ts` (`flushIntegratedAudio()`), `integrated-player.ts` (call
  it after every `_q2l_seek` at lines ~249 and ~341–352). Test: new
  `src/renderer/src/modules/replays/integrated/audio-latency.test.ts` › "five minutes of playback
  with a pause and a seek keep the sound under 100 ms behind" — a simulated clock drives the real
  `createAudioOutput` pump and an `AudioRing` (worklet stand-in posting status every 4 quanta) with
  a model engine that paints to `consumed + s_mixahead · rate` on frames of jittered 10–40 ms
  (seeded), pauses 10 s at 2:00 and seeks at 3:00; asserts paint position − consumed ≤ 4800 frames
  at every quantum after the first second, no stall (consumed keeps growing after the flush), and
  no pre-seek frame played after the seek. `audio-ring.test.ts` › "a flush drops the queue and
  counts it as played"; `integrated-player.test.ts` › "a seek flushes the queued sound". Flow step
  in `scripts/flows/replays-play-integrated.mjs`, after the volume step: "after pause, resume and a
  seek the sound stays in time" — pause and resume through the timeline, seek through the seek
  bar, then `__q2lAudio.flushes ≥ 1`, `queuedFrames ≤ 4800` and `consumedFrames` still growing.
- **D5 — The real mixer proves it (engine lane).** Files: `scripts/engine/page/audio-capture.js`
  (and `audio-capture-main.mjs` only if its config needs new fields), bundling
  `src/shared/replays/audio-limiter.ts` the way the av-sync case bundles `onset.ts`; add the checks
  to the existing `audio-capture` case (no new launch). With the session's sound cvars
  (`s_khz 48`, `s_mixahead 0.07`): (a) **loud segment**, check "a loud segment has no full-scale run at the session's headroom" — `move-fire.dm2` fire window 85–110 plus
  up to four loud shareware sounds started in one frame (`play` of explosion/weapon sounds the
  shareware `pak0` has), captured once at `s_volume 1` and once at `HEADROOM_VOLUME`: precondition
  the `s_volume 1` capture has a full-scale run (else fail "stimulus not loud"); the
  `HEADROOM_VOLUME` capture has no int16 full-scale run, and after `HeadroomLimiter` no two
  consecutive samples at |x| ≥ 32767/32768; (b) **level**, check "the restored mix matches the s_volume 1 mix within 0.5 dB" — on a quiet window (walk, frames
  200–240) RMS of the restored headroom capture within ±0.5 dB of the `s_volume 1` capture, peak
  never above; (c) **lead**, check "the engine paints at most 100 ms ahead of the play position" — out of capture, stepping 16 ms frames while reporting consumption
  through `_q2l_audio_consumed` at 768 frames per step and draining with `_q2l_audio_take`, the
  painted-minus-consumed lead stays ≤ 4800 frames through the demo, including a 2 s `pause` and an
  absolute `_q2l_seek`. Update the case description at the head of
  `scripts/engine/test-engine.mjs`.

## Model Hints

- D4 → deliverable-hard: the flush crosses three counters that must stay in step — the worklet's
  `consumed`, the pump's `postedFrames` and the engine's play position set by
  `q2l_audio_consumed` — and a dropped frame not counted as consumed leaves `posted − consumed`
  above the fill target, so the output goes silent for good after the first seek.
- Review: → default

## Acceptance Tests

- AC1 → unit `src/shared/replays/audio-limiter.test.ts` › "an overdriven signal leaves no run of full-scale samples" (D1); engine `scripts/engine/page/audio-capture.js` (`npm run test:engine -- --only audio-capture`) › "a loud segment has no full-scale run at the session's headroom" (D5)
- AC2 → unit `src/renderer/src/modules/replays/integrated/audio-output.test.ts` › "the output context runs at the engine's mixing rate" (D2); unit `src/renderer/src/modules/replays/integrated/integrated-session.test.ts` › "an installation config cannot change the session's sound cvars" (D2)
- AC3 → unit `src/renderer/src/modules/replays/integrated/audio-latency.test.ts` › "five minutes of playback with a pause and a seek keep the sound under 100 ms behind" (D4); engine `scripts/engine/page/audio-capture.js` › "the engine paints at most 100 ms ahead of the play position" (D5); e2e `scripts/flows/replays-play-integrated.mjs` › "after pause, resume and a seek the sound stays in time" (D4)
- AC4 → unit `src/renderer/src/modules/replays/integrated/audio-output.test.ts` › "volume 100 % plays at the engine's own s_volume level" (D2); unit `src/renderer/src/modules/replays/integrated/engine-capture.test.ts` › "a capture's sound comes back at the s_volume 1 level without clipping" (D3); engine `scripts/engine/page/audio-capture.js` › "the restored mix matches the s_volume 1 mix within 0.5 dB" (D5)
- AC5 → manual residue: whether a real demo sounds clean and in time is a listening judgement that needs speakers and a listener; its measurable parts are AC1–AC4.

## Done

### Blocker (build, sprint S50)

Status stays `in-progress`. D1–D4 are implemented and green (unit tests for the integrated and shared replays folders, typecheck, and the `replays-play-integrated` flow including the new seek step). D5 (engine-lane checks for AC1, AC3 and AC4 against the real mixer) is not delivered: the `audio-capture` case needs the shareware data (`maps/demo1.bsp`), the cache `%LOCALAPPDATA%\q2l-engine-test` is missing, `D:/q2chrix` is a retail install without `demo1.bsp`, and `npm run engine:data` would download it (needs the user's approval; Docker is not needed for it). The checks were written once but could not run, so that code was reverted rather than left unverified. To finish: approve `npm run engine:data`, then redo D5 and run `npm run test:engine -- --only audio-capture`, then verify (step 5), review (step 6) and the Done section. Not yet run: full verify gate, clean-agent review, `lint` (red on `scripts/engine/golden.test.mjs:255` erasing-op, untouched by this story).

### Blocker (build, sprint S51 resume)

Status stays `in-progress`. D5 is in the tree (`scripts/engine/page/audio-capture.js`, `audio-capture-main.mjs`, `test-engine.mjs`; limiter bundled for the page) and `npm run test:engine -- --only audio-capture` ran on the real mixer with the shareware data. Measured: loud segment green (s_volume 1 has a 234-frame full-scale run, the headroom capture 0, after `HeadroomLimiter` 0); lead green (max 2592 frames, limit 4800, constant through a 2 s pause and an absolute seek); level RMS delta -0.018 dB, green. Red: the level check's "peak never above" sub-assertion (restored 0.2366 vs s_volume 1 0.2256).
Cause: two rewound s_volume 1 passes over the same window already differ in 65644 of 65664 samples and ~13% in peak, because the mixer state after `_q2l_seek` + capture_begin is not sample-deterministic; RMS stays within 0.02 dB. The peak rule therefore cannot hold between separate passes without either making the passes sample-aligned (engine investigation) or loosening the rule to a peak tolerance (about 1.5 dB) - the latter changes the criterion text and was not done unattended.
Also found: `_q2l_set_volume` (engine patch 0011, Cvar_Set FROM_CODE) never reaches the mixer because `change_string_value` skips the `changed` callback; the session sets `s_volume` through `+set` at launch and is unaffected, but a runtime volume change through that export would do nothing. The test uses the console command `s_volume X`.
The `audio-capture` case is opt-in (`npm run test:engine -- --only audio-capture`), not in the default `test:engine` run, until A025 is decided.
To finish: decide peak tolerance vs deterministic passes, then verify (step 5), review (step 6), Done section. Not run: full verify gate, review, lint.
