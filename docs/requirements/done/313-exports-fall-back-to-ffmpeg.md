---
id: 313
title: Exports fall back to ffmpeg when WebCodecs cannot encode
status: done # draft -> ready -> in-progress -> done
created: 2026-10-30
---

## Requirement

As a user on a system without H.264 encoding through WebCodecs I still want to export an MP4, so
that the export does not fail because of my platform or driver.

Context:

- **Decision 4 stands:** the fallback through a bundled ffmpeg (Node) is set.
  [concept §10.4](../../concepts/integrated-demo-player.md) ranks it as **tier 3**, behind WebCodecs
  H.264 (tier 1) and the AAC polyfill (tier 2).
- **Scope depends on the matrix from [[282]]** (`spikes/282-webcodecs-matrix/RESULT.md`). If that shows tier 1 or
  2 on Windows and Linux, this story drops to P3 (open question F9); the sprint review decides
  before it starts.
- **Bandwidth (concept §10.4):** a raw 1080p RGBA frame is 8.3 MB, ≈ 500 MB/s over IPC at 60 fps.
  Variants:
  - A: WebCodecs encodes an intermediate (VP9 in software, assumption) that ffmpeg transcodes to
    H.264.
  - B: raw frames at reduced export speed, possibly I420 (3.1 MB per frame).
  - C: no ffmpeg — an MP4 with VP9/Opus.
- **Licence:** L5 (LGPL vs GPL build, libx264 is GPL) and L6 (patents) in
  [concept §12](../../concepts/integrated-demo-player.md) await legal clarification. **Ships only
  behind a developer flag until they are cleared.**
- Model for a fetched binary: `scripts/fetch-7za.mjs` with `extraResources` in
  `electron-builder.yml` (`resources/bin`) and `src/main/lib/resource-path.ts`.
- Export sink (handle, positioned writes) from [[299]]; per-frame audio PCM from [[305]].
- Constraints:
  - Main `src/main/modules/replays/export-ffmpeg.ts` starts `ffmpeg` with `spawn` and a fixed
    argument array — no shell string, no renderer values in arguments except validated numbers.
    Input on `stdin` (variant A: IVF/WebM packets, B: `rawvideo`), audio through a second pipe or
    a temp WAV, output into the export handle's file.
  - Contract-first IPC in `src/shared/modules/replays.ts`: `exportFfmpegOpen`, `exportFfmpegPush`
    (bytes as `Uint8Array`, backpressure through the reply promise), `exportFfmpegFinish`,
    `exportFfmpegAbort`.
  - Renderer: `ExportController` gets a third sink `FfmpegSink`; tier selection stays in
    `encoder-selection.ts` ([[306]]); progress reports `encoder: 'ffmpeg'` (concept §10.6).
  - A running ffmpeg export is cancelled in the existing `before-quit` path
    (`src/main/shutdown.ts`).
  - The binary exists for Windows and Linux; when it is missing, the tier is visibly disabled with
    its reason.
- Not in scope: shipping in release builds while L5/L6 are open (`electron-builder.yml` changes
  only in [[316]] / [[317]] after clearance); live recording ([[314]]); other containers or codecs.
- Depends on: [[299]], [[305]].

Expected manual residue: playing an ffmpeg MP4 in the Windows player and in VLC.

## Acceptance Criteria

- [x] **AC1** — Before implementation starts, `spikes/313-ffmpeg-variant/RESULT.md` records the
      chosen variant (A, B or C) with measured throughput (frames/s at 1080p60 and 720p30) and the
      reason; without this file the build does not start.
- [x] **AC2** — With `Q2L_EXPORT_FFMPEG=1` and `Q2L_EXPORT_FORCE_TIER=ffmpeg`, an export produces
      an MP4 that Mediabunny `Input` reads as `avc` video and `aac` audio
      (`npm run test:engine -- --only export-ffmpeg`).
- [x] **AC3** — The duration of that MP4 differs from the range by ≤ 1 frame.
- [x] **AC4** — Without the flag, when the probe would need tier 3, the dialog does not offer it
      and shows the reason `replays.export.unavailable.noVideoEncoder` as visible text
      (`npm run ui:flow -- replays-export-ffmpeg-unavailable`).
- [x] **AC5** — Without the flag, no ffmpeg process starts.
- [x] **AC6** — Cancelling a running ffmpeg export closes `stdin`, terminates the child after a
      timeout, deletes the partial file and leaves no ffmpeg process in the process list.
- [x] **AC7** — Frame and packet data reaching main over IPC is validated by zod (handle, size,
      sequence number); a packet without an open export handle is refused, and the renderer never
      passes a path (`npx vitest run src/main/modules/replays/export-ffmpeg.test.ts`, which also
      pins the fixed argument array).
- [x] **AC8** — `npx vitest run src/renderer/src/modules/replays/export/encoder-selection.test.ts`
      covers tier 3 with and without the flag.
- [x] **AC9** — `npm run fetch:ffmpeg` downloads a pinned ffmpeg build into `resources/bin/`
      (gitignored like `7za`), checks its SHA-256 and documents which licence variant the build is.
- [x] **AC10** — A test fails while `electron-builder.yml` contains an ffmpeg filter and the
      clearance mechanism from [[317]] has not cleared L5.
- [x] **AC11** — The flag is documented in the export section of
      `docs/systems/replays-module.md`.

## Open Questions

- ~~Which variant (A, B or C), once the [[282]] matrix and the throughput measurement are in?~~
  Answered: A (see Decisions).
- ~~Is this story still needed (F9), or does it drop to P3?~~ Answered: needed, behind the
  developer flag (see Decisions).
- ~~L5/L6: legal clarification (not legal advice) — LGPL or GPL build, patent licences for software
  encoding. Who clears them, and by when?~~ Answered: a user-owned follow-up (see Decisions).

## Decisions (Sprint)

- **F9 — the story stays needed, as a developer-flag fallback.** Spike 282 left Windows N and Linux
  with VA-API unmeasured, and the sprint goal sets the fallback behind a developer flag, so P3 means
  "flag only, never shipped", not "dropped".
- **Variant A** — WebCodecs VP9 (software) plus PCM audio, muxed by Mediabunny into an append-only
  Matroska stream on ffmpeg's `stdin`; ffmpeg encodes H.264 + AAC. Reason: 282 measured VP9 at
  720p/1080p on both platforms, and A keeps IPC at an encoded bitrate instead of B's 3–8 MB per
  frame; C cannot meet AC2 (`avc`/`aac`). D2 measures A and B; if B is faster than A at 1080p60,
  `/build` stops and the story returns to refine.
- **Audio rides in the same Matroska stream (PCM s16le 48 kHz stereo; Opus if the D2 spike shows
  Mediabunny cannot mux PCM append-only)** — one pipe works the same on Windows and Linux, where
  extra `stdio` pipes and `pipe:3` do not.
- **ffmpeg writes `<target>.part` in main and the sink renames it on finish** — the story-299
  `.part`/rename contract, so cancel and quit leave no file; the renderer only ever holds a handle.
- **The flag:** `Q2L_EXPORT_FFMPEG=1` enables tier 3 and `Q2L_EXPORT_FORCE_TIER=ffmpeg` forces it,
  both read through `app.harness` and honoured only when `DEV_MODULES` is true, like
  `forcedAudioTier` — a release build never runs ffmpeg whatever the environment says.
- **Flag state reaches the renderer through the existing `export.audioFlags` reply** (new fields
  `ffmpeg: 'off' | 'missing' | 'ready'` and `forceVideoTier: 'ffmpeg' | null`) — no fifth channel
  for one read.
- **AC4's reason key is the existing `replays.export.unavailable.noH264`** ("This system has no
  H.264 video encoder.") — it states the same fact, so no near-duplicate string. A missing binary
  with the flag on gets one new key, `replays.export.unavailable.noFfmpeg`.
- **ffmpeg build: a pinned GPL build with libx264 (BtbN `win64-gpl` / `linux64-gpl`)**, recorded as
  GPL by `fetch:ffmpeg` — it is never shipped, and swapping to an LGPL/OpenH264 build later changes
  only the pinned URL and the `-c:v` argument.
- **L5/L6 are a user-owned follow-up, open:** the maintainer gets the legal clarification (LGPL vs
  GPL build, H.264/AAC patents for software encoding) and records it via [[317]] before the flag is
  ever exposed; until then ffmpeg stays unbundled (`electron-builder.yml` filters list only
  `7za.exe`/`7zz`/`License.txt`) and not shipped. AC10's test enforces this.
- **AC10 without [[317]]'s manifest:** 317 is not built yet, so the test fails on any `ffmpeg` entry
  in an `electron-builder*.yml` filter unless `resources/licenses/MANIFEST.json` exists and marks
  ffmpeg `cleared: true` — the manifest condition is how 317 plugs in.

## Plan

1. D1 fetch script (needed by the spike), then D2 spike: measure A and B, write RESULT.md (AC1 —
   the gate for everything after it).
2. Main: D3 the ffmpeg process service (spawn, fixed args, push/finish/abort, `.part`), D4 the
   contract + wiring (four channels, flags, `onDispose`).
3. Renderer: D5 tier 3 in encoder selection, D6 `FfmpegSink` + VP9/PCM Matroska path in the controller.
4. Proof: D7 the `export-ffmpeg` engine case (AC2/AC3), D8 the unavailable flow, D9 release guard +
   system doc.

## Deliverables

- [x] **D1 — `npm run fetch:ffmpeg`.** New `scripts/fetch-ffmpeg.mjs` mirroring `scripts/fetch-7za.mjs`
      (same download/extract/verify shape): pinned BtbN GPL build per platform (`win32` →
      `resources/bin/ffmpeg.exe`, `linux` → `resources/bin/ffmpeg`), SHA-256 of the archive checked
      against a constant, refuses on mismatch, prints and writes `resources/bin/ffmpeg-LICENSE.txt`
      stating "GPL build (libx264) — not for distribution, L5 open". Add `"fetch:ffmpeg"` to
      `package.json` (NOT to any `package:*` script); `.gitignore` the binary, the licence note, and
      the temp dir next to the 7za lines. Test: `scripts/fetch-ffmpeg.test.mjs` (or the repo's script
      test location) › "a download whose hash differs is refused and leaves no binary".
- [x] **D2 — spike `spikes/313-ffmpeg-variant/`.** Harness in Electron (mirror
      `spikes/282-webcodecs-matrix/harness.mjs` + `main.mjs`): encode a synthetic canvas pattern via
      WebCodecs VP9 (`prefer-software`) into append-only Mediabunny Matroska with PCM audio, pipe into
      `resources/bin/ffmpeg` (`-c:v libx264 -c:a aac`), and separately variant B (I420 `rawvideo` on
      stdin). Measure frames/s for both at 1080p60 and 720p30 on the host; check the MP4 reads as
      `avc`+`aac` (`scripts/lib/mp4-probe.mjs`). `RESULT.md` records the chosen variant, the
      numbers, whether PCM-in-Matroska worked (else Opus), and the reason. No product code.
- [x] **D3 — main ffmpeg export service** `src/main/modules/replays/export-ffmpeg.ts` + test
      `export-ffmpeg.test.ts`. `createFfmpegExport({ spawn, fs, binaryPath, enabled, killTimeoutMs })`:
      `open(target)` refuses with `ffmpegDisabled` when `!enabled` (and never calls `spawn`), with
      `ffmpegMissing` when the binary does not exist; else `spawn(binaryPath, ffmpegArgs(partPath,
{fps, bitrate}), { stdio: ['pipe','ignore','pipe'], shell: false, windowsHide: true })`.
      `ffmpegArgs` is an exported pure function returning a fixed array: `-hide_banner -loglevel error
-f matroska -i pipe:0 -c:v libx264 -preset veryfast -b:v <n> -pix_fmt yuv420p -r <fps> -c:a aac
-b:a <n> -movflags +faststart -y <partPath>` — only validated integers come from the request.
      `push(handle, seq, bytes)`: unknown handle → `unknownHandle`; `seq` must be the next expected →
      else `outOfOrder`; resolves after `stdin.write` drains (backpressure). `finish`: end stdin, await
      exit 0, rename `.part` → target, else delete `.part` + `encodeFailed`. `abort`/`abortAll`: end
      stdin, `kill()` after `killTimeoutMs` (default 3000) if still alive, await `exit`, THEN unlink
      `.part` (Windows cannot unlink a file the child holds). Fake `spawn` + fake child in the test.
      Tests: "the argument array is fixed and carries only numbers from the request", "a push without
      an open export is refused", "an out-of-order push is refused", "with the flag off no process is
      spawned", "cancel ends stdin, kills after the timeout and deletes the partial file".
- [x] **D4 — contract + wiring.** `src/shared/modules/replays.ts` (+ schemas in
      `src/shared/replays/export-sink.ts` or a new `src/shared/replays/export-ffmpeg.ts`):
      `exportFfmpegOpen({ demoId, suggestedName, fps: int 1–240, videoBps: int, audioBps: int })` →
      `{ handle } | { cancelled }` (save dialog in main, reuse the sink's `pickSaveFile`);
      `exportFfmpegPush({ handle: uuid, seq: int ≥0, bytes: Uint8Array max 8 MiB })`;
      `exportFfmpegFinish({ handle })`; `exportFfmpegAbort({ handle })`. Extend
      `exportAudioFlags`' reply with `ffmpeg: 'off'|'missing'|'ready'` and `forceVideoTier`. Add
      `Q2L_EXPORT_FFMPEG` and `Q2L_EXPORT_FORCE_TIER` to `UiHarnessVar` (`src/main/lib/ui-harness.ts`);
      in `src/main/modules/replays/index.ts` create the service with `enabled = DEV_MODULES &&
harness.read('Q2L_EXPORT_FFMPEG') === '1'`, binary via `src/main/lib/resource-path.ts`
      (`bin/ffmpeg(.exe)`), register handlers, `onDispose(() => ffmpeg.abortAll())` (the before-quit
      path). Client functions in `src/renderer/src/modules/replays/client.ts`. Error keys in
      `src/renderer/src/modules/replays/locale/en.json`. Test: extend `export-ffmpeg.test.ts` ›
      "a push payload with a path or a bad size is refused by its schema" (parse the schemas).
- [x] **D5 — tier 3 in selection.** `src/renderer/src/modules/replays/export/encoder-choice.ts`:
      `chooseVideoEncoder(probe, platform, flags)` gains `{ tier: 'ffmpeg', codec: 'vp9-intermediate' }`
      when no AVC profile is usable (or `forceVideoTier === 'ffmpeg'`) and `flags.ffmpeg === 'ready'`;
      `missing` → `{ tier: 'unavailable', reasonKey: 'replays.export.unavailable.noFfmpeg' }`; `off` →
      the existing `noH264`. A forced tier never falls back. Update callers in `export-controller.ts`
      and `useExport.ts` to pass the flags (from `env.audioFlags()`). New key
      `replays.export.unavailable.noFfmpeg` in `locale/en.json` + i18n snapshot. Test
      `encoder-choice.test.ts` › "tier 3 is chosen only with the flag and a binary", "without the flag
      tier 3 is refused with the H.264 reason", "a missing binary shows its own reason".
- [x] **D6 — `FfmpegSink` + controller path.** New
      `src/renderer/src/modules/replays/export/ffmpeg-sink.ts`: a `WritableStream<SinkChunk>` that
      forwards append-only chunks to `exportFfmpegPush` with a running `seq`, at most 4 in flight
      (mirror `sink-stream.ts`; position must equal running offset, else error). In
      `export-controller.ts`, tier `ffmpeg` builds a Mediabunny `Output` with `MkvOutputFormat`
      (append-only) and VP9 `VideoSampleSource` (`prefer-software`) + PCM `AudioSampleSource`
      (variant per D2's RESULT.md), opens with `exportFfmpegOpen`, finishes/aborts with the ffmpeg
      channels; `ExportProgress.encoder` gets `tier: 'webcodecs' | 'polyfill' | 'ffmpeg'` and the
      dialog shows it. Test `export-controller.test.ts` › "a tier-3 export streams in order and reports
      encoder ffmpeg", "cancelling a tier-3 export aborts its handle".
- [x] **D7 — engine case `export-ffmpeg`.** `scripts/engine/test-engine.mjs` + `page/export-main.mjs`
      /`page/export.js`: case `--only export-ffmpeg` (skips with a clear note when
      `resources/bin/ffmpeg*` is missing) runs the D6 path with `Q2L_EXPORT_FFMPEG=1
Q2L_EXPORT_FORCE_TIER=ffmpeg`, main side bundles and uses `createFfmpegExport` from D3 (same
      bundling as the page's encoder entry), then reads the MP4 with Mediabunny `Input`
      (`scripts/lib/mp4-probe.mjs`): video codec `avc`, audio `aac`, duration within one frame of the
      range.
- [x] **D8 — flow `scripts/flows/replays-export-ffmpeg-unavailable.mjs`** (mirror
      `replays-export-audio-unavailable.mjs`): `Q2L_EXPORT_FORCE_TIER=ffmpeg` without
      `Q2L_EXPORT_FFMPEG`; open the export dialog (`ExportDialog.tsx`, no new component), assert the
      start control is disabled and the text "This system has no H.264 video encoder." is visible.
- [x] **D9 — release guard + doc.** New `src/main/release-guard-ffmpeg.test.ts`: reads every
      `electron-builder*.yml` and fails if any `extraResources` filter/`from` names `ffmpeg`, unless
      `resources/licenses/MANIFEST.json` exists with an ffmpeg entry `cleared: true`. Update the export
      section of `docs/systems/replays-module.md`: tier 3, the two variables (dev builds only),
      `fetch:ffmpeg`, the four channels, L5/L6 open → never shipped.

## Model Hints

- D3 → deliverable-hard: process lifecycle across platforms — a cancel that unlinks `.part` before
  the child exits fails on Windows, a kill without awaiting `exit` leaves an orphan ffmpeg, and
  backpressure that resolves before drain lets IPC outrun the pipe.
- Review: → default

## Acceptance Tests

- AC1 → artefact gate: `spikes/313-ffmpeg-variant/RESULT.md` exists with variant, 1080p60/720p30
  frames/s and reason (D2); `/build` checks the file before D3.
- AC2 → engine `npm run test:engine -- --only export-ffmpeg` › `avc` video + `aac` audio (D7).
- AC3 → engine `npm run test:engine -- --only export-ffmpeg` › duration within one frame (D7).
- AC4 → e2e `scripts/flows/replays-export-ffmpeg-unavailable.mjs` ›
  "replays-export-ffmpeg-unavailable" (D8); selection logic also in D5's test.
- AC5 → unit `src/main/modules/replays/export-ffmpeg.test.ts` › "with the flag off no process is
  spawned" (D3).
- AC6 → unit `src/main/modules/replays/export-ffmpeg.test.ts` › "cancel ends stdin, kills after
  the timeout and deletes the partial file" (D3).
- AC7 → unit `src/main/modules/replays/export-ffmpeg.test.ts` › "a push without an open export is
  refused", "an out-of-order push is refused", "a push payload with a path or a bad size is refused
  by its schema", "the argument array is fixed and carries only numbers from the request" (D3, D4).
- AC8 → unit `src/renderer/src/modules/replays/export/encoder-choice.test.ts` › "tier 3 is chosen
  only with the flag and a binary", "without the flag tier 3 is refused with the H.264 reason" (D5).
- AC9 → unit `scripts/fetch-ffmpeg.test.mjs` › "a download whose hash differs is refused and leaves
  no binary" (D1); the licence note file is written by the same script.
- AC10 → unit `src/main/release-guard-ffmpeg.test.ts` › "a builder config that packages ffmpeg
  fails while L5 is not cleared" (D9).
- AC11 → `npm run check:docs` plus review of `docs/systems/replays-module.md` (D9).
- Manual residue: playing an ffmpeg MP4 in the Windows player and in VLC — needs a desktop player
  UI, not automatable here.

## Done

Tier 3 of the export: with `Q2L_EXPORT_FFMPEG=1` (dev builds only) a system without H.264 encoding exports
through variant A - WebCodecs VP9 + PCM in append-only Matroska, pushed over four IPC channels into a
spawned ffmpeg (H.264 + AAC), written as `.part` and renamed on finish. `npm run fetch:ffmpeg` vendors the
pinned GPL build; the release guard fails any builder config that packages ffmpeg before L5 is cleared.

Change type: chore

Commit message: `313: exports fall back to ffmpeg behind a dev flag (fetch:ffmpeg, main service, four channels, tier 3 sink, engine case, release guard)`

Verification (narrow gate): build, lint, typecheck green; `npx vitest run --changed HEAD` 717 files / 8557 tests green; engine `node scripts/engine/test-engine.mjs --only export-ffmpeg` green (video avc 3.0000 s, audio aac 2.9670 s, range 3 s); flows `replays-export-ffmpeg-unavailable`, `replays-integrated-errors`, `replays-export-audio-unavailable` green. Review: stage 1 PASS, 5 findings fixed (audio-ffmpeg only with ffmpeg video tier, locale texts, schema bps cap = ffmpegArgs cap, stale NO_CLIENT_YET, doc), narrow gate re-run green.
AC -> test: AC1 RESULT.md (variant A: 147/97 fps vs B 132/53 at 720p30/1080p60); AC2/AC3 engine case; AC4 flow + encoder-choice test; AC5-AC7 export-ffmpeg.test.ts; AC8 encoder-choice.test.ts; AC9 fetch-ffmpeg.test.mjs; AC10 release-guard-ffmpeg.test.ts; AC11 replays-module.md. AC6's "no process left" is proven at unit level (await `exit` before unlink), not by a process-list check.
Manual residue: playing an ffmpeg MP4 in the Windows player and in VLC (needs a desktop player UI). `npm run check:docs` still reports broken `../concepts/integrated-demo-player.md` links in 311/312/S42 docs, not from this story.

Decisions (build):

- Variant A confirmed by the spike (A faster than B at both sizes; PCM-in-Matroska works, no Opus fallback needed).
- Pinned build: BtbN autobuild-2026-12-03-12-48, ffmpeg n8.1.4 GPL (SHA-256 verified against my own download of both archives).
- `-f mp4` added before the output in `ffmpegArgs`: a `.part` name gives ffmpeg no format to infer and `+faststart` needs mp4.
- The engine case is run with the space form `--only export-ffmpeg` (the script's convention; `--only=...` is not parsed, and npm via PowerShell swallows `--only`: use `node scripts/engine/test-engine.mjs`). Acceptance Tests lines updated.
- The engine page mirrors the controller's tier-3 output instead of running the whole controller (needs the player harness); audio tolerance is 1/fps plus one AAC frame (video exactly within 1/fps).
- Changelog: no entry - a developer-flag-only feature, never shipped, nothing user-visible.
- Fixed stale earlier-sprint reds in the gate: `replays-integrated-errors.mjs` fixed sleep replaced by an engine-position poll (story 312's flow); `areas.json` split `replays-export` out of `replays-integrated` (row cap 12); `src/main/js-yaml.d.ts` stub for the guard test.
- Unfixed notes: `NO_CLIENT_YET` still lists `exportOpen/Write/Finish/Abort` possibly stale; no test pins the `DEV_MODULES` gate in `index.ts` itself (pure helpers are tested).

tiers: D 9 / hard 1 · review default · cycles 1 · agents 12
