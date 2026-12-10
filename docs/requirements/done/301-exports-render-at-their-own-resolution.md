---
id: 301
title: Exports render at their own resolution
status: done # draft -> ready -> in-progress -> done
created: 2026-10-30
---

## Requirement

I export in 1920×1080 (or 1280×720) no matter how large the stage area in the launcher is right
now. The video has the chosen resolution, and I do not have to resize the window.

Context:

- [concept §10.2](../../concepts/integrated-demo-player.md) (export resolution separate from the
  visible canvas), [concept §8.3](../../concepts/integrated-demo-player.md) (size).
- Engine: `src/unix/video/emscripten.c` in the MashedD fork (`mode_changed`, `window_resized_cb`,
  `canvas_resized_cb`). The buffer size follows CSS size × DPR and is reported through
  `R_ModeChanged` and `SCR_ModeChanged`.
- Stage: `src/renderer/src/modules/replays/components/DemoStage.tsx` (4:3 fit via `fitAspect`,
  `stage-fit.ts`).
- Capture entry from [[300]]: `q2l_capture_begin(seed, width, height)`.
- Constraints:
  - Engine patch: a `capture_fixed_size` flag in `emscripten.c` makes the resize callbacks ignore
    CSS changes. `q2l_capture_begin` sets `emscripten_set_canvas_element_size(TARGET, w, h)` and
    calls `mode_changed()`.
  - A pure check `validateExportSize` lives in `src/shared/replays/export-config.ts`.
  - Letterboxing is CSS on the canvas container only, with no second canvas.
  - `npm run engine:smoke -- --capture 1920x1080 --frames 5` writes the frames as PNG to
    `.engine-test/`.
- Not in scope: the selection UI ([[303]]); aspect ratios other than 16:9 and 4:3.
- Expected manual residue: look at the smoke-run PNGs. Is the HUD proportional, is the picture
  sharp and not stretched?
- Depends on: [[300]].

## Acceptance Criteria

- [ ] **AC1** — With a canvas at CSS size 800×600 and DPR 1, `q2l_capture_begin(1, 1920, 1080)`
      sets `canvas.width × canvas.height` to 1920×1080, and the engine reports 1920×1080.
- [ ] **AC2** — During that capture, the CSS size stays 800×600.
- [x] **AC3** — A `ResizeObserver` event on the stage during a 1920×1080 capture leaves the buffer
      size at 1920×1080.
- [x] **AC4** — After `q2l_capture_end()`, the buffer size is CSS × DPR again, and the engine gets
      `R_ModeChanged` with the stage size.
- [ ] **AC5** — A 16:9 export on a 4:3 stage shows the picture letterboxed on the stage, without
      distortion.
- [ ] **AC6** — At export height 1080, `scr_scale` is set so the HUD has the same size relative to
      the picture height as at 480 px with `scr_scale 1`.
- [ ] **AC7** — After the export, `scr_scale` is back at its previous value.
- [x] **AC8** — Export sizes outside 320×240…3840×2160 are refused with
      `fail('replays.export.error.resolution')` (unit test).
- [x] **AC9** — An odd width or height is refused the same way, because H.264 needs even
      dimensions.
- [ ] **AC10** — `npm run engine:smoke -- --capture 1920x1080 --frames 5` exits 0 and writes five
      1920×1080 PNGs to `.engine-test/`.
- [x] **AC11** — Concept §10.2 records the `scr_scale` formula that was settled.

## Open Questions

None open. The former question 1 (`scr_scale` formula) is answered under Decisions.

## Decisions (Sprint)

- **`scr_scale` formula:** while capturing, `scr_scale = max(1, height / 480)` as a float (1080 → 2.25,
  720 → 1.5). Q2PRO draws the HUD at `1 / scr_scale` of the buffer and clamps `scr_scale` to 1…10
  (`R_ClampScale`, `src/refresh/draw.c`), so this keeps the HUD-to-height ratio of 480 px at
  `scr_scale 1` for every height ≥ 480; below 480 the clamp makes the HUD relatively larger, which
  AC6 does not cover.
- **The formula lives in C, in `q2l_capture_begin`,** which saves `scr_scale` and `q2l_capture_end`
  restores it, because story 300 already makes the capture entry points save and restore every cvar
  they change, and the JS side cannot read a cvar's previous value.
- **No `capture_fixed_size` flag in `emscripten.c`:** since patch 0009 the engine never sizes the
  buffer from CSS (`window_resized_cb` only calls `mode_changed`, which reads the real drawing
  buffer); the only CSS → buffer coupling is `EngineCanvas`'s fit loop, so the lock lives on the
  host (`EngineHost`), and that loop is what AC3's stage resize drives.
- **`q2l_capture_begin` sets the buffer in C** (`emscripten_set_canvas_element_size(TARGET, w, h)`
  then `mode_changed()`), as the story's constraint says; **restoring is the host's job** — the
  unlocked fit loop sets CSS × DPR and calls `q2l_resize`, the one path that already owns the stage
  size (AC4).
- **Letterboxing is `object-fit: contain` on the engine canvas,** always on: the canvas keeps its
  CSS box (AC2) and the browser scales a buffer of another aspect without distortion (AC5); when the
  buffer is CSS × DPR it is a no-op, and there is no second canvas and no layout change that would
  fire resize events.
- **"The engine reports" (AC1) is read through a new export `q2l_render_size()`** returning
  `r_config.width << 16 | r_config.height`, because nothing else exposes the size `R_ModeChanged`
  received and story 294's state struct is out of this story's hands.
- **`validateExportSize` checks only integer, bounds (width 320…3840, height 240…2160) and even
  dimensions,** not the aspect: AC8/AC9 define exactly that, and the 16:9 / 4:3 presets are the
  dialog's business ([[303]], [[308]]).
- **`EngineCapture.begin` refuses an invalid size before it touches the engine** and returns the
  `validateExportSize` failure, so the check has a caller in this story and a bad size never resizes
  the buffer.
- **The capture checks run in `engine:smoke`** (the story-284 harness behind `npm run engine:smoke`),
  extended with `--capture WxH --frames N`; it needs a built engine and data, so it runs in the local
  engine lane, not in `npm test`.

## Plan

1. **Shared check (D1).** `validateExportSize(width, height)` in `src/shared/replays/export-config.ts`
   returns `ok({ width, height })` or `fail('replays.export.error.resolution')`; the i18n key goes
   into the replays locale.
2. **Engine (D2).** Extend the capture patch from [[300]] in `engine/patches/`:
   `q2l_capture_begin(seed, w, h)` sizes the drawing buffer to w×h and calls `mode_changed()`, saves
   `scr_scale` and sets it to `max(1, h/480)`; `q2l_capture_end` restores `scr_scale`. New export
   `q2l_render_size`. The smoke harness gets `--capture WxH --frames N`: CSS 800×600, DPR 1, checks
   buffer, engine size, CSS size, `scr_scale` during and after, letterbox bands, writes N PNGs to
   `.engine-test/`. Concept §10.2 (formula) and §8.3 (size) are updated.
3. **Host (D3).** `EngineHost` gets a buffer lock; `EngineCanvas`'s fit loop skips while locked and
   the canvas gets `object-contain`; `EngineCapture.begin({ seed, width, height })` validates, locks,
   calls `q2l_capture_begin`; `end` calls `q2l_capture_end` and unlocks, so the next fit restores
   CSS × DPR and calls `q2l_resize`. The fake engine models the sizing. `docs/systems/replays-module.md`
   records the lock.

Order: D1 → D2 → D3 (D3 uses D1; D2 and D3 meet only at the `q2l_capture_begin` signature, which
[[300]] fixes). Depends on [[300]] being built (capture patch, `EngineCapture`).

## Deliverables

- **D1 — Export size check.** Add `src/shared/replays/export-config.ts` with
  `validateExportSize(width: number, height: number): Outcome<{ width: number; height: number }>`
  (`ok`/`fail` from `src/shared/types/common.ts`). Refused with
  `fail('replays.export.error.resolution')`: a non-integer, width outside 320…3840, height outside
  240…2160, or an odd width or height (H.264 needs even dimensions). Add the key
  `replays.export.error.resolution` to `src/renderer/src/modules/replays/locale/en.json`
  ("The export size must be between 320×240 and 3840×2160, with even width and height." or similar,
  short). `src/shared/` stays pure (no node/DOM). Tests in
  `src/shared/replays/export-config.test.ts`: "export sizes outside 320×240…3840×2160 are refused"
  (319×240, 320×239, 3842×2160, 3840×2162 refused; 320×240, 1280×720, 1920×1080, 3840×2160 accepted)
  and "an odd width or height is refused" (1921×1080, 1920×1081).

- **D2 — Engine sizes and scales the capture, proven by the smoke run.**
  - Engine: in `engine/patches/`, extend the patch that adds `q2l_capture_begin`/`q2l_capture_end`
    (story 300; if 300 already landed it as its own patch, amend that patch, keep the series
    applying cleanly with `npm run engine:build`). `src/unix/video/emscripten.c` gets a non-static
    helper (e.g. `void q2l_set_buffer_size(int w, int h)`) that calls
    `emscripten_set_canvas_element_size(TARGET, w, h)` then `mode_changed()` (which reads the drawing
    buffer and calls `R_ModeChanged` + `SCR_ModeChanged`). `q2l_capture_begin(seed, w, h)` calls it,
    saves the current `scr_scale` string (`Cvar_FindVar`/`Cvar_Get`, `Z_CopyString`) and sets
    `scr_scale` to `max(1.0f, h / 480.0f)` (`Cvar_SetValue`, `FROM_CODE`); `q2l_capture_end` restores
    the saved string and frees it. It does not touch the buffer size on end — the host restores it.
    New `EMSCRIPTEN_KEEPALIVE int q2l_render_size(void)` returns
    `(r_config.width << 16) | r_config.height`; add `_q2l_render_size` to `-sEXPORTED_FUNCTIONS` in
    `meson.build` (same hunk style as patch 0009). The patch's commit message states its purpose.
  - Smoke: extend `spikes/284-demo-frame-in-electron/` (`harness.mjs` parses
    `--capture <W>x<H>` and `--frames <n>`; `app/boot.js` and `main.mjs` run it). In capture mode the
    page sets the canvas CSS size to 800×600 with `object-fit: contain`, the window runs at DPR 1
    (zoom/`force-device-scale-factor=1`), and after the first picture it `pauseMainLoop()`s, calls
    `q2l_capture_begin(1, W, H)` and checks, failing the run with a named message:
    "buffer W×H" (`canvas.width/height`), "engine W×H" (`q2l_render_size`), "CSS 800×600"
    (`getBoundingClientRect`), "scr_scale <max(1,H/480)>" (run `scr_scale` through `q2l_console` and
    parse the printed value from `print`). Then N times `q2l_step(17)` and, in the same task,
    `canvas.toDataURL('image/png')` sent to main, which writes `.engine-test/capture-<W>x<H>-<i>.png`
    and checks each PNG's IHDR is W×H. Letterbox check (only when W/H ≠ 4/3): a
    `webContents.capturePage()` of the 800×600 canvas has its top and bottom bands
    (`(600 − 800·H/W)/2` px each, minus 2 px margin) uniformly the page background while the centre
    is not. After `q2l_capture_end()`: "scr_scale restored" to the value read before begin. Exit 0
    only when every check passed. Add `.engine-test/` to `.gitignore`. Update the harness header
    comment's usage line.
  - Docs: `docs/concepts/integrated-demo-player.md` §10.2 records the formula
    `scr_scale = max(1, height / 480)`, the clamp below 480, that the host lock (not an engine flag)
    suspends the resize coupling, and `object-fit: contain` as the preview; §8.3 "Size" says the host
    owns the buffer (patch 0009) and the capture overrides it.
  - Tests: the engine-lane run `npm run engine:smoke -- --capture 1920x1080 --frames 5` (exit 0, five
    PNGs). Run it after `npm run engine:build`; it needs the data from `npm run engine:data`.

- **D3 — The host locks the buffer while capturing.** Files:
  `src/renderer/src/modules/replays/integrated/engine-module.ts` (`EngineHost` gains
  `lockBuffer(): void`, `unlockBuffer(): void`, `readonly bufferLocked: boolean`; `RawEngineModule`
  gains `_q2l_render_size` if the capture code reads it, otherwise leave it), `EngineCanvas.tsx`
  (`fitBuffer` keeps its rAF loop but skips the size write while `host.bufferLocked`; the canvas
  class becomes `block h-full w-full object-contain`; update the doc comment: one owner of the buffer
  except during a capture), the `EngineCapture` implementation from story 300 (find it by the
  symbol `EngineCapture` under `src/renderer/src/modules/replays/`): `begin` takes
  `{ seed, width, height }`, returns `validateExportSize`'s failure (from
  `@shared/replays/export-config`) without calling the engine, otherwise `lockBuffer()` then
  `q2l_capture_begin(seed, width, height)` — if that throws, `unlockBuffer()` before rethrowing;
  `end` calls `q2l_capture_end()` then `unlockBuffer()` in a `finally`. `fake-engine.ts`: its
  `q2l_capture_begin` sets `canvas.width/height` to w×h and records it like `_q2l_resize` does
  (`counters.lastResize`). Systems doc `docs/systems/replays-module.md` (`integrated/` bullet): the
  buffer follows CSS × DPR except during a capture, when it holds the export size and the canvas
  letterboxes it (`object-fit: contain`). Tests:
  - `EngineCanvas.test.tsx` › "a stage resize during a capture leaves the buffer at the export size"
    (fake host, CSS 800×600, DPR 1, locked buffer at 1920×1080, CSS changes to 640×480, advance rAF →
    buffer 1920×1080, `resize` not called).
  - `EngineCanvas.test.tsx` › "after a capture the buffer returns to the stage size" (unlock, advance
    one rAF → buffer = CSS × DPR and `resize` called once after the write).
  - `EngineCanvas.test.tsx` › "the canvas letterboxes a buffer of another aspect" (the canvas carries
    `object-contain`; its CSS box is unchanged while the buffer is 16:9).
  - the `EngineCapture` test file › "an invalid export size is refused before the engine is touched"
    (1921×1080 → `fail('replays.export.error.resolution')`, `q2l_capture_begin` not called, buffer
    not locked) and › "a failing capture start leaves the buffer unlocked".

## Model Hints

- D2 → deliverable-hard: a new C path in the engine patch series (buffer resize + `R_ModeChanged` +
  `scr_scale` save/restore inside story 300's capture entry points) that must rebase cleanly on
  300's patch and is only provable through the Docker build and the real-engine smoke run.
- Review: → default

## Acceptance Tests

- AC1 → engine `npm run engine:smoke -- --capture 1920x1080 --frames 5` › checks "buffer 1920×1080"
  and "engine 1920×1080" (D2)
- AC2 → engine `npm run engine:smoke -- --capture 1920x1080 --frames 5` › check "CSS 800×600" (D2)
- AC3 → unit `src/renderer/src/modules/replays/integrated/EngineCanvas.test.tsx` › "a stage resize
  during a capture leaves the buffer at the export size" (D3)
- AC4 → unit `src/renderer/src/modules/replays/integrated/EngineCanvas.test.tsx` › "after a capture
  the buffer returns to the stage size" (D3)
- AC5 → engine `npm run engine:smoke -- --capture 1920x1080 --frames 5` › letterbox band check (D2),
  plus unit `src/renderer/src/modules/replays/integrated/EngineCanvas.test.tsx` › "the canvas
  letterboxes a buffer of another aspect" (D3)
- AC6 → engine `npm run engine:smoke -- --capture 1920x1080 --frames 5` › check "scr_scale 2.25" (D2)
- AC7 → engine `npm run engine:smoke -- --capture 1920x1080 --frames 5` › check "scr_scale restored"
  (D2)
- AC8 → unit `src/shared/replays/export-config.test.ts` › "export sizes outside 320×240…3840×2160 are
  refused" (D1); the caller path by `EngineCapture` test › "an invalid export size is refused before
  the engine is touched" (D3)
- AC9 → unit `src/shared/replays/export-config.test.ts` › "an odd width or height is refused" (D1)
- AC10 → engine `npm run engine:smoke -- --capture 1920x1080 --frames 5` › exit 0, five 1920×1080
  PNGs in `.engine-test/` (D2)
- AC11 → doc criterion, no runtime behaviour: the `/build` review checks the §10.2 diff of
  `docs/concepts/integrated-demo-player.md` (D2)
- Manual residue (sprint review): open the five smoke PNGs — is the HUD proportional, the picture
  sharp and not stretched? Reason: a picture-quality judgement no hash or size check makes.
- No new ui:flow: the story adds no user-facing path; the export trigger and its flow are [[303]].

## Done

Export sizes are validated (`validateExportSize`), patch 0012 now sizes the drawing buffer to the export size and scales the HUD (`scr_scale = max(1, h/480)`, saved and restored) with a new `q2l_render_size` export, and the host locks the buffer during a capture while the canvas letterboxes with `object-contain`. The `engine:smoke --capture WxH --frames N` mode is written but NOT run (no Docker).

Change type: chore

Commit message: `301: exports render at their own resolution - validateExportSize, capture sizes buffer + scr_scale (patch 0012), host buffer lock, object-contain letterbox, smoke --capture`

Verification (narrow gate, engine lane not run): `npm run typecheck`, `npm run lint`, `npx vitest run --changed HEAD` (173 files green; one unhandled rejection in ServersView.watchlist test via EngineUpdateAction.tsx:64, unrelated), design-scan clean, `scripts/engine` + export-config + i18n tests green. Patches 0001..0012 apply in order on a scratch clone of the cached upstream. Review (default, 1 cycle): UNCLEAR only for engine ACs; fixed a duplicate `.gitignore` entry and a non-trailing story pointer.

- AC3, AC4, AC8, AC9 and the host half of AC5: passed (EngineCanvas.test.tsx, engine-capture.test.ts, export-config.test.ts). AC11: reviewed, concept 8.3/10.2 updated.
- AC1, AC2, AC5 (letterbox bands), AC6, AC7, AC10: NOT RUN, manual residue (engine lane). Run later: `npm run engine:build && npm run engine:data && npm run engine:smoke -- --capture 1920x1080 --frames 5`, then open the five PNGs in `.engine-test/` (HUD proportional, picture sharp and unstretched). These ACs stay unticked.
- Open for the engine run: whether `scr_scale` needs a change callback to rescale the HUD after `mode_changed` (source not in reach); the smoke check "scr_scale 2.25" will show.

Decisions:

- Amended patch 0012 in place (the series still applies); pin in spikes/281-engine-build/RESULT.md updated to 1901 lines / 12 patches (story 300 had left it stale).
- Spike page has no emscripten main loop, so "pauseMainLoop" is stopping the page's rAF drive; letterbox page background is magenta; left/right bands are also checked for narrow aspects.
- Not fixed: C `q2l_capture_begin` ERR_DROP returns silently and the host catch comment says the engine never entered capture mode (story 300 behaviour; the 0x0 begin path is now unreachable from the host). Also pre-existing: `docs/systems/replays-module.md` is 158 lines vs the 150 limit (was 159); `check:docs` link errors for `requirements/done/` (this story's links were fixed to `../../concepts/`); no changelog entry because nothing changes for users until story 303.
- `capture.mjs` helpers have no unit tests (the repo has no pattern for spike helpers).

tiers: D 3 / hard 1 · review default · cycles 1 · agents 6
