---
id: 306
title: Exports have AAC sound with a fallback chain
status: done
created: 2026-10-30
---

## Requirement

My exported video has AAC sound whether or not my system can encode AAC through WebCodecs, so the
MP4 plays with sound everywhere, Linux included.

Background:

- WebCodecs AAC exists in Chromium only on Windows (Media Foundation) and macOS. It is missing on
  desktop Linux and on Windows N editions
  ([MDN Codec selection](https://developer.mozilla.org/en-US/docs/Web/API/WebCodecs_API/Codec_selection)).
- `@mediabunny/aac-encoder` registers itself as a custom encoder through `registerAacEncoder()`,
  and `canEncodeAudio('aac')` takes registered encoders into account
  ([Mediabunny codecs](https://mediabunny.dev/guide/supported-formats-and-codecs)).

Context:

- [concept §10.4](../concepts/integrated-demo-player.md) (tiers 1–3),
  [concept §12](../concepts/integrated-demo-player.md) (licence points L4/L6, for legal
  clarification, no legal advice), risk R4 in [concept §11](../concepts/integrated-demo-player.md).
- Prior work: samples per frame from [[305]] (`q2l_audio_take`, 48 kHz S16 stereo); probe and
  video pipeline from [[302]] (`ExportController`); the matrix from [[282]]
  (`spikes/282-webcodecs-matrix/RESULT.md`).
- Constraints:
  - Selection is a pure function `selectAudioTier(probe: AudioProbe, flags): AudioTier | Refusal`
    in `src/renderer/src/modules/replays/export/encoder-selection.ts`.
  - The polyfill is loaded with a dynamic `import('@mediabunny/aac-encoder')` only when tier 1 is
    missing, so it costs nothing on Windows. Its WASM part has to run under the CSP from [[288]]
    (`'wasm-unsafe-eval'`).
  - `AudioSampleSource({ codec: 'aac', bitrate })` takes [[305]]'s samples unchanged.
  - The default bitrate is 192 kbit/s. Media Foundation accepts only certain bitrates, so the
    allowed values are {96, 128, 160, 192} kbit/s and the probe checks them too.
  - **Shipping** tier 2 in release builds waits for the clarification of L4 ([[317]]). Until then
    it sits behind `Q2L_EXPORT_AAC_POLYFILL=1` or a build flag; code and tests are complete
    anyway.
- Not in scope: the ffmpeg path ([[313]]; it only appears here as tier 3), A/V sync measurement
  ([[307]]), bitrate UI ([[308]]), any change to the video encoder.
- Expected manual residue: on a real Linux desktop, export a demo with sound and listen to the MP4
  in VLC.
- Depends on: [[305]], [[302]].

## Acceptance Criteria

- [x] **AC1** — When `AudioEncoder.isConfigSupported({ codec: 'mp4a.40.2', sampleRate: 48000, numberOfChannels: 2 })` reports `supported: true`, an export with sound uses tier 1 and its
      progress reports `audioEncoder: 'webcodecs'`.
- [x] **AC2** — Without WebCodecs AAC, an export with sound calls `registerAacEncoder()` exactly
      once per renderer session.
- [x] **AC3** — In that case it uses tier 2, and the progress reports `audioEncoder: 'polyfill'`.
- [x] **AC4** — With neither WebCodecs AAC nor the polyfill available, the probe returns tier 3
      (`ffmpeg`) when [[313]] is enabled by its flag.
- [x] **AC5** — Without the [[313]] flag in that case, it refuses with
      `replays.export.error.noAudioEncoder`, and the dialog's "Sound" option is visibly disabled
      with that text as the reason.
- [x] **AC6** — With `Q2L_EXPORT_FORCE_AUDIO_TIER=polyfill` (read only in dev and test builds) on a
      system with WebCodecs AAC, the exported MP4's audio track reads back through Mediabunny
      `Input` as `aac`, 48 kHz, 2 channels: flow `replays-export-audio-polyfill`.
- [x] **AC7** — For two exports of the same demo, one per tier, the two audio durations differ by
      at most one AAC frame (1024 samples).
- [x] **AC8** — In each of those exports, the audio duration differs from the video duration by at
      most one AAC frame (`npm run test:engine -- --only=aac-tiers`).
- [x] **AC9** — On a Linux host, the export dialog opens without an error.
- [x] **AC10** — On a Linux host, an export with sound runs through tier 2 (platform parity: no
      silently missing feature).
- [x] **AC11** — `npx vitest run src/renderer/src/modules/replays/export/encoder-choice.test.ts`
      covers tier 1, tier 2, no tier (refusal with key) and a forced tier.
- [x] **AC12** — Release builds ship tier 2 only behind the flag until L4 is cleared.
- [x] **AC13** — The new i18n keys are in the module's `locale/en.json`.

## Open Questions

## Decisions (Sprint)

- **L4 (was the open question): the native WebCodecs AAC encoder is tier 1; the FFmpeg-based
  `@mediabunny/aac-encoder` is tier 2, wired in only through one isolated module
  (`export/aac-polyfill.ts`) so it can be removed by deleting that file and its dependency** —
  pre-decided for the sprint; whether it may ship stays with [[317]], and this is no legal advice.
- **The dependency is practical, so tier 2 is wired in** — npm serves `@mediabunny/aac-encoder`
  1.65.0 (same version as the pinned `mediabunny` 1.65.0, peer `^1.0.0`, already used by spike
  282); the chain's last step is still "export without sound, with a visible reason" when no tier
  exists.
- **The polyfill gate is a build-time define `__Q2L_AAC_POLYFILL__`, not a runtime env check** —
  true for `--mode development` builds (dev, `build:dev`, which flows use) and for any build made
  with `Q2L_EXPORT_AAC_POLYFILL=1`, false in a release build, so the LGPL chunk is dead code there
  and never enters the package (AC12 is about shipping, which a runtime check would not prevent).
- **The CSP gains `worker-src 'self' blob:` only in a build with the polyfill compiled in** — the
  package starts its encoder Worker from a blob URL, which today's CSP (no `worker-src`, falls back
  to `script-src`) blocks; the release CSP stays exactly as pinned.
- **`selectAudioTier` lives in `encoder-choice.ts` next to `chooseVideoEncoder`, and AC11 names
  `encoder-choice.test.ts`** — story 302 shipped the selection module under that name; a second
  `encoder-selection.ts` would split one concern over two files.
- **`Q2L_EXPORT_FORCE_AUDIO_TIER` (`webcodecs | polyfill | none`) is read in main only when
  `DEV_MODULES` is true and reaches the renderer through one handler `export.audioFlags`** — the
  renderer cannot read env, flows set it per launch, and release builds have `DEV_MODULES` false.
- **A forced tier that is not available refuses with `noAudioEncoder` instead of falling back** — a
  test override must never pass silently on another tier; `none` simulates a system without any
  AAC encoder.
- **Once the polyfill is registered, tier 1 counts as unavailable for the rest of the session** —
  Mediabunny prefers a registered custom encoder (`encode.js` checks `customAudioEncoders`
  first), so the reported `audioEncoder` must follow it.
- **Tier 3 (`ffmpeg`) exists only in the pure function; every call site passes `ffmpeg: false`
  until [[313]] wires `Q2L_EXPORT_FFMPEG`** — there is no ffmpeg sink yet, so AC4 is proven by the
  unit test.
- **306 adds an unpersisted "Sound" switch to the export dialog (default on); [[308]] persists it**
  — AC5 needs a visible control now; 305 left `useExport` passing `audio: false`.
- **Without any audio tier, "Sound" is off and disabled with `replays.export.error.noAudioEncoder`
  as visible text, and the export still runs without sound** — that is the chain's last step; the
  controller itself refuses with the key if asked for sound without a tier (never a silent drop).
- **AAC bitrate is fixed at 192 kbit/s, from the constant set {96, 128, 160, 192} kbit/s, and both
  probes check it** — the bitrate UI is [[308]].
- **`ExportProgress` gains `audioEncoder: 'webcodecs' | 'polyfill' | null` and the dialog shows it
  as a `KeyValue`** — the flow can then see which tier ran; the existing `encoder` object stays.
- **AC9/AC10 are proven by the forced-polyfill flow (the Linux code path on Windows), unit tests
  and a manual residue on a real Linux desktop** — the Linux lane runs only the packaged release
  AppImage, where tier 2 is off by AC12.
- **AC7/AC8 live in [[304]]'s `test:engine` lane as case `aac-tiers`, encoding in the lane's test
  page with Mediabunny directly, the polyfill run in a fresh page load** — the lane is the only
  place with the real engine; registration is irreversible per page.
- **CHANGELOG: the existing "Export a demo … as MP4 video." line becomes "… as MP4 video with
  sound."** — one feature, one line.

## Plan

1. **Selection (D1):** `selectAudioTier` + AAC constants in `encoder-choice.ts`;
   `probeAudioEncoder` in `encoder-probe.ts` (tier 1 via `AudioEncoder.isConfigSupported`, tier 2
   via an injected `ensurePolyfill` then `canEncodeAudio('aac', …)` only when tier 1 is missing).
2. **Polyfill module + gate (D2, hard):** dependency pinned 1.65.0, define
   `__Q2L_AAC_POLYFILL__` (`src/shared/aac-polyfill-flag.ts`), `export/aac-polyfill.ts` with a
   memoised dynamic import that registers once per session; architecture test pins the isolation.
3. **CSP (D3):** `worker-src 'self' blob:` in both CSPs only when the flag is compiled in.
4. **Force flag (D4):** `export.audioFlags` handler (contract-first), env read gated on
   `DEV_MODULES`, renderer client.
5. **Controller (D5):** tier chosen before the save dialog, `AudioSampleSource` track supplied as
   305's `audioTrack` dependency, `audioEncoder` in progress, refusal with the key.
6. **Dialog (D6):** `useExport` probes audio + flags; "Sound" switch with reason; progress row;
   i18n keys, bundle snapshot, CHANGELOG, systems doc.
7. **Flows (D7):** `replays-export-audio-polyfill`, `replays-export-audio-unavailable`, audio
   read-back helper in `scripts/lib/mp4-probe.mjs`.
8. **Engine lane (D8):** case `aac-tiers` in `scripts/engine/test-engine.mjs`.

Order: D1 → D2 → D3 → D4 → D5 → D6 → D7; D8 after D2 (needs the dependency) and 304/305's lane.
Needs 305 done (its `audio`/`audioTrack` controller seam, `takeAudio`, fake-engine capture audio).

## Deliverables

- [x] **D1 — Audio tier selection and probe.**
      `src/renderer/src/modules/replays/export/encoder-choice.ts` (beside `chooseVideoEncoder`, same
      result shape): export `AAC_BITRATES = [96_000, 128_000, 160_000, 192_000] as const`,
      `type AacBitrate`, `DEFAULT_AAC_BITRATE = 192_000`, `AAC_CODEC_STRING = 'mp4a.40.2'`,
      `type AudioTierName = 'webcodecs' | 'polyfill' | 'ffmpeg'`,
      `type AudioProbe = { webcodecs: boolean; polyfill: boolean }`,
      `type AudioFlags = { polyfill: boolean; ffmpeg: boolean; force: 'webcodecs' | 'polyfill' | 'none' | null }`,
      and `selectAudioTier(probe, flags): { tier: AudioTierName } | { tier: 'unavailable'; reasonKey: 'replays.export.error.noAudioEncoder' }`.
      Rules: `force` set → that tier if its probe is true (`polyfill` also needs `flags.polyfill`),
      `none` or an unavailable forced tier → refusal (no fallback); otherwise webcodecs → polyfill
      (only if `flags.polyfill`) → ffmpeg (if `flags.ffmpeg`) → refusal. Pure, no globals.
      `encoder-probe.ts`: add `probeAudioEncoder({ bitrate, flags }, deps)` with injectable deps
      `isAudioConfigSupported` (real: `AudioEncoder.isConfigSupported({ codec: 'mp4a.40.2',
  sampleRate: 48000, numberOfChannels: 2, bitrate })`), `canEncodeAudio` (Mediabunny's, real:
      `canEncodeAudio('aac', { numberOfChannels: 2, sampleRate: 48000, bitrate })`),
      `ensurePolyfill: () => Promise<boolean>` and `polyfillRegistered: () => boolean`. Tier 1 is
      `isAudioConfigSupported(...).supported === true && !polyfillRegistered()`; `ensurePolyfill` is
      called only when tier 1 is false **or** `force === 'polyfill'`, and only when `flags.polyfill`;
      `polyfill` is `ensured && canEncodeAudio(...)`. Mirror `probeVideoEncoder`'s deps pattern.
      Tests: `encoder-choice.test.ts` — "WebCodecs AAC is tier 1", "without WebCodecs AAC the
      polyfill is tier 2", "with neither, the ffmpeg flag makes it tier 3", "with neither and no
      ffmpeg flag it refuses with noAudioEncoder", "a forced tier wins over tier 1", "a forced tier
      that is unavailable refuses", "the polyfill never counts while its build flag is off", "the
      AAC bitrates are 96, 128, 160 and 192 kbit/s, 192 by default"; `encoder-probe.test.ts` —
      "the audio probe asks for AAC-LC 48 kHz stereo at the bitrate", "the polyfill is loaded only
      when tier 1 is missing or forced", "a registered polyfill hides tier 1".

- [x] **D2 — The polyfill module behind a build flag.** - `package.json` dependencies: `"@mediabunny/aac-encoder": "1.65.0"` (exact, same as
      `mediabunny`); update `package-lock.json` with `npm install`. - New `src/shared/aac-polyfill-flag.ts`, mirroring `src/shared/dev-modules.ts`: `declare const
    __Q2L_AAC_POLYFILL__: boolean; export const AAC_POLYFILL: boolean = __Q2L_AAC_POLYFILL__`
      with a doc comment (true in `--mode development` builds and in builds made with
      `Q2L_EXPORT_AAC_POLYFILL=1`; false in a release build until L4 is cleared, story 317). - `electron.vite.config.ts`: define `__Q2L_AAC_POLYFILL__: JSON.stringify(mode ===
    'development' || process.env.Q2L_EXPORT_AAC_POLYFILL === '1')` in the same `define` object
      applied to main, preload and renderer as `__Q2L_DEV_MODULES__`. `vitest.config.ts`: add
      `__Q2L_AAC_POLYFILL__: 'true'` beside `__Q2L_DEV_MODULES__`. - New `src/renderer/src/modules/replays/export/aac-polyfill.ts` — the only file that names the
      package: `createAacPolyfill({ enabled, load })` returning `{ ensure(): Promise<boolean>,
    registered(): boolean }`; `ensure` returns false without loading when `!enabled`, otherwise
      memoises one promise that runs `load()` (default `() => import('@mediabunny/aac-encoder')`)
      and calls `registerAacEncoder()` once; a failed load resolves false (and is not retried in the
      session). Export a session singleton `aacPolyfill = createAacPolyfill({ enabled: AAC_POLYFILL
    })`. The `import()` must sit inside a branch guarded by the compile-time `AAC_POLYFILL`
      constant so a release build drops the chunk. - Tests: `aac-polyfill.test.ts` — "ensure registers the encoder exactly once per session"
      (three `ensure()` calls, fake `load` counted once, `registerAacEncoder` once), "a disabled
      polyfill never loads", "a failed load reports no polyfill"; `src/architecture.test.ts` —
      "only export/aac-polyfill.ts imports @mediabunny/aac-encoder, dynamically, behind
      AAC_POLYFILL" (scan of `src/`: no static import anywhere, the one dynamic import in that
      file). After `npm run build` (release mode) confirm by hand that no file under `out/renderer`
      contains `aac-encoder`/`registerAacEncoder`; record the result in `## Done`.

- [x] **D3 — CSP allows the encoder's blob Worker only in polyfill builds.**
      `src/main/lib/renderer-source.ts`: when `AAC_POLYFILL` (from `src/shared/aac-polyfill-flag.ts`,
      D2) is true, both `DEV_CSP` and `PRODUCTION_CSP` gain `worker-src 'self' blob:`; otherwise
      they are byte-identical to today. Implement as a pure `cspFor(base, { aacPolyfill })` (or two
      constants chosen by the flag) so both variants are testable; keep the `'wasm-unsafe-eval'`-only
      invariant comment. Update the pinned strings in `src/main/lib/renderer-source.test.ts` and
      `src/main/layering.test.ts` to pin both variants; `src/architecture.test.ts:608`
      (`wasm-unsafe-eval` only in the renderer CSP) must stay green. Tests in
      `renderer-source.test.ts`: "a build without the AAC polyfill keeps the pinned production CSP",
      "a polyfill build adds only worker-src 'self' blob:". No `unsafe-*` is added anywhere.

- [x] **D4 — The forced audio tier reaches the renderer in dev and test builds only.**
      Contract-first in `src/shared/modules/replays.ts`: `REPLAYS_HANDLERS.exportAudioFlags:
  'export.audioFlags'`, an empty-object payload schema in the schema map (mirror
      `exportReveal`'s entries at the `REPLAYS_HANDLERS` table, the schema map ~line 819 and the
      handler type map ~line 966), result `{ forceAudioTier: 'webcodecs' | 'polyfill' | 'none' |
  null }`. Pure `forcedAudioTier(raw: string | undefined, devBuild: boolean)` in
      `src/shared/replays/export-audio-flags.ts`: null unless `devBuild` and `raw` is one of the three
      values. Main `src/main/modules/replays/index.ts`: `handle(REPLAYS_HANDLERS.exportAudioFlags,
  () => ok({ forceAudioTier: forcedAudioTier(app.env.Q2L_EXPORT_FORCE_AUDIO_TIER, DEV_MODULES)
  }))` beside the `exportOpen` handler (~line 585). Renderer `src/renderer/src/modules/replays/
  client.ts`: `exportAudioFlags()` beside `exportOpen`. Test
      `src/shared/replays/export-audio-flags.test.ts`: "the forced tier is read only in dev and test
      builds" (release → null even with a value), "an unknown value forces nothing". The IPC
      coverage/boot checks must stay green.

- [x] **D5 — The controller encodes AAC on the chosen tier.**
      `src/renderer/src/modules/replays/export/export-controller.ts` (story 305 added
      `RangeExportOptions.audio`, the optional `audioTrack` dependency and per-step `AudioSample`s): - `ExportMediabunny` adds `AudioSampleSource` to its `Pick` and `MEDIABUNNY`. - `RangeExportDeps` gains `audioProbe: () => Promise<AudioProbe>` and `audioFlags: AudioFlags`
      (D1 types). With `opts.audio`, call `selectAudioTier` **before** `sink.open`; a refusal
      returns `{ kind: 'failed', key: 'replays.export.error.noAudioEncoder' }` without opening a
      file. Tier `ffmpeg` is treated as that refusal too (no sink until 313). - Supply the default `audioTrack`: `new mb.AudioSampleSource({ codec: 'aac', bitrate:
    DEFAULT_AAC_BITRATE })` added with `output.addAudioTrack(source)` **before `output.start()`**
      (Mediabunny rejects tracks after start); 305's samples go in unchanged. - `ExportProgress` gains `audioEncoder: 'webcodecs' | 'polyfill' | null` (null with sound
      off), set in every `onProgress`. - `export-harness.ts`/`runVideoExport` stay video-only (305 decision). - Tests in `export-controller.test.ts` (extend its fake Mediabunny with an `AudioSampleSource`
      spy and the fake capture's `takeAudio`): "with WebCodecs AAC the export reports the
      webcodecs audio encoder", "without WebCodecs AAC it reports the polyfill",
      "sound without an audio tier fails with noAudioEncoder before the save dialog", "the AAC
      track is created at 192 kbit/s before the output starts".

- [x] **D6 — The dialog offers Sound, shows the audio encoder and the reason.**
      Archetype DS-A6 Dialog (`Modal` `md` form), reference `#dialog-form`; the existing
      `ExportDialog.tsx` rows are the pattern. Need → component: on/off option → kit `Switch`
      (`src/renderer/src/components/ui/controls.tsx`) labelled `replays.export.sound.label`,
      testId `replays-export-sound`; unavailable reason → `UnavailableHint` (`../components/
  UnavailableHint`, `reasonKey="replays.export.error.noAudioEncoder"`, testId
      `replays-export-sound-reason`) wired via `aria-describedby` like the marks reason; audio
      encoder during progress → `KeyValue` label `replays.export.progress.audioEncoder`, value
      `replays.export.audioEncoder.webcodecs|polyfill`, testId `replays-export-audio-encoder`
      (hidden when null). Disabled = DS-S4 (`opacity-45`), reason as visible text. - `useExport.ts`: `ExportEnv` gains `audioProbe(input)` (default `probeAudioEncoder` with
      `aacPolyfill.ensure/registered` from D2) and `audioFlags()` (default: D4 client, mapped to
      `{ polyfill: AAC_POLYFILL, ffmpeg: false, force }`); `probe()` returns the video result plus
      `audio: { tier } | { tier: 'unavailable', reasonKey }`; `StartExportOptions` gains
      `audio: boolean` passed to `run` (replaces 305's hard `false`), with `audioProbe`/`audioFlags`
      in the deps. - Dialog: Sound defaults on; when the audio probe refuses it is off and disabled with the
      reason, and Start stays enabled (the export runs without sound). - `src/renderer/src/modules/replays/locale/en.json`: `replays.export.sound.label` ("Sound"),
      `replays.export.error.noAudioEncoder` ("No AAC encoder is available on this system, so the
      video is exported without sound."), `replays.export.progress.audioEncoder` ("Sound
      encoder"), `replays.export.audioEncoder.webcodecs` ("AAC (system)"),
      `replays.export.audioEncoder.polyfill` ("AAC (built-in)"); update
      `src/renderer/src/i18n/__snapshots__/en.bundle.json`. - `CHANGELOG.md` Unreleased: fold "with sound" into the existing export line (no new line). - `docs/systems/replays-module.md` `export/` bullet: tier chain, `aac-polyfill.ts` isolation
      and build flag, `export.audioFlags` handler, CSP variant. - Tests: `ExportDialog.test.tsx` — "without an AAC encoder Sound is disabled with its reason
      as text", "the audio encoder shows during progress"; `useExport.test.ts` — "the Sound choice
      reaches the export".

- [x] **D7 — Flows: the polyfill path and the no-encoder path.**
      `scripts/lib/mp4-probe.mjs`: add `audioTrackInfo(path)` beside `openVideoTrack` (Mediabunny
      `Input` + `FilePathSource` + `ALL_FORMATS`, `getPrimaryAudioTrack()` → `{ codec, sampleRate,
  numberOfChannels, durationS }` or null). New flows mirroring
      `scripts/flows/replays-integrated-export-dialog.mjs` (same fixture variant, `setup()` env with
      `Q2L_UI_SAVE_FILE`), each registered in `scripts/flows/areas.json` next to that flow: - `scripts/flows/replays-export-audio-polyfill.mjs` (env `Q2L_EXPORT_FORCE_AUDIO_TIER=polyfill`):
      open the dialog without error, Sound on, export a short range, the progress row
      `replays-export-audio-encoder` shows the polyfill text, the file's audio track is `aac`,
      48000 Hz, 2 channels. - `scripts/flows/replays-export-audio-unavailable.mjs` (env `…=none`): Sound is disabled with
      `replays-export-sound-reason` visible, the export still finishes, and the file has no audio
      track. Its path (no encoder at all) cannot be a step of the polyfill flow: the forced tier is
      fixed per launch.

- [x] **D8 — Engine lane: both tiers give the same audio length.**
      In `scripts/engine/test-engine.mjs` (story 304; `--only` from 304/305) add case `aac-tiers`:
      export the same 5 s of a test demo (`tests/engine/demos/`, same demo as 305's `audio-capture`)
      twice in the lane's test page, encoding with Mediabunny directly the way the controller does
      (`VideoSampleSource` avc + `AudioSampleSource({ codec: 'aac', bitrate: 192000 })`, per step
      the video frame then `q2l_audio_take` → s16 48 kHz stereo `AudioSample` at cumulative ms):
      first natively (assert `AudioEncoder.isConfigSupported` AAC is true on the host, else skip
      with a reason), then in a fresh page load after `registerAacEncoder()` from
      `@mediabunny/aac-encoder`. Read both back with `audioTrackInfo` (D7) and the video duration;
      assert |audio₁ − audio₂| ≤ 1024/48000 s and, per file, |audio − video| ≤ 1024/48000 s. Names:
      "both AAC tiers give the same audio length", "audio and video lengths match on each tier".

## Model Hints

- D2 → deliverable-hard: the gate spans `electron.vite.config.ts`, `vitest.config.ts`, a shared
  define and a renderer dynamic import, and the plausible regression is a release bundle that still
  carries the LGPL chunk (a runtime instead of compile-time guard, or a static import) while every
  test stays green.

Review: → default

## Acceptance Tests

- AC1 → unit `src/renderer/src/modules/replays/export/export-controller.test.ts` › "with WebCodecs
  AAC the export reports the webcodecs audio encoder"; selection in
  `src/renderer/src/modules/replays/export/encoder-choice.test.ts` › "WebCodecs AAC is tier 1"
- AC2 → unit `src/renderer/src/modules/replays/export/aac-polyfill.test.ts` › "ensure registers
  the encoder exactly once per session"; `src/renderer/src/modules/replays/export/encoder-probe.test.ts`
  › "the polyfill is loaded only when tier 1 is missing or forced"
- AC3 → unit `src/renderer/src/modules/replays/export/export-controller.test.ts` › "without
  WebCodecs AAC it reports the polyfill"; e2e `scripts/flows/replays-export-audio-polyfill.mjs` ›
  "replays-export-audio-polyfill"
- AC4 → unit `src/renderer/src/modules/replays/export/encoder-choice.test.ts` › "with neither, the
  ffmpeg flag makes it tier 3"
- AC5 → unit `src/renderer/src/modules/replays/export/encoder-choice.test.ts` › "with neither and no
  ffmpeg flag it refuses with noAudioEncoder"; e2e
  `scripts/flows/replays-export-audio-unavailable.mjs` › "replays-export-audio-unavailable"
- AC6 → e2e `scripts/flows/replays-export-audio-polyfill.mjs` › "replays-export-audio-polyfill";
  dev-build gate in `src/shared/replays/export-audio-flags.test.ts` › "the forced tier is read only
  in dev and test builds"
- AC7 → engine `scripts/engine/test-engine.mjs` › "aac-tiers" (`npm run test:engine --
--only=aac-tiers`) › "both AAC tiers give the same audio length"
- AC8 → engine `scripts/engine/test-engine.mjs` › "aac-tiers" › "audio and video lengths match on
  each tier"
- AC9 → e2e `scripts/flows/replays-export-audio-polyfill.mjs` › "replays-export-audio-polyfill"
  (the Linux code path: tier 1 skipped); manual residue: open the dialog on a real Linux desktop —
  the Linux lane runs only the packaged release AppImage, where tier 2 is compiled out (AC12)
- AC10 → unit `src/renderer/src/modules/replays/export/encoder-choice.test.ts` › "without WebCodecs
  AAC the polyfill is tier 2"; e2e `scripts/flows/replays-export-audio-polyfill.mjs` ›
  "replays-export-audio-polyfill"; manual residue: on a real Linux desktop (a `build:dev` build),
  export a demo with sound and listen to the MP4 in VLC — no Linux host runs the dev-build flows
- AC11 → unit `src/renderer/src/modules/replays/export/encoder-choice.test.ts` › "WebCodecs AAC is
  tier 1", "without WebCodecs AAC the polyfill is tier 2", "with neither and no ffmpeg flag it
  refuses with noAudioEncoder", "a forced tier wins over tier 1"
- AC12 → unit `src/architecture.test.ts` › "only export/aac-polyfill.ts imports
  @mediabunny/aac-encoder, dynamically, behind AAC_POLYFILL";
  `src/main/lib/renderer-source.test.ts` › "a build without the AAC polyfill keeps the pinned
  production CSP"; `src/renderer/src/modules/replays/export/aac-polyfill.test.ts` › "a disabled
  polyfill never loads"
- AC13 → unit `src/renderer/src/i18n/bundle.test.ts` › "the merged bundle matches the pre-split
  snapshot"; `src/renderer/src/modules/replays/export/ExportDialog.test.tsx` › "without an AAC
  encoder Sound is disabled with its reason as text"

## Done

Export has AAC sound on a chain: WebCodecs AAC, then the built-in `@mediabunny/aac-encoder` polyfill (registered once per session, behind the compile-time `__Q2L_AAC_POLYFILL__` define), then refusal with `noAudioEncoder` (Sound shown off and disabled with the reason as text; the export still runs without sound). `Q2L_EXPORT_FORCE_AUDIO_TIER` is read in dev builds only via `export.audioFlags` (through `app.harness`, since `app.env` strips `Q2L_*`).

Change type: feat

Commit message: 306: exports have AAC sound with a fallback chain (WebCodecs, polyfill, refusal)

Verification (narrow gate): typecheck, lint (after fixing one unused import), `vitest run --changed HEAD` (8402 passed) and build green; design-scan 0 hits. Flows `replays-export-audio-polyfill` and `-unavailable` plus `mods-view`/`mods-install` green via `ui:flow` after `build:dev`. Engine `npm run test:engine -- --only aac-tiers` (audio 5.0133 s on both tiers, video 5.0 s) and full `test:engine` green. Review 1: UNCLEAR on the unproven release bundle; fixed and proven: a release `npm run build` leaves no `aac-encoder` file or string in `out/renderer` (AC12).
AC map: AC1/AC3/AC11 export-controller + encoder-choice tests; AC2 aac-polyfill + encoder-probe tests; AC4/AC5 encoder-choice + ExportDialog tests + unavailable flow; AC6/AC9/AC10 polyfill flow + export-audio-flags test; AC7/AC8 engine case `aac-tiers`; AC12 architecture, renderer-source, aac-polyfill tests + bundle grep; AC13 bundle test + dialog test.
Decisions: package sits in `devDependencies` (Vite bundles it; `dependencies` would ship it in every release); the `ui:flows --affected` run reuses an existing `out/`, so run `build:dev` first (a release `out/` fails the two story flows).
Manual residue: on a real Linux desktop (build:dev), export a demo with sound and listen in VLC; no Linux host runs the dev-build flows. Not added: unit tests for the `useExport` audioFlags default and the `export.audioFlags` handler (no harness; tier parsing is covered).
tiers: D 8 / hard 1 · review default · cycles 1 · agents 14
