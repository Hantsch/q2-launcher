---
id: 314
title: I record a live clip of the playback
status: done # draft -> ready -> in-progress -> done
created: 2026-10-30
---

## Requirement

As a user I want to record what I see and hear during playback with one click, so that I can keep
a spontaneous moment without going through the export dialog.

Context:

- [concept §10.4](../../concepts/integrated-demo-player.md), the row "live clip (MediaRecorder)":
  optional and independent of the deterministic export.
- Live sound runs through an AudioWorklet ([[293]]); a `MediaStreamAudioDestinationNode` gives
  the audio track. The picture is `canvas.captureStream(fps)` of the engine canvas ([[290]]).
- Writing to disk goes through the export sink ([[299]]: save dialog, handle, positioned writes).
- MediaRecorder in Chromium can produce `video/mp4;codecs=avc1,mp4a.40.2` (assumption: check with
  `MediaRecorder.isTypeSupported` in Electron 43); the fallback is `video/webm;codecs=vp9,opus`.
- Constraints: `ClipRecorder` in `src/renderer/src/modules/replays/export/clip-recorder.ts` takes
  the canvas stream (30 fps) and the audio stream and holds the `ondataavailable` chunks
  (1 s timeslice). They go through `export.write` once a handle exists, until then into a bounded
  memory buffer (proposal: at most 10 minutes or 1 GB, then an automatic stop with a notice —
  asking for the handle before recording is worse ergonomically). No new IPC channel if
  `export.open/write/finish/abort` from [[299]] is generic; otherwise add one contract-first.
- Not in scope: a "last N seconds" ring buffer; an engine-mode clip (that would need screen
  capture); editing.
- The `CHANGELOG.md` line is one line under `## Unreleased`, or folded into the export entry.
- Depends on: [[293]], [[299]].

Expected manual residue: recording a clip of a real demo — smooth, sound in sync enough for live?

## Acceptance Criteria

- [x] **AC1** — In integrated mode with a demo playing, pressing "Clip" starts a recording.
- [x] **AC2** — While recording, the button shows the recording state and the running duration as
      visible text, not only as colour.
- [x] **AC3** — Pressing again opens the save dialog with a suggested name.
- [x] **AC4** — After confirming, the file read with Mediabunny `Input` has one video and one
      audio track, and its duration is within ± 0.5 s of the recording time
      (`npm run ui:flow -- replays-clip-record`, fake engine, 3 s recording).
- [x] **AC5** — When `MediaRecorder.isTypeSupported` refuses MP4, the recording is WebM
      (VP9/Opus), the save dialog suggests `.webm`, and no error is shown.
- [x] **AC6** — A recording ends cleanly and the save dialog follows when the demo ends, playback
      is stopped or the mode switches.
- [x] **AC7** — Cancelling the save dialog leaves no file behind.
- [x] **AC8** — In engine mode "Clip" is visibly disabled with the text "Clip recording is only
      available in integrated mode." (`replays.player.unavailable.clipEngineMode`;
      `npm run ui:flow -- replays-integrated-timeline`, engine-mode section).
- [x] **AC9** — `npx vitest run src/renderer/src/modules/replays/export/clip-recorder.test.ts`
      covers the MIME choice with the WebM fallback, the buffer limit and the stop at demo end.

## Open Questions

- ~~Buffer limit before the save dialog: 10 minutes / 1 GB, or other numbers?~~ Answered: 10 minutes / 1 GB (see Decisions).

## Decisions (Sprint)

- **Buffer limit: 10 minutes or 1 GB, whichever comes first, then an automatic stop with a toast
  and the save dialog.** The story's proposal; it bounds renderer memory well below what an
  Electron renderer tolerates while covering any spontaneous moment.
- **All chunks stay in memory until the user stops; the save dialog opens only then (AC3).** The
  handle is asked for after recording, so "write through `export.write` once a handle exists"
  reduces to sequential positioned writes after the pick — no mid-recording handle path.
- **No new channel: `export.open` gets an optional `container: 'mp4' | 'webm'` (default `mp4`).**
  The sink is otherwise generic; only the `.mp4`-only name schema and the hardcoded MP4 filter
  stand in the way, and `demoId` stays required because a clip always belongs to the playing demo.
- **AC8 is a step of the existing `replays-integrated-timeline` flow, not a new
  `replays-clip-engine-mode` flow.** That flow already walks engine mode and checks the
  Export/step reasons; a second launch for one assertion costs ~20 s on every full run.
- **AC5–AC7 are proven at unit level (`clip-recorder.test.ts`), not by extra flows.** MIME refusal,
  demo end/stop/mode switch and dialog cancel are injected conditions a flow cannot provoke
  cheaply, and the sink's cancel-before-file behaviour is already tested in main (299).
- **"Clip" is a word `Button` next to Export in `DemoTimeline`, with `aria-pressed` and a visible
  "Recording 0:03" label.** The kit has no toggle button and the design system wants word buttons
  for named actions; visible text satisfies AC2's "not only colour".
- **CHANGELOG gets its own line under `## Unreleased` / `### Added`.** A one-click clip is a
  distinct user feature from the export dialog, so folding it would hide it.

## Plan

1. Sink (shared + main): `exportOpenSchema` in `src/shared/replays/export-sink.ts` gains optional
   `container`; the suggested name must carry the matching extension; main
   (`src/main/modules/replays/index.ts:584-598`) picks the save-dialog filter per container.
2. Recorder (renderer): `audio-output.ts` exposes `captureStream()` (a
   `MediaStreamAudioDestinationNode` fed by the worklet node); the integrated session exposes the
   engine canvas and that stream. New `export/clip-recorder.ts` chooses MIME (MP4 → WebM),
   records with a 1 s timeslice into a bounded buffer, stops on demand / limit / demo end /
   session end / mode switch, then saves through the sink (open → positioned writes → finish;
   abort on failure; cancel writes nothing). A small zustand `clip-store.ts` holds state and
   elapsed time and subscribes to `playback-store` so the stop survives the timeline unmounting.
3. UI: "Clip" button in `DemoTimeline.tsx` beside Export, `clip` in `control-availability.ts`,
   `UnavailableHint` in engine mode, keys in `modules/replays/locale/en.json`, bundle snapshot.
4. Flows: new `scripts/flows/replays-clip-record.mjs`; engine-mode step in
   `replays-integrated-timeline.mjs`. Docs: `docs/systems/replays-module.md`, `CHANGELOG.md`.

## Deliverables

- **D1 — `export.open` accepts a WebM container.** `src/shared/replays/export-sink.ts`: add
  optional `container: z.enum(['mp4','webm'])` (default `'mp4'`) to the open payload; the
  `suggestedName` check (today `.mp4` only, :17-26) requires the extension that matches the
  container. `src/main/modules/replays/index.ts:585-589`: the save-dialog filter comes from the
  container (`MP4 video`/`*.mp4` or `WebM video`/`*.webm`, i18n-free filter names as today).
  `src/renderer/src/modules/replays/client.ts:398` `exportOpen` passes `container` through; the
  existing MP4 export keeps working unchanged (no `container` = mp4). Tests: extend the existing
  export-sink schema test and the main replays index test — "a webm open requires a .webm name"
  and "a webm open offers the WebM filter". Acceptance: typecheck + those tests green.
- **D2 — `ClipRecorder` records canvas + sound into a bounded buffer and saves through the sink.**
  `src/renderer/src/modules/replays/integrated/audio-output.ts`: add `captureStream(): MediaStream`
  to `AudioOutput` (lazily create a `MediaStreamAudioDestinationNode` on the private context and
  connect the worklet `node` to it as well as to `destination`); `integrated-session.ts` exposes
  `getClipSources(): { canvas, audio } | null` (canvas = the loader's `host.canvas`,
  `engine-loader.ts:43`). New `src/renderer/src/modules/replays/export/clip-recorder.ts`:
  `chooseClipMime(isTypeSupported)` → `video/mp4;codecs=avc1,mp4a.40.2` else
  `video/webm;codecs=vp9,opus` (container + extension derived); `ClipRecorder` takes
  `canvas.captureStream(30)` + the audio track, `start(1000)`, keeps chunks with running byte
  count and elapsed time, auto-stops at 10 min or 1 GiB (`reason: 'limit'`), `stop()` resolves
  only after the final `dataavailable` after `onstop` (never save before the last chunk).
  `save(sink, demoId, suggestedName)`: `open({container})`; on `cancelled` write nothing; else
  write chunks sequentially at a tracked offset, `finish`; `abort` on any write failure.
  New `src/renderer/src/modules/replays/export/clip-store.ts` (zustand): `idle | recording |
saving`, elapsed seconds; subscribes to `usePlaybackStore` and stops-then-saves when
  `integratedPhase` becomes `finished`, `session` becomes null, or `session.kind` leaves
  `integrated`; limit stop pushes a toast via `useLauncher.getState().pushToast`
  (`src/renderer/src/lib/toast.ts`) with key `replays.clip.limitReached`. Suggested name:
  `<demo base name>-clip.<ext>`. Tests in `clip-recorder.test.ts` (fake MediaRecorder, fake sink):
  "MP4 is chosen when supported, WebM otherwise", "a WebM clip suggests a .webm name and raises
  no error", "the recording stops itself at the buffer limit", "the demo ending stops and saves
  the clip", "stopping playback or leaving integrated mode stops and saves the clip", "a
  cancelled save dialog writes nothing", "the last chunk is written before finish".
- **D3 — "Clip" button with recording state and engine-mode reason.**
  `src/renderer/src/modules/replays/components/DemoTimeline.tsx` (beside Export, :555-575):
  word `Button` (kit `src/renderer/src/components/ui/Button.tsx`, variant as the Export button)
  with `aria-pressed`; label "Clip" when idle, "Recording 0:07" (`replays.clip.recording`,
  `{{time}}` m:ss) while recording, disabled while saving; clicks call `clip-store` start/stop.
  `src/renderer/src/modules/replays/control-availability.ts`: add `clip` (enabled only for
  `session.kind === 'integrated'`, reason `clipEngineMode`); render `UnavailableHint`
  (`components/UnavailableHint.tsx`, testid `replays-timeline-clip-reason`) exactly as Export does.
  Keys in `src/renderer/src/modules/replays/locale/en.json`: `replays.player.unavailable.clipEngineMode`
  = "Clip recording is only available in integrated mode.", `replays.clip.start` = "Clip",
  `replays.clip.recording`, `replays.clip.limitReached`; regenerate
  `src/renderer/src/i18n/__snapshots__/en.bundle.json`. Design: DS-S4/DS-N5 disabled-with-reason
  rule (`opacity-45`, visible reason text), no raw colours; recording state is text, not a red dot alone.
  Flows: new `scripts/flows/replays-clip-record.mjs` (mirror `replays-integrated-export.mjs`:
  fake engine env + `Q2L_UI_SAVE_FILE`, Mediabunny `Input` read-back) — play, click
  `replays-timeline-clip`, see "Recording", wait 3 s, click again, read the file: one video + one
  audio track, duration 3 s ± 0.5 s; add a step to `scripts/flows/replays-integrated-timeline.mjs`
  engine-mode section (:140-163) asserting `replays-timeline-clip` aria-disabled and the reason
  text. Register the new flow in `scripts/flows/areas.json` like its siblings.
- **D4 — Docs.** `docs/systems/replays-module.md` (export section, :41-43): the live clip path
  (ClipRecorder, MIME fallback, 10 min / 1 GB buffer, `container` on `export.open`).
  `CHANGELOG.md` `## Unreleased` / `### Added`: "- Record a live clip of integrated playback with
  one click." Acceptance: `npm run check:docs` shows no new failure from these files.

## Model Hints

- D2 → deliverable-hard: MediaRecorder's final `dataavailable` arrives after `stop()`, and the
  auto-stop triggers (demo end, session null, mode switch) fire from a store subscription while
  the timeline may already be unmounted — saving before the last chunk or double-saving on two
  triggers yields a truncated or duplicated file that passes a casual test.
- Review: → default

## Acceptance Tests

- AC1 → e2e `scripts/flows/replays-clip-record.mjs` › "replays-clip-record" (step: Clip starts recording)
- AC2 → e2e `scripts/flows/replays-clip-record.mjs` › "replays-clip-record" (step: button reads "Recording m:ss")
- AC3 → e2e `scripts/flows/replays-clip-record.mjs` › "replays-clip-record" (step: second press answers the save dialog via `Q2L_UI_SAVE_FILE`; suggested name) + unit `src/renderer/src/modules/replays/export/clip-recorder.test.ts` › "a WebM clip suggests a .webm name and raises no error" (name shape)
- AC4 → e2e `scripts/flows/replays-clip-record.mjs` › "replays-clip-record" (step: Mediabunny read-back, one video + one audio track, 3 s ± 0.5 s)
- AC5 → unit `src/renderer/src/modules/replays/export/clip-recorder.test.ts` › "MP4 is chosen when supported, WebM otherwise", "a WebM clip suggests a .webm name and raises no error"; unit export-sink schema test › "a webm open requires a .webm name"
- AC6 → unit `src/renderer/src/modules/replays/export/clip-recorder.test.ts` › "the demo ending stops and saves the clip", "stopping playback or leaving integrated mode stops and saves the clip"
- AC7 → unit `src/renderer/src/modules/replays/export/clip-recorder.test.ts` › "a cancelled save dialog writes nothing" (plus 299's main cancel test)
- AC8 → e2e `scripts/flows/replays-integrated-timeline.mjs` › "replays-integrated-timeline" (engine-mode step: Clip disabled + reason text)
- AC9 → unit `src/renderer/src/modules/replays/export/clip-recorder.test.ts` › "MP4 is chosen when supported, WebM otherwise", "the recording stops itself at the buffer limit", "the demo ending stops and saves the clip"
- manual residue: recording a clip of a real demo is smooth and its sound is in sync enough for a
  live clip — needs a real engine, real audio output and a human judging perceived A/V sync.

Coverage: AC1–AC4, AC8 → D3 (on D1+D2); AC5–AC7, AC9 → D2 (AC5 also D1); docs → D4.

## Done

Live clip of integrated playback: "Clip" button beside Export, `ClipRecorder` (MP4 with WebM fallback, 10 min / 1 GiB buffer, stop on demo end / stop / mode switch, one save), `clip-store`, `export.open` with optional `container`, flow `replays-clip-record`, engine-mode reason step, docs and changelog.

Change type: feat

Commit message: `314: live clip of integrated playback (Clip button, ClipRecorder MP4/WebM, export.open container, clip flow)`

Verification (narrow gate): build, lint, typecheck green; `vitest run --changed HEAD` 214 files / 2205 tests green; flows via `ui:flows -- --affected ... --shard=1/2,2/2` green for `replays-integrated-timeline`; `replays-clip-record` red once (1.5 s: the fake demo ended at 1.5 s and the clip correctly stopped), fixed in the flow (`setFakeDemoLength`), then green with `replays-integrated-timeline` and `replays-integrated-export` re-run singly after the review fixes. Review 1 (default): findings fixed (abort on any write/finish failure, video tracks stopped, Export locked while clipping, stale `exportOpen` doc); re-verified by the replays vitest suite, typecheck, lint and the three flows.
AC map: AC1-AC4 flow `replays-clip-record` passed; AC3/AC5 `clip-recorder.test.ts` + `export-sink.test.ts` "a webm open requires a .webm name" passed; AC6, AC7, AC9 `clip-recorder.test.ts` passed; AC8 `replays-integrated-timeline` engine-mode step passed.
Manual residue: smoothness and A/V sync of a clip of a real demo (needs real engine, real audio, a human).
Decisions: unfixed review notes - no timeout for a recorder that never fires stop/error (browser guarantees it), no unit test for the main-handler filter wiring (helper tested, flow covers the dialog), `ClipSink`/`ClipSources` stay local types since the shared `ExportSink` lacks `container`; Clip stays hidden in fullscreen like Export.
tiers: D 4 / hard 1 · review default · cycles 1 · agents 9
