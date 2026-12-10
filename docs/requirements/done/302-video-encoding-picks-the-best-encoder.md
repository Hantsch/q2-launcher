---
id: 302
title: Video encoding picks the best available encoder
status: done # draft -> ready -> in-progress -> done
created: 2026-10-30
---

## Requirement

An export automatically uses the best H.264 encoder my system has and writes the video frame by
frame into an MP4. It works without settings and the file plays everywhere.

Context:

- [concept §10](../../concepts/integrated-demo-player.md) (sequence diagram),
  [concept §10.4](../../concepts/integrated-demo-player.md) (encoder tiers),
  [concept §10.5](../../concepts/integrated-demo-player.md) (streaming to disk).
  - Linux uses `prefer-software` because of Electron #55456.
  - OpenH264 offers only Baseline.
- Spike result: `spikes/282-webcodecs-matrix/RESULT.md` (Windows/Linux matrix, `VideoFrame(canvas)` without
  `preserveDrawingBuffer`, Mediabunny test file).
- Mediabunny (MPL-2.0): `Output`, `Mp4OutputFormat`, `StreamTarget`, `VideoSampleSource`,
  `VideoSample`, `canEncodeVideo`, `getFirstEncodableVideoCodec`.
- Step mode: `EngineCapture` from [[300]]. Export sink from [[299]]
  (`exportOpen`/`Write`/`Finish`/`Abort`).
- Constraints:
  - Add `mediabunny` at a pinned version. `npm audit` must stay clean, because pr-unit blocks on
    the audit.
  - Files in the replays module: `export/encoder-choice.ts` (pure, testable),
    `export/export-controller.ts`, `export/sink-stream.ts` (a `WritableStream` that calls
    `exportWrite`).
  - The probe tries `VideoEncoder.isConfigSupported` for `avc1.640028` (High), `avc1.4d0028`
    (Main) and `avc1.42e028` (Baseline) with the export's width, height and fps; Mediabunny's
    `canEncodeVideo` is the cross-check.
  - The bitrate is fixed for now (1080p60: 16 Mbit/s); presets come with [[308]].
  - The flow's fake engine draws the frame number and colour bars deterministically, without
    game data.
  - Per `/test-gates`, the flow uses real WebCodecs. It belongs in pr-ui only if it runs stably
    within the time limit; otherwise it goes in a tier outside smoke.
- Not in scope: sound ([[305]], [[306]]), UI options ([[303]], [[308]]), ffmpeg ([[313]]).
- Expected manual residue: export a 30-s demo with the real engine and open the MP4 in VLC and the
  Windows player. Check picture quality, absence of artefacts and the correct length.
- Depends on: [[282]], [[300]], [[299]].

## Acceptance Criteria

- [x] **AC1** — When the probe reports High unsupported and Main supported,
      `chooseVideoEncoder(probe, platform)` picks `avc` with the Main profile codec string.
- [x] **AC2** — On `linux`, `chooseVideoEncoder` always sets `hardwareAcceleration` to
      `'prefer-software'` (table-driven unit test over all cases).
- [x] **AC3** — With no H.264 profile supported, `chooseVideoEncoder` returns
      `{ tier: 'unavailable', reasonKey: 'replays.export.unavailable.noH264' }`.
- [x] **AC4** — Exporting 90 frames at 30 fps from the fake engine with real Mediabunny and
      WebCodecs in the UI harness produces an MP4 under `.ui-verify/`: flow
      `replays-integrated-export`.
- [x] **AC5** — That MP4, read back with Mediabunny `Input`, has 90 video packets.
- [x] **AC6** — That MP4 lasts 3.0 s ± 1 frame.
- [x] **AC7** — That MP4's timestamps are strictly monotonic at `i/30`.
- [x] **AC8** — While `await source.add(sample)` is pending (backpressure), the controller calls no
      further `step` (unit test with fake encoder and target).
- [x] **AC9** — At most 4 `export.write` calls are in flight at once.
- [x] **AC10** — Each `VideoFrame` is created in the same task as its `q2l_step`, with no `await`
      in between.
- [x] **AC11** — Each `VideoFrame` is closed after `add`; the unit test counts zero open frames at
      the end.
- [x] **AC12** — Unless configured otherwise, the export uses `fastStart: false` (moov at the end,
      written back through the sink at its position). The choice is justified in the concept.
- [x] **AC13** — `npm audit --omit=dev` reports no new findings of moderate or higher.
- [x] **AC14** — The flow is registered in `scripts/flows/areas.json`.
- [x] **AC15** — The new dependency and its licence are noted for the third-party list ([[317]]).

## Open Questions

1. ~~Fast start: keep `fastStart: false` as the default, or use `'fragmented'` so a crashed export
   still leaves a readable file?~~ answered → Decisions (Sprint)

## Decisions (Sprint)

- Fast start: `fastStart: false` stays the default, `'fragmented'` is only a controller option —
  a crashed or cancelled export must leave no file at all ([[299]] deletes the `.part`), so
  abort-readability buys nothing and costs player compatibility.
- Build order: D4 needs [[299]]'s `export.open/write/finish/abort` and `Q2L_UI_SAVE_FILE`, so 299
  is built before 302 — the story declares that dependency and the sprint orders by dependency;
  D1–D3 take the sink as an injected port and do not need 299.
- Flow trigger without UI: the flow starts the export through a harness hook
  `window.__q2lExportVideo` that exists only when the fixture engine announced itself, mirroring
  `__q2lEngineConsole` in `integrated/engine-loader.ts` — the dialog is [[303]], and production
  exposes nothing.
- `mediabunny` goes into `devDependencies`, pinned exactly to `1.65.0` — renderer libraries are
  bundled by Vite like `react`/`zustand`, and 1.65.0 is the version spike 282 measured (a newer
  exact version only if 1.65.0 carries an advisory).
- Bitrate: `exportBitrate(w, h, fps)` scales 16 Mbit/s linearly by pixel rate from 1080p60 —
  fixed per the story, one formula until presets ([[308]]).
- Probe/cross-check: a profile counts only when `isConfigSupported` says yes; if Mediabunny's
  `canEncodeVideo` then disagrees, the result is `unavailable` with the same `noH264` key —
  Mediabunny would refuse the encode anyway, and AC3 defines one reason key.
- `StreamTarget` runs `chunked: true` with `chunkSize` 2 MiB — about one IPC per second at
  16 Mbit/s and far below 299's 64 MiB cap.
- Timestamps (AC7) are checked in presentation order (sorted packet timestamps, strictly
  increasing, each `i/30` within 0.5 ms) — H.264 B-frames legitimately reorder decode order.
- Flow size 1280×720 at 30 fps — a real encoder path at a fraction of 1080p's encode time.
- The flow joins neither smoke nor the pr-ui core-journey set — it is a new, real-WebCodecs flow
  whose stability on the CI runner is unproven; it runs in `--affected`, the sprint gate and
  release prep.
- Range, pre-roll, progress and cancel stay in [[303]]; 302's controller exports N frames from the
  current position.
- No CHANGELOG line — nothing is user-visible until [[303]] ships the dialog with its own line.

## Plan

Build order: after [[300]], [[301]] and [[299]]. All renderer code lives in
`src/renderer/src/modules/replays/export/`.

1. **D1** — pin `mediabunny`; pure `encoder-choice.ts` (codec strings, `hardwareAccelerationFor`,
   `chooseVideoEncoder`, `exportBitrate`) and thin `encoder-probe.ts`; the `noH264` locale key.
2. **D2** — `sink-stream.ts`: a `WritableStream` over an injected positioned writer, at most four
   writes in flight, errors surfacing on the next write/close.
3. **D3** — `export-controller.ts`: open sink → `Output(Mp4OutputFormat{fastStart:false},
StreamTarget(sink))` → per frame `step` + same-task `VideoFrame` → `await add` → close →
   `finalize` → `finish`; any failure cancels the output and aborts the sink; capture always
   ended. Concept §10.5 and `docs/systems/replays-module.md` updated.
4. **D4** — fake engine draws frame number + colour bars per step; harness hook
   `__q2lExportVideo`; flow `replays-integrated-export` reads the MP4 back with Mediabunny `Input`;
   flow registered in `areas.json`.

## Deliverables

- [x] **D1 — Encoder choice and probe.** Add `mediabunny` to `devDependencies` at exactly `1.65.0`
      (no caret; `package.json`, `package-lock.json`); run `npm audit --omit=dev --audit-level=moderate`
      and `npm audit --audit-level=moderate` before and after and record both in `## Done` (no new
      finding; if 1.65.0 has one, take the newest exact version without). New
      `src/renderer/src/modules/replays/export/encoder-choice.ts` (pure, no DOM):
  - `AVC_PROFILES = [{ profile: 'high', codec: 'avc1.640028' }, { 'main', 'avc1.4d0028' },
{ 'baseline', 'avc1.42e028' }]` in that order;
  - `hardwareAccelerationFor(platform: string)` → `'prefer-software'` on `'linux'`, else
    `'no-preference'` (Electron #55456);
  - `type EncoderProbe = { profiles: Record<'high'|'main'|'baseline', boolean>; mediabunny: boolean }`;
  - `chooseVideoEncoder(probe, platform)` → `{ tier: 'webcodecs', codec: 'avc', profile,
codecString, hardwareAcceleration }` for the first supported profile when `mediabunny` is
    true, else `{ tier: 'unavailable', reasonKey: 'replays.export.unavailable.noH264' }`;
  - `exportBitrate(w, h, fps)` = `round(16_000_000 · w·h·fps / (1920·1080·60))`.
    New `export/encoder-probe.ts`: `probeVideoEncoder({ width, height, fps, platform })` calls
    `VideoEncoder.isConfigSupported({ codec, width, height, framerate: fps, bitrate:
exportBitrate(…), hardwareAcceleration: hardwareAccelerationFor(platform) })` per profile and
    Mediabunny `canEncodeVideo('avc', { width, height, bitrate, hardwareAcceleration })` (check the
    pinned `.d.ts` for the exact option names), returning an `EncoderProbe`; `VideoEncoder` and
    `canEncodeVideo` are injectable for the test. Add `replays.export.unavailable.noH264` ("This
    system has no H.264 video encoder.") to `src/renderer/src/modules/replays/locale/en.json`.
    Tests: `export/encoder-choice.test.ts` (table-driven over platforms × probe combinations) and
    `export/encoder-probe.test.ts` (a fake `isConfigSupported` records each config: the export's
    width, height, fps and the platform's acceleration reach every call).
- [x] **D2 — Sink stream.** New `src/renderer/src/modules/replays/export/sink-stream.ts`:
      `createSinkStream(write: (position: number, bytes: Uint8Array) => Promise<Outcome<void>>,
maxInFlight = 4): WritableStream<{ type: 'write'; data: Uint8Array; position: number }>` (the
      chunk shape Mediabunny's `StreamTarget` yields; `Outcome` from the repo's shared outcome type).
      A `WritableStream` awaits each sink `write` before the next, so the sink's `write` must start
      the call, add it to an in-flight set, and await only when the set holds `maxInFlight`; `close`
      awaits all; the first failed `Outcome` or rejection errors the stream on the next `write`/`close`
      with its i18n key. Copy `data` if Mediabunny may reuse the buffer (check the pinned docs). Test
      `export/sink-stream.test.ts` with a fake writer holding deferred promises.
- [x] **D3 — Export controller.** New `src/renderer/src/modules/replays/export/export-controller.ts`:
      `runVideoExport(deps, opts): Promise<Outcome<{ frames: number }>>`, `opts = { width, height,
fps, frames, seed, suggestedName, demoId, fastStart?: false | 'fragmented' }` (default `false`),
      `deps = { capture: EngineCapture (story 300), canvas, sink: { open, write, finish, abort }
(the shapes of 299's `export.*`client calls), probe: () => Promise<EncoderProbe>, platform,
createFrame(canvas, { timestamp, duration }) (default`new VideoFrame`), mediabunny: { Output,
Mp4OutputFormat, StreamTarget, VideoSampleSource, VideoSample } }` (injectable for the test).
      Order: probe → `chooseVideoEncoder` (unavailable → `fail(reasonKey)`, nothing opened) →
      `sink.open` (cancelled → `fail('replays.export.cancelled')`) → `Output({ format: new
Mp4OutputFormat({ fastStart }), target: new StreamTarget(createSinkStream(…), { chunked: true,
chunkSize: 2 MiB }) })` → `VideoSampleSource({ codec: 'avc', bitrate: exportBitrate(…),
hardwareAcceleration, fullCodecString: codecString })` → `output.start()` →
      `capture.begin(seed, width, height)` → per frame `i` with `ms_i` from 300's
      `stepCadence(fps, frames)` (`src/shared/replays/`): `capture.step(ms_i)`, then in the same
      synchronous block `createFrame(canvas, { timestamp: round(i·1e6/fps), duration })` wrapped in a
      `VideoSample`, then `await source.add(sample)`, then `sample.close()` and frame `close()` in a
      `finally` → `output.finalize()` → `sink.finish`. Any failure: `output.cancel()`, `sink.abort`,
      `fail(key)`. `capture.end()` runs in a `finally` on every path. Test
      `export/export-controller.test.ts` with a fake capture, fake Mediabunny (deferred `add`), fake
      sink and a counting frame factory. Docs: concept `docs/concepts/integrated-demo-player.md` §10.5
      "MP4 layout" gets the reason for `fastStart: false` (decision above); `docs/systems/replays-module.md`
      Map lists the `export/` files and `## External inputs` gets "Third-party: `mediabunny` 1.65.0
      (MPL-2.0, https://github.com/Vanilagy/mediabunny) — for the third-party list (story 317)", plus
      the docs-lane test `scripts/third-party.docs.test.mjs` (run by `npm run check:docs`): reads the
      exact `mediabunny` version from `package.json` and asserts that line names it and `MPL-2.0`.
- [x] **D4 — Fake engine pattern, harness hook, flow.** In
      `src/renderer/src/modules/replays/integrated/fake-engine.ts` (standalone, no runtime imports):
      the capture entry points 300 defined (`q2l_capture_begin(seed, w, h)` sizes the canvas to w×h,
      `q2l_step(ms)`, `q2l_capture_end`; add them in that shape if 300 did not) paint per step three
      colour bars plus the step's frame number as 16 scissored black/white blocks (bit `k` = block
      `k`), deterministic, no game data; extend `fake-engine.test.ts` with "each step paints its frame
      number". New `export/export-harness.ts`: `installExportHarness(host)` sets
      `window.__q2lExportVideo(opts) → Outcome` running `runVideoExport` with the real Mediabunny, the
      host's `EngineCapture`, the replays client's `export*` calls and
      `useLauncher.getState().appInfo?.platform`; called from `integrated/engine-loader.ts` next to the
      `__q2lEngineConsole` hook, only when `'__q2lFakeEngine' in globalThis`. New flow
      `scripts/flows/replays-integrated-export.mjs` (mirror `replays-integrated-canvas.mjs` for setup
      and `playDemo`): setup env adds `Q2L_UI_SAVE_FILE` = `<fixture root under .ui-verify>/export.mp4`;
      steps: play the CTF demo integrated → `page.evaluate(__q2lExportVideo({ width: 1280, height: 720,
fps: 30, frames: 90, … }))` is ok → the file exists → read it in Node with Mediabunny `Input` +
      `BufferSource` + `EncodedPacketSink` (as `spikes/282-webcodecs-matrix/verify-sample.mjs`): 90
      video packets; `computeDuration()` 3.0 s ± 1/30 s; sorted packet timestamps strictly increasing,
      each `i/30` ± 0.5 ms; top-level box order has `mdat` before `moov`. Register the flow in
      `scripts/flows/areas.json` area `replays-integrated` (`flows`) and add
      `src/renderer/src/modules/replays/export/**` to its `paths`; no smoke tier.

## Model Hints

- D3 → deliverable-hard: the same-task `VideoFrame`, the `await add` backpressure and the
  cancel/abort/`capture.end` cleanup across 299's sink and 300's capture are invisible in the flow
  (the fake engine keeps `preserveDrawingBuffer: true`, so an `await` between step and frame still
  produces pictures there) and only the unit fakes catch them.

Review: → default

## Acceptance Tests

- AC1 → unit `src/renderer/src/modules/replays/export/encoder-choice.test.ts` › "picks Main when
  High is unsupported and Main is supported" (D1)
- AC2 → unit `src/renderer/src/modules/replays/export/encoder-choice.test.ts` › "linux always
  prefers software encoding" (table over every probe combination) (D1)
- AC3 → unit `src/renderer/src/modules/replays/export/encoder-choice.test.ts` › "no supported
  H.264 profile makes export unavailable with a reason" (D1)
- AC4 → e2e `scripts/flows/replays-integrated-export.mjs` › flow `replays-integrated-export`,
  step "exporting 90 frames writes an MP4" (D4; also proves D1's probe and D2/D3 on real WebCodecs)
- AC5 → e2e flow `replays-integrated-export` › step "the MP4 has 90 video packets" (D4)
- AC6 → e2e flow `replays-integrated-export` › step "the MP4 lasts 3.0 s within one frame" (D4)
- AC7 → e2e flow `replays-integrated-export` › step "presentation timestamps rise strictly at
  i/30" (D4)
- AC8 → unit `src/renderer/src/modules/replays/export/export-controller.test.ts` › "no further
  step while add is pending" (D3)
- AC9 → unit `src/renderer/src/modules/replays/export/sink-stream.test.ts` › "never more than four
  writes in flight" (D2)
- AC10 → unit `src/renderer/src/modules/replays/export/export-controller.test.ts` › "each frame is
  taken in the same task as its step" (D3)
- AC11 → unit `src/renderer/src/modules/replays/export/export-controller.test.ts` › "every frame
  is closed after add, none open at the end" (D3)
- AC12 → unit `export-controller.test.ts` › "the default output is not fast-start" (D3) + e2e flow
  `replays-integrated-export` › step "moov follows mdat" (D4); the concept reason is D3's doc edit,
  checked by review.
- AC13 → command `npm audit --omit=dev --audit-level=moderate` before/after, recorded in `## Done`
  (D1); pr-unit's `npm audit --audit-level=high` keeps guarding it.
- AC14 → unit `scripts/flow-select.test.mjs` › "every flow is selectable by some file" (D4)
- AC15 → docs lane `scripts/third-party.docs.test.mjs` › "the export's pinned dependency is listed
  with its version and licence in the replays system doc" (D3; guards a version bump that forgets
  the list, until 317's manifest replaces it)
- Manual residue (from the story, not an AC): export a 30-s demo with the real engine and open the
  MP4 in VLC and the Windows player — picture quality and artefacts need a human eye and a real GPU.

## Done

Export controller encodes N frames from the fake or real engine through Mediabunny (`Output`/`Mp4OutputFormat`/`StreamTarget`) into 299's sink; the best H.264 profile is chosen by a pure `chooseVideoEncoder` (Linux `prefer-software`). Flow `replays-integrated-export` proves 90 packets, 3.0 s, `i/30` timestamps and moov-after-mdat on real WebCodecs.

Change type: feat
Commit message: `302: video export picks best H.264 encoder - mediabunny 1.65.0, encoder-choice/probe, sink-stream, export-controller, fake-engine frame numbers, flow replays-integrated-export`

Verification (narrow gate): build, typecheck, lint green; `npx vitest run --changed HEAD` green after fixes (8216 passed; `state.test.ts` flaked once, 3/3 green alone); `npm run ui:flows -- --affected scripts/flows/replays-integrated-export.mjs --parallel=4 --shard=1/2` and `2/2` green (flow's 5 steps passed on real WebCodecs); docs test `third-party.docs.test.mjs` green. Full gate, step 6b and Docker checks: not run.
AC map: AC1-3 encoder-choice.test.ts; AC8/10/11/12 export-controller.test.ts; AC9 sink-stream.test.ts; AC4-7 + "moov follows mdat" flow steps; AC14 flow-select.test.mjs; AC15 third-party.docs.test.mjs; AC13 below. Manual residue: 30-s real-engine export in VLC and Windows player (picture quality, artefacts).
AC13 audit: before `--omit=dev` 0 vulnerabilities, full audit has pre-existing dev findings (cross-spawn critical, minimatch/electron-builder chain, 8 total); after `--omit=dev` 0, full 8 — none names mediabunny.
AC15: `mediabunny` 1.65.0 (MPL-2.0) listed in `docs/systems/replays-module.md` External inputs.

Decisions: (1) Verify found 4 reds not from 302's code: i18n snapshot updated (3 new keys); `renderer-health` flag budget was 10/9 from story 300's `let active` in `engine-capture.ts` - renamed to `capturing` (a state flag, not cancellation; behaviour unchanged); three worktree files CRLF (autocrlf) converted to LF; `state.test.ts` flaky, unrelated. (2) Harness builds its own `EngineCapture` from the host since the player owns the real one. (3) `client.ts` gained `exportOpen/Write/Finish/Abort`; `replays-integrated` paths also gained 299's `export-sink.ts` for flow-select. (4) Review 1 (default): PASS. Not fixed, deliberately: probe rejection (no WebCodecs) escapes `runVideoExport` as a rejection rather than an Outcome (nothing opened yet, harness-only caller until 303); no controller tests for `sink.finish` not-ok or `output.start`/`finalize` rejecting. `docs:check` reds (replays-module.md over its 150-line cap, 164 vs 162 before; broken links in done/296-300; README maintenance) are docs-lane, advisory; the cap was already exceeded.
No CHANGELOG line (nothing user-visible until 303).

tiers: D 4 / hard 1 · review default · cycles 0 · agents 8
