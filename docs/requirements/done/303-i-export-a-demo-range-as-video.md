---
id: 303
title: I export a demo range as a video with progress and cancel
status: done # draft -> ready -> in-progress -> done
created: 2026-10-30
---

## Requirement

From the demo player I choose "Export video…", pick a range, a resolution and a frame rate, watch
the progress and can cancel at any time. In engine mode I see why export is not available there.

Context:

- [concept §10.3](../concepts/integrated-demo-player.md) (range export: seek, 500 ms pre-roll, end
  at `toMs` or `eof`), [concept §10.6](../concepts/integrated-demo-player.md) (progress and
  cancel), [concept §9.2](../concepts/integrated-demo-player.md) (export only in integrated mode,
  visible reason).
- Comment marks: `src/renderer/src/modules/replays/components/TimelineComments.tsx`,
  `src/shared/replays/demo-comments.ts`.
- UI kit: `src/renderer/src/components/ui/Modal.tsx`, `ProgressBar.tsx`, `RadioGroup.tsx`,
  `controls.tsx`.
- Controller from [[302]], sink from [[299]], resolution from [[301]].
- Constraints:
  - Components in the module: `export/ExportDialog.tsx` and `export/useExport.ts`. The states run
    idle → preparing → running → finishing → done | cancelled | failed.
  - A pure `resolveExportRange(selection, comments, durationMs)` lives in
    `src/shared/replays/export-config.ts`.
  - "Show in folder" uses a contract-first `export.reveal({ handle })` that stays valid for a
    while after `finish`; the renderer never sends a path.
  - Flow `scripts/flows/replays-integrated-export-dialog.mjs` uses the fake engine and
    `Q2L_UI_SAVE_FILE`.
  - The dialog follows `/renderer-guidelines` and `/design-tokens`: built on `Modal`, with a
    focus trap and a visible focus.
- Not in scope: sound options and bitrate or HUD presets ([[308]]); export in engine mode.
- Expected manual residue: with the real engine, export the range between two comments. Is it the
  right excerpt, does the progress look plausible, and does "Cancel" leave no file?
- Depends on: [[302]], [[297]].

## Acceptance Criteria

- [x] **AC1** — In engine mode with a demo playing, "Export video…" is visible and disabled, with
      the text "Export is only available in integrated mode."
      (`replays.player.unavailable.exportEngineMode`) next to it.
- [x] **AC2** — In integrated mode the dialog offers these range choices: whole demo, from the
      current position, between two comment marks, from–to.
- [x] **AC3** — The dialog offers resolution (1080p, 720p), frame rate (60, 30) and aspect ratio
      (16:9, 4:3).
- [x] **AC4** — The defaults are whole demo, 1080p60, 16:9.
- [x] **AC5** — While an export runs, the dialog shows frames x/y, percent, ETA and the encoder
      tier.
- [x] **AC6** — While an export runs, the timeline controls are locked, with a visible note.
- [x] **AC7** — "Cancel" ends the export after the current frame.
- [x] **AC8** — After a cancel, the target file does not exist.
- [x] **AC9** — After a cancel, playback stands paused at the position it had before the export.
- [x] **AC10** — Exporting the range 10–20 s at 30 fps gives an MP4 with 300 ± 1 frames.
- [x] **AC11** — In that MP4, the first frame shows demo time 10.0 s (the fake engine draws the
      frame number into its pattern).
- [x] **AC12** — A finished export shows "Done" with "Show in folder", which reveals the file
      through the handle.
- [x] **AC13** — When `chooseVideoEncoder` reports `unavailable`, "Start" is disabled and shows the
      reason text from [[302]].
- [x] **AC14** — `npx vitest run src/shared/replays/export-config.test.ts` covers every range kind
      and its edge cases.
- [x] **AC15** — `npm run ui:flow -- replays-integrated-export-dialog` passes for AC2–AC13.
- [x] **AC16** — `npm run ui:verify` reports no new axe violations.
- [x] **AC17** — `CHANGELOG.md` `## Unreleased` has one line: "Export a demo or a part of it as
      MP4 video".

## Open Questions

1. ~~Export defaults (concept open point F7): 1080p60, or 1080p30? Is the HUD on in exports?~~ answered → Decisions (Sprint)

## Decisions (Sprint)

- **(User)** Export defaults (F7): 1080p60 preset; HUD off by default (720p30 stays selectable).
- **HUD in this story:** the dialog has no HUD control; the export sets `scr_draw2d 0` for the capture
  and restores it afterwards — HUD options are [[308]]/[[310]], and the user's default is "off".
- **Sizes:** 1080p = 1920×1080 (16:9) / 1440×1080 (4:3); 720p = 1280×720 / 960×720 — the height is
  the preset, the aspect sets the width, all even as [[301]]'s `validateExportSize` requires.
- **Range input:** "from–to" takes two number inputs in seconds (step 0.1); no m:ss parser, and AC10
  is phrased in seconds.
- **Between two comment marks:** two `Select`s (start mark, end mark) listing `m:ss — text`; with
  fewer than two comments the radio stays visible, disabled, with the reason as visible text (DS-S4).
- **Range end:** "whole demo" and "from the current position" end at `eof`; with a known duration
  the frame total is `round((durationMs − fromMs)·fps/1000)`, otherwise the bar is indeterminate and
  shows "frame x" without y and ETA — the index usually has the duration, and a guessed y would lie.
- **Restore after an export:** on every terminal state (done, cancelled, failed) playback stands
  paused at the position it had before the export — AC9 asks it for cancel, and one rule is simpler
  than three.
- **Exporting lock lives in a small module store** (`export/export-store.ts`), read by the timeline
  — the lock crosses components, and component state cannot do that (`/renderer-guidelines`).
- **Dialog mid-flight:** `Modal preventClose` while preparing/running/finishing; the footer's
  "Cancel" cancels the export (DS-A6: Escape and scrim close it unless mid-flight).
- **Suggested file name:** `<demo stem>.mp4` for the whole demo, `<demo stem>_<from>-<to>s.mp4`
  (whole seconds) otherwise — a pure helper in `export-config.ts`.
- **`export.reveal` handle lifetime:** main keeps the last 8 finished handles (target path only) for
  30 min, then forgets them; an unknown handle answers `fail('replays.export.error.unknownHandle')`
  — bounded memory and no path ever reaches the renderer.
- **AC13 in the flow:** the flow overrides `VideoEncoder.isConfigSupported` in the page to answer
  `{ supported: false }` before opening the dialog — no product code, no harness env var.
- **AC11 proof:** the fake engine paints its `position_ms` as a black/white bit strip (big cells,
  survives H.264); the flow decodes the first MP4 frame with WebCodecs in the page and reads it —
  no OCR.
- **AC1 is a step in [[297]]'s `replays-integrated-timeline` flow**, which already walks engine mode;
  AC15 names AC2–AC13 for the new flow, and a second engine-mode launch would cost ~20 s forever.
- **AC17 is not tested:** a CHANGELOG line is a document fact, checked by `/build`'s changelog rule
  and the review.

## Plan

Builds on [[302]] (`export/export-controller.ts`, `encoder-choice.ts`, `sink-stream.ts`), [[299]]
(`export-sink.ts`, `exportOpen/Write/Finish/Abort`, `Q2L_UI_SAVE_FILE`), [[301]]
(`validateExportSize` in `export-config.ts`) and [[297]] (one `DemoPlayer` per session in
`playback-store.ts`, `capabilities`, `UnavailableHint`). Use their shipped names; where they differ
from this text, theirs win.

1. **Pure config** (`src/shared/replays/export-config.ts`): `resolveExportRange`, `exportSize`,
   `exportFrameCount`, `exportFileName`, `EXPORT_DEFAULTS`.
2. **Main:** contract-first `export.reveal({ handle })`; `export-sink.ts` keeps finished handles
   briefly and reveals through `app.os.showItemInFolder` (already harness-aware).
3. **Controller (hard):** range export in `export-controller.ts` — pause, absolute seek to
   `fromMs − 500`, 500 ms uncaptured steps, captured frames until `toMs`/`eof`, ~4 Hz progress,
   `AbortSignal` ends after the current frame → `output.cancel()` → `exportAbort` → capture end.
4. **State:** `export/useExport.ts` (idle → preparing → running → finishing → done | cancelled |
   failed), `export/export-store.ts` (lock), restore paused position; `DemoTimeline` locks with a note.
5. **Test harness bits:** fake-engine position strip, `scripts/lib/mp4-probe.mjs`.
6. **UI + flow:** `export/ExportDialog.tsx` (DS-A6, `#dialog-form`), the "Export video…" trigger with
   its engine-mode reason, flow `replays-integrated-export-dialog`, ui:verify screen, CHANGELOG.

Order D1 → D2 → D3 → D4 → D5 → D6. `docs/systems/replays-module.md` is updated in D2 (handler) and
D4 (export state and lock).

## Deliverables

- **D1 — Pure export config.** In `src/shared/replays/export-config.ts` (created by [[301]] with
  `validateExportSize`; create it if absent) add, pure (no node/DOM):
  - `type ExportResolution = '1080p' | '720p'`, `ExportFps = 60 | 30`, `ExportAspect = '16:9' |
    '4:3'`; `EXPORT_DEFAULTS = { range: { kind: 'whole' }, resolution: '1080p', fps: 60, aspect:
    '16:9' }`.
  - `exportSize(resolution, aspect)` → 1920×1080 / 1440×1080 / 1280×720 / 960×720.
  - `type ExportRangeSelection = { kind: 'whole' } | { kind: 'fromCurrent'; positionMs } | { kind:
    'betweenComments'; fromAtMs; toAtMs } | { kind: 'fromTo'; fromMs; toMs }`.
  - `resolveExportRange(selection, comments: readonly SidecarComment[], durationMs: number | null)`
    → `Outcome<{ fromMs: number; toMs: number | null }>` (`null` = until `eof`). Rules: whole →
    `{0, null}`; fromCurrent → `{positionMs, null}`; betweenComments → both `atMs` must be in
    `comments` (else `fail('replays.export.error.commentMissing')`), ordered so from < to; fromTo →
    clamp `from` to ≥ 0 and `to` to ≤ `durationMs` when known; `to − from < 1000 / 30` (less than one
    frame) or `from ≥ durationMs` → `fail('replays.export.error.emptyRange')`.
  - `exportFrameCount({ fromMs, toMs }, fps, durationMs)` → `round((end − fromMs)·fps/1000)` with
    `end = toMs ?? durationMs`, or `null` when neither is known.
  - `exportFileName(demoFileName, range)` → `<stem>.mp4` for `{0, null}`, else
    `<stem>_<floor(from s)>-<ceil(to s)>s.mp4` (`<stem>_<from>-end.mp4` for `null`).
  - Tests in `src/shared/replays/export-config.test.ts` (one `it` per behaviour, see Acceptance
    Tests): every range kind, clamping, the comment-missing and empty-range failures, swapped comment
    order, unknown duration, the four sizes, frame counts (10–20 s at 30 fps = 300), file names.
  `SidecarComment` is `{ atMs, text }` from `src/shared/replays/sidecar.ts`; `Outcome`/`fail` from
  the shared outcome helper the module already uses. Keys go into
  `src/renderer/src/modules/replays/locale/en.json`.

- **D2 — `export.reveal` through the handle.** Contract-first: add `exportReveal: 'export.reveal'` to
  `REPLAYS_HANDLERS` in `src/shared/modules/replays.ts` with a zod payload `{ handle: string }`
  (mirror [[299]]'s `exportFinish` schema next to it) and result `Outcome<void>`. In
  `src/main/modules/replays/export-sink.ts`: on a successful `finish`, move the handle into a
  "finished" map `{ targetPath, finishedAt }`, bounded to the last 8 entries and 30 min; `reveal`
  looks there and calls `app.os.showItemInFolder(targetPath)` (`src/main/services/os.ts`, which under
  the UI harness records into `ui-harness-revealed.json` instead of opening a window — mirror
  `demos.reveal` in `src/main/modules/replays/index.ts`); an open, aborted, unknown or expired handle
  answers `fail('replays.export.error.unknownHandle')`. Register the handler where the other export
  handlers are registered. Tests in `src/main/modules/replays/export-sink.test.ts`: "reveal shows the
  finished export's file", "reveal refuses an unknown, aborted or expired handle" (fake clock),
  "only the last 8 finished exports can be revealed". `handler-coverage.test.ts` must stay green.
  Add `export.reveal` to the handler list in `docs/systems/replays-module.md`.

- **D3 — Range export in the controller.** In `src/renderer/src/modules/replays/export/export-controller.ts`
  ([[302]]) the run takes `{ range: { fromMs, toMs | null }, width, height, fps, durationMs, signal:
  AbortSignal, onProgress }` (extend 302's signature; keep its existing tests green). Sequence: send
  `pause`, absolute `seek` to `max(0, fromMs − 500)`, wait until `seeking` is false; capture begin;
  step uncaptured until engine time ≥ `fromMs` (the 500 ms pre-roll, no `VideoFrame`); then frame `i`
  steps to `fromMs + round((i+1)·1000/fps)` cumulative so the first captured frame shows `fromMs`
  exactly and time does not drift; stop when engine time ≥ `toMs` or state `eof`; frame total from
  D1's `exportFrameCount`. Progress `{ frame, frames | null, elapsedMs, etaMs | null, encoder }` at
  most every 250 ms plus once at the end. Cancel: check `signal.aborted` only between frames, so the
  current frame completes; then `output.cancel()`, `exportAbort({ handle })`, capture end; resolve
  `{ kind: 'cancelled' }`. Any thrown error → abort + capture end → `{ kind: 'failed', key }`. Capture
  sets `scr_draw2d 0` for the run and restores the prior value. Tests in
  `src/renderer/src/modules/replays/export/export-controller.test.ts` with a fake engine/encoder/sink
  (helpers from `src/test-support/` or 302's fakes): see Acceptance Tests.

- **D4 — Export state, lock and restore.** New `src/renderer/src/modules/replays/export/export-store.ts`
  (zustand: `phase: 'idle' | 'preparing' | 'running' | 'finishing' | 'done' | 'cancelled' | 'failed'`,
  `progress`, `handle`, `errorKey`, selector `locked = preparing|running|finishing`). New
  `export/useExport.ts`: `probe(width, height, fps)` runs [[302]]'s `chooseVideoEncoder` and exposes
  `{ tier } | { tier: 'unavailable', reasonKey }`; `start(options)` records the player's
  `positionMs`, calls `exportOpen({ demoId, suggestedName: exportFileName(...) })` (`cancelled` →
  back to idle), runs D3's controller, `finish` → done with the handle; `cancel()` aborts the
  controller's `AbortController`; on every terminal state it sends `pause` and an absolute `seek` to
  the recorded position through the session's `DemoPlayer`; `reveal()` calls `exportReveal({ handle
  })`. In `components/DemoTimeline.tsx` read `locked`: every timeline control (play/pause, jumps,
  seek bar, speed, step, comment marks) is disabled and a visible note
  `replays.export.timelineLocked` ("Timeline locked while exporting") shows under the bar. Tests in
  `export/useExport.test.ts`: "a cancelled export leaves playback paused where it was", "a
  dismissed save picker returns to idle", "the timeline is locked from preparing until a terminal
  state". Add the export states and the lock to `docs/systems/replays-module.md`.

- **D5 — Test harness: readable position and MP4 probe.** In
  `src/renderer/src/modules/replays/integrated/fake-engine.ts`, unless [[302]] already made it
  machine-readable: paint `position_ms` each frame as a 24-bit strip (24 cells ≥ 32×32 px,
  black = 0 / white = 1) along the top edge, plus a pure `readPositionStrip(rgba, width, height)`
  decoder exported next to it, with a unit test "the position strip reads back the painted time" in
  `integrated/fake-engine.test.ts`. New `scripts/lib/mp4-probe.mjs` (or extend [[302]]'s read-back
  helper if it already lives in `scripts/lib/`): `videoPacketCount(path)` and `firstFrameRgba(page,
  path)` — Mediabunny `Input` in Node yields the decoder config and first packet, `page.evaluate`
  decodes it with `VideoDecoder` onto an `OffscreenCanvas` and returns RGBA. Ensure the integrated
  replays fixture demo has a known duration ≥ 30 s (`scripts/lib/fixture.mjs`,
  `writeReplaysIntegratedFixture`).

- **D6 — The dialog, its trigger and the flow.** Archetype DS-A6 dialog, reference
  `src/renderer/design.html#dialog-form`; `Modal size="md"`, title "Export video", footer
  right-aligned: `ghost` Cancel first, `primary` Start last. Need → component: range choice →
  `RadioGroup` + `Radio` (whole / from current position / between two comment marks / from–to);
  mark pick → `Field` + `Select`; from/to seconds → `Field` + `Input type="number"`; resolution, frame
  rate, aspect → `RadioGroup` each; progress → `ProgressBar` + a `KeyValue` block (frames x/y,
  percent, ETA m:ss with the timeline's formatter, encoder tier label `replays.export.encoder.<tier>`);
  unavailable reason → visible text under the disabled Start (`reasonKey` from D4's probe); done →
  "Done" + `Button` "Show in folder" (`reveal()`) + Close. Disabled-with-reason follows DS-S4. New
  `src/renderer/src/modules/replays/export/ExportDialog.tsx` built on `useExport`, defaults from
  `EXPORT_DEFAULTS`, `preventClose` while locked. Trigger: an "Export video…" `Button` in the player
  controls (`components/DemoTimeline.tsx`, end of the control row); when `capabilities.export` is
  false it is disabled with [[297]]'s `UnavailableHint` showing
  `replays.player.unavailable.exportEngineMode` = "Export is only available in integrated mode.".
  All labels in `src/renderer/src/modules/replays/locale/en.json`. New flow
  `scripts/flows/replays-integrated-export-dialog.mjs` (mirror `replays-integrated-canvas.mjs`:
  `REPLAYS_INTEGRATED_VARIANT`, `writeReplaysIntegratedFixture`, `Q2L_UI_SAVE_FILE` under
  `.ui-verify/`), steps as in Acceptance Tests, using D5's helpers; register it in
  `scripts/flows/areas.json` (replays area, not smoke). Add a step to
  `scripts/flows/replays-integrated-timeline.mjs` (engine mode): the export trigger is disabled with
  its reason. Add a `replays-export-dialog` dialog entry to `scripts/lib/screens.mjs`
  (docs/UI-VERIFICATION.md "How to add a dialog entry"). `CHANGELOG.md` `## Unreleased` › `### Added`:
  "Export a demo or a part of it as MP4 video".

## Model Hints

- D3 → deliverable-hard — the frame-time arithmetic decides AC10/AC11 (an off-by-one in pre-roll or
  cumulative stepping gives 299/301 frames or a first frame at 9.5 s or 10.033 s), and cancel must
  release the encoder, the sink handle and the capture in the right order or a `.part` file and a
  fixed-size canvas survive.
- Review: → default

## Acceptance Tests

- AC1 → e2e `scripts/flows/replays-integrated-timeline.mjs` › "in engine mode Export video is
  disabled with its reason" _(D6)_
- AC2 → e2e `scripts/flows/replays-integrated-export-dialog.mjs` › "the dialog offers four range
  choices" _(D6)_
- AC3 → e2e `scripts/flows/replays-integrated-export-dialog.mjs` › "the dialog offers resolution,
  frame rate and aspect" _(D6)_
- AC4 → e2e `scripts/flows/replays-integrated-export-dialog.mjs` › "the dialog opens on whole demo
  at 1080p60 16:9" _(D6)_
- AC5 → e2e `scripts/flows/replays-integrated-export-dialog.mjs` › "a running export shows frames,
  percent, ETA and encoder" _(D6)_
- AC6 → e2e `scripts/flows/replays-integrated-export-dialog.mjs` › "the timeline is locked with a
  note while exporting" _(D6)_; unit `src/renderer/src/modules/replays/export/useExport.test.ts` ›
  "the timeline is locked from preparing until a terminal state" _(D4)_
- AC7 → unit `src/renderer/src/modules/replays/export/export-controller.test.ts` › "an abort during
  a frame finishes that frame and steps no further" _(D3)_
- AC8 → e2e `scripts/flows/replays-integrated-export-dialog.mjs` › "a cancelled export leaves no
  file" (neither target nor `.part`) _(D6)_; unit `export-controller.test.ts` › "a cancel aborts the
  sink handle and ends the capture" _(D3)_
- AC9 → e2e `scripts/flows/replays-integrated-export-dialog.mjs` › "after a cancel the demo stands
  paused where it was" _(D6)_; unit `useExport.test.ts` › "a cancelled export leaves playback
  paused where it was" _(D4)_
- AC10 → e2e `scripts/flows/replays-integrated-export-dialog.mjs` › "a 10–20 s export at 30 fps has
  300 frames" _(D6)_; unit `export-controller.test.ts` › "a 10 s range at 30 fps captures exactly
  300 frames" _(D3)_
- AC11 → e2e `scripts/flows/replays-integrated-export-dialog.mjs` › "the first exported frame shows
  demo time 10.0 s" _(D6)_; unit `export-controller.test.ts` › "capture starts at the range start
  after an uncaptured 500 ms pre-roll" _(D3)_
- AC12 → e2e `scripts/flows/replays-integrated-export-dialog.mjs` › "Done reveals the exported file
  in its folder" (reads `ui-harness-revealed.json`) _(D6)_; unit
  `src/main/modules/replays/export-sink.test.ts` › "reveal shows the finished export's file" and
  "reveal refuses an unknown, aborted or expired handle" _(D2)_
- AC13 → e2e `scripts/flows/replays-integrated-export-dialog.mjs` › "without H.264 Start is
  disabled with the reason" _(D6)_
- AC14 → unit `src/shared/replays/export-config.test.ts` › "whole demo runs to the end", "from the
  current position runs to the end", "between two marks takes them in time order", "a mark that is
  not a comment is refused", "from–to is clamped to the demo", "a range shorter than a frame is
  refused", "an unknown duration leaves the end open", "10–20 s at 30 fps is 300 frames", "sizes
  per resolution and aspect", "file names carry the range" _(D1)_
- AC15 → e2e `npm run ui:flow -- replays-integrated-export-dialog` (the flow above) _(D6)_
- AC16 → e2e `npm run ui:verify` with the `replays-export-dialog` dialog entry _(D6)_
- AC17 → no test: a CHANGELOG line, checked by `/build`'s changelog rule and the review _(D6)_
- Manual residue: with the real engine, export the range between two comments — right excerpt,
  plausible progress, and "Cancel" leaves no file. Needs real game data and a human eye on the
  picture; the fake engine cannot show whether the excerpt is "right".

## Done

Range export is in: pure config (`export-config.ts`: range resolution, sizes, frame count, file name), `export.reveal` through a bounded finished-handle map, `runRangeExport` (pause, seek, 500 ms pre-roll, absolute-time frame stepping, cancel after the current frame), `export-store`/`useExport` (phases, timeline lock, paused restore, unmount cancel), the `ExportDialog` plus an "Export video…" trigger (disabled with its reason in engine mode), a fake-engine position strip, `mp4-probe.mjs`, and the flow `replays-integrated-export-dialog`.

Change type: feat

Commit message: `303: demo range export as MP4 - export-config, export.reveal, runRangeExport, useExport + lock, ExportDialog, fake-engine position strip, flow replays-integrated-export-dialog`

Verification (narrow gate): `npm run build`, `typecheck`, `lint` green; design-scan no hit on a changed line; `npx vitest run --changed HEAD` 207 files / 2087 tests green; `ui:flows --affected <export-dialog, timeline> --parallel=4` shard 1/2 57/57 and a second run of the selection 56/56 green (a first run of shard 2/2 hit the 10-minute call limit: INCONCLUSIVE, rerun green); `ui:verify` 62/62 screens, 0 critical/serious axe (the one moderate is `config-conflict-dialog`, existing, not this story). Flows need the dev build (`npm run build:dev`): the production build hides Mods and fails mods flows.
AC → test as verified: AC1 timeline flow step; AC2–6, AC8–13 export-dialog flow steps; AC6/9 `useExport.test.ts`; AC7/8/10/11 `export-controller.test.ts`; AC12 `export-sink.test.ts`; AC14 `export-config.test.ts`; AC15/16 flow + ui:verify (`replays-export-dialog` clean); AC17 CHANGELOG line.
Manual residue: real-engine export between two comments (right excerpt, plausible progress, cancel leaves no file).
Not run: nothing needing Docker; real-engine behaviour of step(0) when the seek lands exactly on `fromMs` is unverified.

Decisions: dialog has no HUD control, export sets `scr_draw2d 0` and restores `2` (engine cannot read a cvar; the first build restored 1, caught in review); `runRangeExport` sits beside 302's legacy `runVideoExport` (still used by the harness); `finishing` is inferred from a progress report with frame >= frames; Stop/cinema/fullscreen also lock during export; range error stays a `role=alert` paragraph (spans two inputs, `Field` error does not announce); `Frames` label shared as `common.label.frames`.
Review: 1 cycle (FAIL on HUD restore value, late abort, locks, probe-pending Start, dead code; all fixed, narrow gate re-run).

tiers: D 6 / hard 1 · review default · cycles 1 · agents 14
