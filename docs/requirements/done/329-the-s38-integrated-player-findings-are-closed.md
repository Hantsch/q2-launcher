---
id: 329
title: The S38 integrated-player findings are closed
status: done
created: 2026-10-31
---

## Requirement

The S38 review left nine findings in the integrated player (TECH-DEBT TD-070 to TD-078). Most sit
in code that S39's player API and export stories build on: the engine's pause/resume exports, the
context-loss path, the game-data containment check and the integrated test harness. They are closed
before that code grows, so the new stories do not inherit them. TD-075 (no CI lane for the engine
build) stays open: the engine lane is local by design.

## Acceptance Criteria

- [x] **AC1** — The engine build emits no warning about invalid runtime methods, and a simulated
      WebGL context loss pauses and resumes the engine's main loop through exported functions (TD-070).
- [x] **AC2** — After a context loss in integrated mode, Play starts a demo without a prior Stop;
      engine mouse-look is either working or removed with no dead handler left (TD-071).
- [x] **AC3** — A swap of the pinned game-data path or one of its parents after the check is refused,
      and a junctioned `baseq2`/mod directory that yields no files ends in a visible refusal instead
      of an empty manifest (TD-072).
- [x] **AC4** — Every package the test support imports is declared in `package.json` (TD-073).
- [x] **AC5** — Patch 0008's integer mix-ahead change applies only under `__EMSCRIPTEN__`; the native
      build's `DMA_Update` is unchanged (TD-074).
- [x] **AC6** — `fetch-data.mjs` has tests for its failing exit code and its `.tmp` cleanup, and story
      283's text names `demo1` (TD-076).
- [x] **AC7** — The `dataTooLarge` flow triggers the refusal without writing a file over 1 GiB (TD-077).
- [x] **AC8** — The engine-play test overlap is gone, the mode flow covers the Settings switch's lock
      step, and tests cover the switch's busy and error states (TD-078).
- [x] **AC9** — TD-070 to TD-074 and TD-076 to TD-078 are removed from `docs/TECH-DEBT.md`.

## Open Questions

- ~~TD-071: restore engine mouse-look in integrated mode (pointer lock on click) or drop it, since the~~ answered → Decisions (Sprint)
  launcher's own controls steer playback?

## Decisions (Sprint)

- **(User)** Integrated mouse-look (TD-071): dropped — launcher controls steer playback, no pointer lock.
- Pause/resume go through `EXPORTED_FUNCTIONS` `_emscripten_pause_main_loop`/`_emscripten_resume_main_loop`, called as `raw._emscripten_pause_main_loop()`; the runtime-method names leave the link flags — that is TD-070's own fix and what emcc accepts.
- AC1's "pauses and resumes" means: a context loss pauses the lost instance's loop, the next Play's instance resumes its loop — both through the exported functions; a `webglcontextrestored` recovery stays with story 312 (AC5/AC6), which owns the Retry UX.
- After a context loss the lost text stays until the user presses Play, and that Play ends the dead session itself (release + new prepare) — the overlay already says "Press Play to restart", so Stop must not be a hidden prerequisite.
- The mouse-look drop removes every pointer-lock remnant in patch 0009 (`pointerlock_change_cb` registration, `emscripten_exit_pointerlock`, the callback) — "no dead handler left" is the AC's own bar.
- TD-072 swap: main pins each file's identity (`dev` + `ino` from a bigint `stat`, plus size) at prepare and serves from a file handle whose `fstat` matches it — a check-then-open by path string cannot close a parent swap, an identity check on the opened handle can.
- TD-072 junction: a game dir whose realpath lies outside the installation root, or any candidate file skipped for lying outside its root, refuses the session with a new key `replays.integrated.error.gameDirOutside` (`{{dir}}`); a mod dir that simply has nothing collectible still passes, so legit asset-less mods are not refused.
- TD-073: `esbuild` is declared in `devDependencies` with the range Vite already resolves, so the lockfile gains no second copy.
- TD-077: a UI-harness-only env seam (`Q2L_UI_INTEGRATED_DATA_LIMIT_BYTES`, read only when `Q2L_UI_HARNESS === '1'` in dev, like the other `Q2L_UI_*` seams in `src/main/lib/ui-harness.ts`) lowers the cap in the flow; the 1 GiB production constant stays untouched (user decision S38/S39).
- TD-078 overlap: `"engine mode still plays through demo.play"` keeps its name (story 287's AC7 mapping points at it); the neighbouring test drops the assertions it duplicates.
- No new changelog line: the fixes fold into the existing `## Unreleased` "Demos can play inside the launcher (experimental)" entry, per CLAUDE.md's changelog rule.
- Patch edits touch only the lines named here, since 298 edits the same link flags later in the sprint (329 builds first).

## Plan

Close TD-070–074 and TD-076–078 before S39's player API builds on this code. Each D removes its
own TECH-DEBT rows (AC9 accrues). Order:

1. **D1 engine patches** — exports, pointer-lock remnants, 0008 guard; patch-text tests in
   `npm test`, build-warning + export check in the local engine lane (`npm run engine:verify`).
2. **D2 renderer + fakes** — call the exported functions; both fake engines expose only them.
3. **D3 Play after context loss** — Play after a lost context ends the dead session and starts the
   demo; flow step in `replays-integrated-canvas`.
4. **D4 main game-data pin** (hard) — identity-pinned serving, junction refusal, new i18n key;
   `docs/systems/replays-module.md` updated.
5. **D5 flow seam** — harness cap override; `replays-play-integrated` pads a small file, plus the
   junction refusal step for D4.
6. **D6 test support + data script** — `esbuild` declared + declared-imports test; `fetch-data`
   CLI test; story 283 text.
7. **D7 story-287 test gaps** — overlap, switch busy/error tests, Settings lock flow step.

Not in scope: TD-075 (engine CI lane, local by design); `webglcontextrestored` recovery (312).

## Deliverables

- **D1 — Engine patches: exported loop control, no pointer lock, 0008 guarded.** Files:
  `engine/patches/0009-web-integrated-canvas-host-keys-size-and-exports.patch`,
  `engine/patches/0010-*.patch` (latest `-sEXPORTED_FUNCTIONS`/`-sEXPORTED_RUNTIME_METHODS` lines,
  :22-23), `engine/patches/0008-snddma-web-driver-and-host-pulled-audio-exports.patch` (:85-87),
  `scripts/engine/integrated-host-patch.test.mjs` (pins the flag lines at :51-70),
  `scripts/engine/verify.mjs`, `scripts/engine/build.mjs` only if the output is not yet capturable.
  (a) `_emscripten_pause_main_loop` and `_emscripten_resume_main_loop` join `EXPORTED_FUNCTIONS`;
  `pauseMainLoop`/`resumeMainLoop` leave `EXPORTED_RUNTIME_METHODS` (keep `ccall`, `callMain`).
  (b) Patch 0009 leaves no pointer-lock code: drop the `emscripten_set_pointerlockchange_callback(...
pointerlock_change_cb)` registration (:75), `emscripten_exit_pointerlock` (:85) and the callback
  if it becomes unused. (c) In 0008, `endtime = soundtime + (int)(sec * dma.speed)` sits inside
  `#ifdef __EMSCRIPTEN__` with the original line in `#else`, so the native `DMA_Update` is unchanged.
  (d) `verify.mjs` gains two checks: the build output contains no emcc warning about an invalid
  `EXPORTED_RUNTIME_METHODS`/`EXPORTED_FUNCTIONS` entry, and the built JS module exposes both
  `_emscripten_*_main_loop` exports. Regenerate hunks so `git apply` stays clean; touch no other
  flag (story 298 edits the same lines later). Tests in `integrated-host-patch.test.mjs`:
  "the main loop is paused and resumed through exported functions" (flag lines),
  "the integrated build has no pointer-lock handler left", "patch 0008's integer mix-ahead applies
  only under **EMSCRIPTEN**". Acceptance: `npx vitest run scripts/engine/` green and
  `npm run engine:verify` green (Docker, local). Remove TD-070 (export part) and TD-074 rows from
  `docs/TECH-DEBT.md`.

- **D2 — Renderer calls the exported loop functions.** Files:
  `src/renderer/src/modules/replays/integrated/engine-module.ts` (`RawEngineModule` type :4-5,
  `pauseLoop`/`resumeLoop` :49-50 → `raw._emscripten_pause_main_loop()` /
  `raw._emscripten_resume_main_loop()`), `engine-module.test.ts`, `engine-loader.test.ts` (mocks),
  `src/renderer/src/modules/replays/integrated/fake-engine.ts` (:174-181) and the flow fake
  `writeFakeEngine` in `scripts/lib/fixture/replays-play.mjs` (:348) — both fakes expose only the
  `_emscripten_*` names, so a caller of the old names breaks every test and flow. Test in
  `engine-module.test.ts`: "pause and resume call the engine's exported main-loop functions".
  Acceptance: `npx vitest run src/renderer/src/modules/replays/integrated/` green,
  `npm run ui:flow -- replays-integrated-canvas` green. Remove the TD-070 row.

- **D3 — Play restarts after a lost 3D view without Stop.** Files:
  `src/renderer/src/modules/replays/integrated/EngineCanvas.tsx` (`onContextLost` :51-62),
  `src/renderer/src/modules/replays/integrated/integrated-session.ts` (renderer, `current`
  session), its test, `src/renderer/src/modules/replays/useDemoPlay.ts` (integrated branch :89-115)
  only if the gate lives there, `scripts/flows/replays-integrated-canvas.mjs` (lost step :145-155),
  `docs/systems/replays-module.md` (:145 line on context loss). Today the lost handler discards the
  loader and shows `replays.integrated.error.contextLost` but leaves the session live, so Play needs
  Stop first. Target: the lost text stays until the user presses Play; that Play ends the dead
  session (releases its token like `stopIntegrated`, without calling into the discarded instance)
  and starts the demo on a fresh instance. Find the actual gate before changing it; no new UI.
  Tests: unit in `integrated-session.test.ts` "Play after a lost engine releases the dead session
  and starts again"; flow step in `replays-integrated-canvas.mjs` after the lost step: "Play after
  a lost context restarts without Stop" — assert the lost instance's loop stopped
  (`loopRunning` false before Play), then Play (no Stop click) paints and `loopRunning` is true.
  Acceptance: those tests green. Remove the TD-071 row.

- **D4 — Main serves only the pinned file identity and refuses linked-out game dirs.** Files:
  `src/main/modules/replays/integrated-session.ts` (`collect` :150-175, prepare :250-275,
  `resolve` :306-328), `integrated-session.test.ts`, `src/main/lib/renderer-source.ts`
  (`EngineDataEntry`, `serveEngineData` :300-340, `openFile`), `renderer-source.test.ts`,
  `src/renderer/src/modules/replays/locale/en.json` (next to `dataTooLarge` :171) and the
  `src/renderer/src/i18n/__snapshots__/` bundle snapshot, `docs/systems/replays-module.md`
  (integratedPrepare lines :120-122). (a) At prepare, pin each file's `dev`+`ino` from
  `fs.stat(realPath, { bigint: true })` along with size. At serve, open the pinned realpath,
  `fstat` the handle (bigint) and serve **from that handle** only if `dev`, `ino` and size match;
  otherwise close it and 404. Never re-open by path after the check. Reuse `isInside`
  (`src/main/lib/fs-utils.ts:145`); add no local containment copy (`containment-guard.test.ts`
  bans them). (b) If a game dir's realpath (baseq2 or the mod dir, any root) lies outside its root,
  or any candidate file is skipped because its realpath lies outside the root, prepare fails with
  `replays.integrated.error.gameDirOutside` and `{ dir }` (en: "Integrated playback can't use
  {{dir}}: it links to a folder outside the installation. Play it in engine mode."). A mod dir
  with nothing collectible still passes. Tests (real temp dirs; Windows junctions via
  `fs.symlink(target, path, 'junction')`): "a file whose parent folder was swapped after prepare is
  not served", "a swapped file of the same size is not served", "a junctioned baseq2 is refused
  as outside the installation", "a junctioned mod folder is refused, not served empty"; in
  `renderer-source.test.ts` "engine data streams from the verified handle". Acceptance:
  `npx vitest run src/main/` green. Remove the TD-072 row.

- **D5 — The cap flow pads megabytes, not a gibibyte; junction refusal is visible.** Files:
  `src/main/lib/ui-harness.ts` (add a reader for `Q2L_UI_INTEGRATED_DATA_LIMIT_BYTES`, gated
  `Q2L_UI_HARNESS === '1' && isDev` like the other `Q2L_UI_*` seams),
  `src/main/modules/replays/index.ts` (pass it as `limitBytes`, which `integrated-session.ts:127`
  already takes), `scripts/flows/replays-play-integrated.mjs` (launch env; "too large" step
  :183-205), `docs/UI-VERIFICATION.md` if it lists the harness env vars. The flow sets the cap
  above the fixture's data total (assert that margin in the step so other steps stay valid), pads
  `baseq2/pak1.pak` to cap + 1 MiB instead of 1 GiB + 1 MiB, and expects the matching `sizeMb`.
  New step "a junctioned mod folder is refused with visible text": point a fixture demo's mod dir
  (or baseq2, restored afterwards like the pak step) at a junction outside the installation, Play,
  expect the `gameDirOutside` text and the engine-mode hint. Acceptance:
  `npm run ui:flow -- replays-play-integrated` green, no file over 1 GiB written. Remove the
  TD-077 row.

- **D6 — Test support declares its packages; fetch-data's failure path is tested.** Files:
  `package.json` + `package-lock.json` (`esbuild` in `devDependencies`, the range Vite resolves —
  installed 0.25.12), new `scripts/lib/declared-imports.test.mjs`, new
  `scripts/engine/fetch-data.test.mjs` (mirror `scripts/engine/data.test.mjs`),
  `docs/requirements/done/283-test-data-shareware-cache-and-test-demos.md` (lines 46, 165, 171,
  178: `base1` → `demo1`; leave the Done note at 228-229). The imports test scans every bare import
  under `src/test-support/` and `scripts/` (node builtins and `@shared/*` aliases excluded) and
  asserts each is in `dependencies`/`devDependencies`. The fetch-data test spawns
  `node scripts/engine/fetch-data.mjs` with `Q2L_ENGINE_DATA_LOCK` pointing at a lock that fails
  offline (bad hash or unreachable local URL) and a temp cache dir; it asserts exit code 1 and no
  `.tmp` left. Tests: "every package the test support imports is declared in package.json",
  "a failing fetch exits 1 and leaves no .tmp behind". Acceptance: `npx vitest run scripts/` green;
  `grep -n "base1" docs/requirements/done/283-*.md` only hits the Done note. Remove TD-073 and
  TD-076 rows.

- **D7 — Story 287's test gaps.** Files:
  `src/renderer/src/modules/replays/useDemoPlay.test.ts` (keep `"engine mode still plays through
demo.play"` :322 by name; drop from the neighbour at :105 the assertions it duplicates),
  `src/renderer/src/modules/replays/components/PlaybackModeSwitch.test.tsx` (busy and error
  states; the component disables on `playing || busy` :36 and shows the store `error` as
  `role="alert"` :43-45), `scripts/flows/replays-playback-mode.mjs` (lock step :102-120).
  Tests: "is disabled while the mode is being saved", "shows a failed save as an alert"; flow step
  "the Settings switch is locked while a demo plays" — open Settings during playback, expect the
  `replays-settings-playback-mode` buttons disabled and its `-locked` text visible. Acceptance:
  `npx vitest run src/renderer/src/modules/replays/` green,
  `npm run ui:flow -- replays-playback-mode` green. Remove the TD-078 row; afterwards
  `docs/TECH-DEBT.md` has no TD-070–074/076–078 and `npm run check:docs` passes.

## Model Hints

- D4 → deliverable-hard: the swap fix is a Windows TOCTOU in the file-serving path across
  `integrated-session.ts` and `renderer-source.ts` — re-checking by path (the obvious fix) still
  follows a swapped parent, and bigint `ino`/`dev` semantics on NTFS junctions must be right.
- Review: → story-review-hard — a resolve that re-checks the realpath and then re-opens by path
  string passes every swap-before-serve unit test and reads correctly, yet still leaves the
  check-to-open window this story exists to close.

## Acceptance Tests

- AC1 → unit `scripts/engine/integrated-host-patch.test.mjs` › "the main loop is paused and
  resumed through exported functions"; engine lane `scripts/engine/verify.mjs` (`npm run
engine:verify`) › the no-invalid-export-warning and exports-present checks; unit
  `src/renderer/src/modules/replays/integrated/engine-module.test.ts` › "pause and resume call the
  engine's exported main-loop functions"; e2e `scripts/flows/replays-integrated-canvas.mjs` ›
  "Play after a lost context restarts without Stop" (loop paused on loss, resumed on Play).
- AC2 → e2e `scripts/flows/replays-integrated-canvas.mjs` › "Play after a lost context restarts
  without Stop"; unit `src/renderer/src/modules/replays/integrated/integrated-session.test.ts` ›
  "Play after a lost engine releases the dead session and starts again"; unit
  `scripts/engine/integrated-host-patch.test.mjs` › "the integrated build has no pointer-lock
  handler left".
- AC3 → unit `src/main/modules/replays/integrated-session.test.ts` › "a file whose parent folder
  was swapped after prepare is not served", "a swapped file of the same size is not served",
  "a junctioned baseq2 is refused as outside the installation", "a junctioned mod folder is
  refused, not served empty"; unit `src/main/lib/renderer-source.test.ts` › "engine data streams
  from the verified handle"; e2e `scripts/flows/replays-play-integrated.mjs` › "a junctioned mod
  folder is refused with visible text".
- AC4 → unit `scripts/lib/declared-imports.test.mjs` › "every package the test support imports is
  declared in package.json".
- AC5 → unit `scripts/engine/integrated-host-patch.test.mjs` › "patch 0008's integer mix-ahead
  applies only under **EMSCRIPTEN**"; engine lane `npm run engine:verify` (patches apply, build
  green).
- AC6 → unit `scripts/engine/fetch-data.test.mjs` › "a failing fetch exits 1 and leaves no .tmp
  behind"; story 283 text: D6's `grep` acceptance (a doc edit has no behaviour to test).
- AC7 → e2e `scripts/flows/replays-play-integrated.mjs` › "a demo whose game data is too large"
  (pads cap + 1 MiB under the harness cap).
- AC8 → unit `src/renderer/src/modules/replays/useDemoPlay.test.ts` › "engine mode still plays
  through demo.play" (the one remaining test of that behaviour); unit
  `src/renderer/src/modules/replays/components/PlaybackModeSwitch.test.tsx` › "is disabled while
  the mode is being saved", "shows a failed save as an alert"; e2e
  `scripts/flows/replays-playback-mode.mjs` › "the Settings switch is locked while a demo plays".
- AC9 → docs lane `npm run check:docs` (table stays valid) plus D7's acceptance: no TD-070–074 or
  TD-076–078 row left in `docs/TECH-DEBT.md` (a doc edit has no behaviour to test).

## Done

Closes TD-070 to TD-074 and TD-076 to TD-078: the engine exports its main-loop control, integrated Play restarts after a context loss, main serves only the pinned file identity and refuses linked-out game dirs, the cap flow no longer writes a gibibyte, and the test gaps are closed. TD-075 stays open.

Change type: fix

Commit message: `329: close S38 integrated-player findings (exported loop control, Play after lost context, identity-pinned game data, test gaps)`

Verification (narrow gate): typecheck, lint, build green; `npx vitest run --changed HEAD` 7910 passed; flows `replays-integrated-canvas`, `replays-play-integrated`, `replays-playback-mode` OK, plus `ui:flows --affected=HEAD` shards 1/2 and 2/2 green (`replays-stage` flaky once, passed on retry); `npm run check:docs` has one red outside this story (`systems-docs.docs.test.ts` "the sprint review checks the systems doc", docs/README.md, untouched here). Review: stage 1 FAIL with 6 findings, all fixed; stage 2 (hard) PASS, its test gap (swap after verification) closed with "a swap after the handle was verified does not change the bytes served".

- NOT RUN: `npm run engine:verify` (no Docker here) — the two new `verify.mjs` checks (no emcc export warning, `_emscripten_*_main_loop` present) and the patched-engine build are unobserved; patches 0001-0010 were checked to `git apply` cleanly in order. The local gitignored `resources/engine/q2pro.js` predates the new exports, so real-engine flows needed a temporary, restored shim for verification; rebuild the engine (`npm run engine:build`) before relying on them locally.
- AC → test: AC1 patch test + engine-module test + flow step "Play after a lost context restarts without Stop" passed (engine lane not run); AC2 same flow step, renderer integrated-session test, no-pointer-lock patch test passed; AC3 four main tests + "a swap after the handle was verified…" + renderer-source "engine data streams from the verified handle" + flow "a junctioned mod folder is refused with visible text" passed; AC4 declared-imports test; AC5 0008 mix-ahead test (engine lane not run); AC6 fetch-data test + 283 grep; AC7 flow "too large" step; AC8 useDemoPlay, PlaybackModeSwitch tests + Settings lock flow step; AC9 rows removed. No manual residue.

Decisions:

- The review's `docs/TECH-DEBT.md` row removal re-aligned the table (prettier). Line endings of four untouched docs scaffolds (CRLF in the worktree) were normalised to LF so `repo-hygiene` passes.
- Dropped the `ino === 0` fallback (untested, out of spec): identity is dev + ino + size. `spikes/281-engine-build/RESULT.md` patch-line count updated 975 → 1024.
- Behaviour note: a mod/write dir that is a symlink to outside the installation is now refused in integrated mode on Linux too (engine mode unaffected).
- Unfixed review findings, for TECH-DEBT: (1) patch 0009 keeps `get_mouse_motion`'s motion path live while grabbed (no pointer lock, no visible effect; engine could not be rebuilt here to remove it); (2) prepare's own `realpath` → `stat` pin is check-then-open by path (microsecond window; serving is identity-checked); (3) a junctioned asset subfolder (e.g. `ctf/maps`) is silently skipped, not refused (pre-existing).

tiers: D 7 / hard 1 · review default+hard · cycles 2 · agents 13
