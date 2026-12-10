---
id: 308
title: I choose export options
status: done # draft -> ready -> in-progress -> done
created: 2026-10-30
---

## Requirement

As a user I want to choose HUD, sound, quality, speed and file name when I export, so that I get
a video that fits its purpose: a highlight clip without HUD, a small video to share, slow motion.

Context:

- Step mode and speed in [concept §10.1](../../concepts/integrated-demo-player.md), `HudOptions` in
  [concept §9.1](../../concepts/integrated-demo-player.md), open question F7 (defaults) in the
  concept's open points.
- Extends the export dialog from [[303]] (range, resolution, fps, progress, cancel).
- Demo name templates already exist (`src/shared/replays/name-template.ts`,
  `src/main/modules/replays/name-templates.ts`); the export file name template uses the same
  placeholder mechanism.
- Persistence goes through the `replays` slot (`src/main/modules/replays/persisted.ts`,
  forgiving parse), through a new handler pair `exportOptionsRead/Write` written contract-first in
  `src/shared/modules/replays.ts`.
- Constraints: `ExportOptions` (zod) in `src/shared/replays/export-options.ts`:
  `{ hud: 'asPlayback' | 'off' | 'noStatusbar', audio: boolean, preset: 'small' | 'standard' | 'high', speed: 0.5 | 1 | 2, nameTemplate: string }`,
  defaults `asPlayback` / `true` / `standard` / `1` (an assumption until F7 is answered). Proposed
  presets for H.264 1080p60: small 4 Mbit/s + 128 kbit/s, standard 12 + 192, high 24 + 192,
  scaled for 720p. HUD and speed are set by `ExportController` through the bridge before
  `q2l_capture_begin` and reset at `q2l_capture_end` — no lasting cvar change.
- Not in scope: POV choice (MVD2, [[319]]), free bitrate input, containers other than MP4, the
  playback HUD options themselves ([[310]]).
- The `CHANGELOG.md` line is folded into the existing export entry, not a new one.
- Depends on: [[303]].

Expected manual residue: comparing the presets visually (artefacts at "small").

## Acceptance Criteria

- [x] **AC1** — With "HUD" set to off in the export dialog, the export renders with
      `scr_draw2d 0`, and a golden frame of the test demo shows no HUD pixel area
      (`npm run test:engine -- --only=export-options`).
- [x] **AC2** — After an export with HUD off, the playback HUD setting is unchanged.
- [x] **AC3** — With "Sound" off, the MP4 has no audio track (Mediabunny `Input`:
      `getAudioTracks()` is empty) and audio capture does not run.
- [x] **AC4** — The presets {small, standard, high} use exactly their fixed video and audio
      bitrates (unit test of the preset table in `src/shared/replays/export-options.test.ts`).
- [x] **AC5** — A preset the encoder probe rejects is visibly disabled, with its reason as text.
- [x] **AC6** — At speed 0.5× or 2× the video duration is the range duration ÷ speed (± 1 frame)
      and the engine runs with `timescale` set to that value.
- [x] **AC7** — A file name template such as `{demo}_{from}-{to}_{res}` resolves to the name
      suggested in the save dialog, with no path separators or illegal characters, ending in
      `.mp4` (unit test).
- [x] **AC8** — Options chosen once are pre-filled the next time the dialog opens, also after a
      restart (`npm run ui:flow -- replays-export-options`).
- [x] **AC9** — An unreadable stored `exportOptions` value falls back to the defaults (unit test
      in `src/main/modules/replays/persisted.test.ts`).

## Open Questions

1. ~~F7: which defaults — 1080p60 or 1080p30, HUD on or as in playback?~~ answered → Decisions
   (Sprint)
2. ~~Sound at speed ≠ 1: should sound be visibly disabled for speed ≠ 1?~~ answered → Decisions
   (Sprint)

## Decisions (Sprint)

- **(Pre-decided) F7 defaults:** 1080p at 30 fps (60 fps stays selectable), HUD "as in playback";
  this supersedes [[303]]'s 1080p60 / HUD-off default, so 303's flow step for the defaults changes
  with it.
- **(Pre-decided) Sound at speed ≠ 1** stays enabled with the engine's pitch shift and is never
  disabled for speed — slow motion with shifted sound is still a usable clip.
- **Persisted options also carry resolution, fps and aspect** (`ExportOptions` = those three plus
  the story's five fields); the range never persists — a user who picks 720p to share expects it
  back next time, while a range belongs to one demo.
- **HUD "as in playback" sends no HUD cvar at all**; "off" sets `scr_draw2d 0` and "no status bar"
  `scr_draw2d 1` before the capture — the export then shows exactly what the playback shows.
- **HUD restore value comes from `ExportEnv.playbackDraw2d()`**, which returns 2 until [[310]] wires
  its persisted `HudOptions` into it — the engine cannot read a cvar back (303) and 310 is built
  after this story.
- **Speed is always set before the capture and restored to the session's speed after it**
  (`usePlaybackStore` `session.speed`) — the user may be watching at 4×, so even a 1× export must
  set 1.
- **Preset table is twelve fixed rows** (Mbit/s, small / standard / high): 1080p60 4 / 12 / 24,
  1080p30 3 / 8 / 16, 720p60 2 / 6 / 12, 720p30 1.5 / 4 / 8; audio small 128 kbit/s, standard and
  high 192 — the 1080p60 row is the story's, the others scale ≈2/3 for 30 fps and ≈1/2 for 720p,
  and a literal table is what AC4 can pin exactly.
- **Aspect does not change the bitrate** — 4:3 only gets slightly more bits per pixel, and the
  table stays twelve rows.
- **`exportBitrate()` (302's formula) is removed**; the controller and the probe take the preset's
  bitrate — two bitrate sources would drift.
- **Each preset is probed separately** (video `isConfigSupported` at its bitrate; with Sound on, also
  [[306]]'s audio probe at its audio bitrate); a rejected preset is a disabled `Radio` with
  `replays.export.unavailable.preset` = "Your encoder does not accept this quality." as visible text
  (DS-S4) — AC5 asks for the reason per preset.
- **A rejected chosen preset falls back** to the highest available preset below it, else the lowest
  above; if none is available, 303's `noH264` reason disables Start as before — the dialog never
  starts with a preset the encoder refuses.
- **File-name tokens:** `{demo}` (file stem), `{from}` / `{to}` (whole seconds, floor / ceil; an open
  end renders the known duration, else `end`), `{res}` (`1080p`/`720p`), `{fps}`, `{speed}`
  (`0.5x`/`1x`/`2x`); default template `{demo}_{from}-{to}` — the facts the dialog already has, and
  a default close to 303's names.
- **Same placeholder mechanism, one parser:** the `{…}` splitting in `compileNameTemplate` is
  extracted and reused, and the existing `replays.nameTemplate.error.{empty,unclosedBrace,strayBrace,unknownToken}`
  keys are reused — a second brace parser would be a copy.
- **Sanitising:** after rendering, `/`, `\`, `<>:"|?*` and control characters become `_`, trailing
  dots/spaces are trimmed, a reserved device name gets a `_` prefix, the stem is capped at 120
  characters, a trailing `.mp4` in the template is not doubled, an empty result falls back to the
  demo stem — reusing `src/shared/replays/file-name-rules.ts`.
- **An invalid template** shows its error under the field and disables Start; the field's hint shows
  the resolved name live — the user sees the file name before the save dialog.
- **Options are written on Start, not on every change** — "chosen once" means used for an export;
  closing the dialog without exporting keeps the stored choice.
- **Forgiving parse is per field:** a bad field falls back to its own default, a non-object to all
  defaults, a stored template that fails validation to the default template — one corrupt field
  must not erase the user's other choices.
- **Controls:** HUD, quality and speed → `RadioGroup`; Sound → `Switch` (reuse [[306]]'s Sound
  control if it already exists); template → `Field` + `Input`; all in a new
  `export/ExportOptionsFields.tsx` — the dialog is already 375 lines.
- **AC1's "no HUD pixel area"** means: the engine-lane case renders the same frame with HUD normal
  and off, at least one pixel in the bottom status-bar band (rows 432–479 at 640×480) differs, and
  the HUD-off frames match their own golden file — that proves the HUD was there and is gone, and
  the golden file guards it afterwards.
- **One new flow** `replays-export-options` walks AC2/3/5/6/8 on one path; restart = a second launch
  on the same userData, as `scripts/flows/news-feed.mjs` does.
- **Legacy `ExportOptions` type in `export-controller.ts` is renamed `VideoExportOptions`** — the
  shared zod type takes the name the story gives it.
- **CHANGELOG** is folded into the existing line "Export a demo or a part of it as MP4 video", e.g.
  "…, with HUD, sound, quality, speed and file name options" — no new entry, as the story says.

## Plan

Builds on [[303]] (`export-config.ts`, `runRangeExport`, `useExport`, `ExportDialog`), [[305]]/[[306]]
(audio flag, AAC tiers, audio probe) and [[304]] (engine lane `scripts/engine/test-engine.mjs`).
Their shipped names win where they differ from this text.

1. **Shared (D1):** `src/shared/replays/export-options.ts` — zod `ExportOptions`, defaults, preset
   table, file-name template render/validate; brace splitter extracted from `name-template.ts`;
   `exportFrameCount` gains `speed`.
2. **Contract + main (D2):** `exportOptions.read/write` contract-first, `exportOptions` field in the
   `replays` slot with per-field forgiving parse, renderer client wrappers.
3. **Controller (D3, hard):** `runRangeExport` takes HUD, speed, bitrates; speed-aware stepping;
   HUD/speed bracket around the capture, restored on every exit; probe per bitrate.
4. **Renderer state (D4):** `useExport` resolves preset bitrates, file name, playback HUD/speed,
   per-preset availability; `useExportOptions` reads/writes the stored options.
5. **UI + flow (D5):** `ExportOptionsFields.tsx` in `ExportDialog`, new flow
   `replays-export-options`, 303's default step to 1080p30, CHANGELOG fold.
6. **Engine lane (D6):** case `export-options` with HUD-off golden file.

Order D1 → D2 → D3 → D4 → D5 → D6. `docs/systems/replays-module.md` is updated in D2 (handlers,
slot field) and D3 (HUD/speed bracket).

## Deliverables

- [x] **D1 — Pure export options.** New `src/shared/replays/export-options.ts` (pure: no node, DOM,
      electron):
  - zod `exportOptionsSchema` / type `ExportOptions` = `{ resolution: '1080p' | '720p', fps: 60 | 30,
aspect: '16:9' | '4:3', hud: 'asPlayback' | 'off' | 'noStatusbar', audio: boolean, preset:
'small' | 'standard' | 'high', speed: 0.5 | 1 | 2, nameTemplate: string (1–200 chars) }`; reuse
    `ExportResolution`/`ExportFps`/`ExportAspect` from `src/shared/replays/export-config.ts`.
  - `EXPORT_OPTIONS_DEFAULTS` = `1080p`, `30`, `16:9`, `asPlayback`, `true`, `standard`, `1`,
    `'{demo}_{from}-{to}'`.
  - `EXPORT_PRESETS` and `presetBitrates(preset, resolution, fps)` → `{ videoBps, audioBps }` from
    this fixed table (Mbit/s small / standard / high): 1080p60 4 / 12 / 24, 1080p30 3 / 8 / 16,
    720p60 2 / 6 / 12, 720p30 1.5 / 4 / 8; audio small 128 000, standard and high 192 000 bit/s.
  - `hudDraw2d(hud)` → `null` for `asPlayback`, `0` for `off`, `1` for `noStatusbar`.
  - Extract the `{…}` splitting loop of `compileNameTemplate` in `src/shared/replays/name-template.ts`
    into an exported `splitTemplatePieces(text)` (literal / token pieces, or refusal
    `unclosedBrace`/`strayBrace` with `position`); `compileNameTemplate` uses it unchanged in
    behaviour (its tests stay green).
  - `validateExportNameTemplate(text)` → refusal with `replays.nameTemplate.error.empty`,
    `.unclosedBrace`, `.strayBrace`, `.unknownToken` (`{ token }`); tokens `demo`, `from`, `to`,
    `res`, `fps`, `speed`.
  - `renderExportFileName(template, { demoFileName, range: { fromMs, toMs | null }, durationMs,
resolution, fps, speed })` → `<name>.mp4`: `{demo}` = stem without `.dm2`/`.dm2.gz`/`.mvd2`,
    `{from}` = floor seconds, `{to}` = ceil seconds of `toMs ?? durationMs`, else `end`, `{speed}` =
    `0.5x`/`1x`/`2x`; then replace `/`, `\`, every char `firstInvalidChar` flags, with `_`; trim
    trailing dots/spaces (`endsWithDotOrSpace`); `_` prefix on `reservedNameIn`; cap at 120 chars;
    strip one trailing `.mp4` (case-insensitive) before appending `.mp4`; empty → stem. Helpers from
    `src/shared/replays/file-name-rules.ts`.
  - `src/shared/replays/export-config.ts`: `exportFrameCount(range, fps, durationMs, speed = 1)` →
    `round((end − from)·fps / (1000·speed))`.
  - Tests in new `src/shared/replays/export-options.test.ts`: "each preset has its fixed video and
    audio bitrate" (all 12 rows), "a file name template resolves to a safe .mp4 name"
    (`{demo}_{from}-{to}_{res}` for `duel.dm2`, 10–20 s, 1080p → `duel_10-20_1080p.mp4`; separators
    and illegal chars → `_`; `.mp4` not doubled; open end → `end`; reserved name prefixed),
    "an invalid template is refused with its reason", "the defaults parse". In
    `export-config.test.ts`: "at 2x a 10 s range at 30 fps is 150 frames". Mark concept open point
    7 resolved in `docs/concepts/integrated-demo-player.md` §17 (1080p30, HUD as in playback).

- [x] **D2 — Stored export options, contract-first.** In `src/shared/modules/replays.ts` add
      `exportOptionsRead: 'exportOptions.read'` (no input, result `ExportOptions`) and
      `exportOptionsWrite: 'exportOptions.write'` (input `{ options: exportOptionsSchema }` strict,
      result `ExportOptions`) — mirror `playbackModeRead`/`playbackModeSet` in the same file (handler
      map, input schema map, handler types). In `src/main/modules/replays/persisted.ts` add
      `exportOptions: ExportOptions` to `ReplaysState`, default `EXPORT_OPTIONS_DEFAULTS` (cloned), a
      per-field forgiving parse (each field `safeParse`d on its own, a failure takes that field's
      default; a non-object → all defaults; a `nameTemplate` that `validateExportNameTemplate` refuses →
      the default template), and `setExportOptions(state, options)` mirroring `setPlaybackMode`. Register
      both handlers in `src/main/modules/replays/index.ts` next to the `playbackMode` ones. Add
      `exportOptionsRead`/`exportOptionsWrite` wrappers to `src/renderer/src/modules/replays/client.ts`
      like the existing ones. Tests in `src/main/modules/replays/persisted.test.ts`: "an unreadable
      stored exportOptions falls back to the defaults" (string, number, `null`, array) and "one bad
      export option field keeps the others". `handler-coverage.test.ts` must stay green. Add both
      handlers and the `exportOptions` slot field to `docs/systems/replays-module.md`.

- [x] **D3 — HUD, speed and bitrate in the range export.** In
      `src/renderer/src/modules/replays/export/export-controller.ts` extend `RangeExportOptions` with
      `hudDraw2d: 0 | 1 | null` (null = leave the HUD alone), `restoreDraw2d: 0 | 1 | 2` (replaces
      `draw2d`), `speed: 0.5 | 1 | 2`, `restoreSpeed: number`, `videoBitrate: number`,
      `audioBitrate: number`. Sequence before `capture.begin`: pause, seek, wait for `seeking` false
      (unchanged), then `setHud { draw2d: hudDraw2d }` only when not null, then always
      `setSpeed { value: speed }` — the player refuses commands while a capture runs. After
      `capture.end`, on every exit (done, cancelled, failed, thrown): `setSpeed { value: restoreSpeed }`
      if it was sent, `setHud { draw2d: restoreDraw2d }` if a HUD was set. Speed-aware stepping (the
      engine advances `ms × speed` per `capture.step(ms)`): pre-roll steps of `round(frameMs)` real ms
      while `fromMs − positionMs > frameMs·speed`, bounded by `ceil((fromMs − positionMs)/(frameMs·speed))`;
      frame `i` aims at engine time `fromMs + round(i·frameMs·speed)` and steps
      `max(0, round((targetMs − positionMs)/speed))` real ms; break at `targetMs ≥ toMs` or `ended`; the
      total is `exportFrameCount(range, fps, durationMs, speed)`; video timestamps stay `i/fps`; audio
      taken per step follows the real step ms ([[305]]'s `audioFramesForStep`). `createOutput` takes
      `videoBitrate`; pass `audioBitrate` where [[306]] builds the `AudioSampleSource` (replacing its
      192 kbit/s default). Delete `exportBitrate` from `encoder-choice.ts`; `probeVideoEncoder` in
      `encoder-probe.ts` takes `bitrate` in its input. Rename the legacy `ExportOptions` type of
      `runVideoExport` to `VideoExportOptions`, give it `videoBitrate`, and have
      `export/export-harness.ts` pass `presetBitrates('standard', height >= 1080 ? '1080p' : '720p', fps).videoBps`.
      Tests in `export/export-controller.test.ts` (fake engine whose step advances `ms × speed`):
      "a HUD-off export sets scr_draw2d 0 before the capture begins", "an as-in-playback export sends no
      HUD command", "the HUD and speed the playback had are restored after done, cancel and failure",
      "at 0.5x and 2x the frame count is the range over the speed and the engine runs at that timescale"
      (10–20 s at 30 fps: 600 / 150 ± 1 frames, `setSpeed` before `begin`), "with sound off no audio is
      taken and no audio track is added" (reuse [[305]]'s test if it already proves this), "the video
      track is encoded at the preset's bitrate"; update `encoder-choice.test.ts`/`encoder-probe.test.ts`
      for the removed formula. Add the HUD/speed bracket to the export section of
      `docs/systems/replays-module.md`.

- [x] **D4 — Options in the export hook.** In `src/renderer/src/modules/replays/export/useExport.ts`:
      `StartExportOptions` becomes `{ range, durationMs, demoId, demoFileName, options: ExportOptions }`
      (`exportOptionsSchema` type from `src/shared/replays/export-options.ts`); `start` derives
      width/height with `exportSize(resolution, aspect)`, bitrates with `presetBitrates`, `hudDraw2d`
      with `hudDraw2d(options.hud)`, `suggestedName` with `renderExportFileName(options.nameTemplate, …)`,
      `restoreSpeed` from new `ExportEnv.playbackSpeed()` (default
      `usePlaybackStore.getState().session?.speed ?? 1`) and `restoreDraw2d` from new
      `ExportEnv.playbackDraw2d()` (default `() => 2 as const`, comment: the engine cannot read a cvar;
      [[310]] supplies the persisted value (story 310)); remove the `RESTORE_DRAW2D` constant. `probe(resolution,
fps, aspect, audio)` probes each preset at its bitrate and returns `{ tier: 'unavailable', reasonKey
}` when none passes, else `{ tier: 'webcodecs', hardwareAcceleration, presets: Record<ExportPreset,
string | null> }` (`null` = available, else `'replays.export.unavailable.preset'`; with `audio` on,
      also the key when [[306]]'s audio probe rejects the preset's audio bitrate). Remove `exportFileName`
      from `src/shared/replays/export-config.ts` and its test (replaced by `renderExportFileName`). New
      `export/useExportOptions.ts`: reads `exportOptionsRead` once on mount (defaults until it answers),
      `save(options)` calls `exportOptionsWrite`. Tests in `export/useExport.test.ts`: "an export
      restores the HUD and speed the playback had" (env returning draw2d 1, speed 4), "the save dialog
      suggests the name the template resolves to", "a preset the probe rejects is reported with its
      reason". Key `replays.export.unavailable.preset` = "Your encoder does not accept this quality." in
      `src/renderer/src/modules/replays/locale/en.json`.

- [x] **D5 — The options in the dialog, and their flow.** Archetype DS-A6 dialog, reference
      `src/renderer/design.html#dialog-form` (`Modal size="md"` as today). New
      `src/renderer/src/modules/replays/export/ExportOptionsFields.tsx`, rendered in `ExportDialog.tsx`
      below 303's resolution / frame rate / aspect groups. Need → component: HUD (As in playback / Off /
      No status bar) → `RadioGroup` + `Radio`; Sound on/off → `Switch` (if [[306]] already put a Sound
      control in the dialog, move it here and wire it to `options.audio` instead of adding a second);
      quality (Small / Standard / High, each with its bitrate as text, e.g. "8 Mbit/s") →
      `RadioGroup`, a rejected preset a disabled `Radio` with its reason as visible text beside it
      (DS-S4, mirror 303's disabled "between two comment marks" radio and its `UnavailableHint`); speed
      (0.5× / 1× / 2×) → `RadioGroup`; file name → `Field` + `Input` with the resolved name as hint
      ("Saved as duel_10-20.mp4") and the template error under it (`Field error`, DS-S3), Start disabled
      while it is invalid. The dialog's initial values come from D4's `useExportOptions` (resolution,
      fps, aspect, HUD, sound, quality, speed, template), replacing `EXPORT_DEFAULTS`' resolution/fps/
      aspect (`EXPORT_DEFAULTS` keeps only the range); a rejected chosen preset falls to the highest
      available below it, else the lowest above; on Start it calls `save(options)` then
      `start({ …, options })`. All labels in `locale/en.json`. Update `ExportDialog.test.tsx` for the new
      props. In `scripts/flows/replays-integrated-export-dialog.mjs` the defaults step becomes "the
      dialog opens on whole demo at 1080p30 16:9". New flow `scripts/flows/replays-export-options.mjs`
      (mirror `replays-integrated-export-dialog.mjs`: `REPLAYS_INTEGRATED_VARIANT`,
      `writeReplaysIntegratedFixture`, `Q2L_UI_SAVE_FILE`), steps as in Acceptance Tests; HUD state is
      read from `globalThis.__q2lFakeEngine.cvars.scr_draw2d` (missing = engine default `2`); the
      rejected-preset step overrides `VideoEncoder.isConfigSupported` in the page to answer
      `{ supported: false }` above 10 Mbit/s before opening the dialog (so at 1080p30 "High", 16 Mbit/s,
      is disabled); the restart step is a second launch on the same userData like
      `scripts/flows/news-feed.mjs`. Register it in `scripts/flows/areas.json` (replays area, not smoke).
      Add `audioTrackCount(path)` to `scripts/lib/mp4-probe.mjs` (Mediabunny `Input`
      `getAudioTracks().length`) unless [[306]] added an equivalent. `CHANGELOG.md` `## Unreleased`: fold
      into the existing line "Export a demo or a part of it as MP4 video" → "…, with HUD, sound,
      quality, speed and file name options"; no new line. `npm run ui:verify` must show no new axe
      violation on `replays-export-dialog`.

- [x] **D6 — Engine lane: HUD off golden frames.** In [[304]]'s `scripts/engine/test-engine.mjs` add a
      case `export-options` (selected by `--only=export-options`): render the first test demo at
      640×480, 30 fps, seed 1, flares off, once with HUD normal and once after
      `q2l_set_cvar('scr_draw2d', '0')` sent before `q2l_capture_begin` (the controller's order); hash
      every 15th frame of the HUD-off run against `tests/engine/golden/<demo>.hud-off.swiftshader.json`
      (same format and `--update` rules as 304's golden files, written once with `--update`); and assert
      that in at least one sampled frame some pixel in the status-bar band (rows 432–479) differs between
      the two runs. Log "export-options: golden N/N equal, status bar gone"; a failure exits non-zero and
      writes both PNGs to `.engine-test/export-options/`. Needs the engine artefact and shareware cache
      like every 304 case.

## Model Hints

- D3 → deliverable-hard — speed changes the step arithmetic twice (engine time = real ms × speed in
  pre-roll and per frame), so a wrong division gives 300 instead of 150/600 frames or a first frame
  off the range start, and the HUD/speed restore must survive cancel and failure paths that the
  player refuses commands on while the capture is open.
- Review: → default

## Acceptance Tests

- AC1 → engine `scripts/engine/test-engine.mjs` (`npm run test:engine -- --only=export-options`) ›
  "HUD off removes the status bar" _(D6)_; unit
  `src/renderer/src/modules/replays/export/export-controller.test.ts` › "a HUD-off export sets
  scr_draw2d 0 before the capture begins" _(D3)_
- AC2 → e2e `scripts/flows/replays-export-options.mjs` › "after a HUD-off export the playback HUD is
  unchanged" _(D5)_; unit `export-controller.test.ts` › "the HUD and speed the playback had are
  restored after done, cancel and failure" _(D3)_; unit
  `src/renderer/src/modules/replays/export/useExport.test.ts` › "an export restores the HUD and
  speed the playback had" _(D4)_
- AC3 → e2e `scripts/flows/replays-export-options.mjs` › "with Sound off the MP4 has no audio track"
  _(D5)_; unit `export-controller.test.ts` › "with sound off no audio is taken and no audio track is
  added" _(D3)_
- AC4 → unit `src/shared/replays/export-options.test.ts` › "each preset has its fixed video and
  audio bitrate" _(D1)_; unit `export-controller.test.ts` › "the video track is encoded at the
  preset's bitrate" _(D3)_
- AC5 → e2e `scripts/flows/replays-export-options.mjs` › "a preset the encoder rejects is disabled
  with its reason" _(D5)_; unit `useExport.test.ts` › "a preset the probe rejects is reported with
  its reason" _(D4)_
- AC6 → unit `export-controller.test.ts` › "at 0.5x and 2x the frame count is the range over the
  speed and the engine runs at that timescale" _(D3)_; e2e `scripts/flows/replays-export-options.mjs`
  › "a 10–20 s export at 2x has 150 frames" _(D5)_
- AC7 → unit `src/shared/replays/export-options.test.ts` › "a file name template resolves to a safe
  .mp4 name" _(D1)_; unit `useExport.test.ts` › "the save dialog suggests the name the template
  resolves to" _(D4)_
- AC8 → e2e `scripts/flows/replays-export-options.mjs` › "chosen options are pre-filled on reopen
  and after a restart" _(D5)_
- AC9 → unit `src/main/modules/replays/persisted.test.ts` › "an unreadable stored exportOptions
  falls back to the defaults" _(D2)_
- Manual residue: compare the three presets visually (artefacts at "small") and listen to a 0.5×
  export — perceived picture and sound quality need a human eye and ear; no metric in the suite
  stands in for them.

## Done

Export dialog now offers HUD (as in playback / off / no status bar), Sound, quality preset (per-preset encoder probe, rejected preset disabled with visible reason), speed 0.5x/1x/2x and a file name template; options (plus resolution, fps, aspect) persist in the `replays` slot with per-field forgiving parse. The controller brackets HUD and speed around the capture and restores them on every exit; bitrates come from the fixed 12-row preset table.

Change type: feat

Commit message: 308: export options - HUD, sound, quality, speed, file name

Verification (narrow gate): build, typecheck, lint green; `npx vitest run --changed HEAD` red on 4 stale goldens/i18n tests, fixed, then scoped vitest (src/main, i18n, replays, shared) green; `ui:flows --affected` (2 shards) 39/40, the red `replays-export-audio-unavailable` fixed (an unavailable AAC encoder no longer rejects every preset), then it, `replays-export-options` and `replays-export-audio-polyfill` pass alone; `ui:verify` green, replays-export-dialog axe clean; engine `test:engine -- --only=export-options` golden 58/58 equal, status bar gone, default `test:engine` green. Review (default tier) PASS; fixed: write payload refuses invalid name templates, empty-render fallback stem sanitised.
AC map: AC1 engine case export-options + controller "a HUD-off export sets scr_draw2d 0 before the capture begins"; AC2 flow step + controller/useExport restore tests; AC3 flow "with Sound off the MP4 has no audio track" + controller sound-off test; AC4 export-options.test preset table; AC5 flow + useExport probe test; AC6 controller speed test + flow 2x; AC7 export-options.test + useExport suggested-name test; AC8 flow reopen/restart; AC9 persisted.test. All passed.
Decisions taken: HUD off labelled "No on-screen display" (i18n duplicate-value rule); speed label reuses `replays.timeline.speedOption`; restoring sound at 2x/0.5x places audio on the video's real-time axis; Start saves the effective Sound value (false when no AAC encoder) over the stored one.
Not run: story 307's A/V sync check (blocked, not a dependency). Manual residue: compare presets visually (artefacts at "small") and listen to a 0.5x export.

tiers: D 6 / hard 1 · review default · cycles 1 · agents 11
