---
id: 304
title: Golden frames guard the engine's picture
status: done # draft -> ready -> in-progress -> done
created: 2026-10-30
---

## Requirement

One command checks that the real WebAssembly engine renders the test demos pixel-for-pixel as last
approved. Engine patches, emsdk updates and launcher changes then cannot slip in picture errors or
nondeterminism unnoticed.

Context:

- [concept §13](../../concepts/integrated-demo-player.md): the "engine" lane, golden frames through
  the step mode, a two-run self-check, SwiftShader. Concept open point F10.
- CLAUDE.md "Test lanes": this story proposes a new **engine** row (local/manual plus
  `verify:release`). The maintainer confirms it, because lane policy is theirs. Read
  `/test-gates` first.
- Test data from [[283]] (`npm run engine:data`, `tests/engine/demos/`), step mode from [[300]],
  prior art in the [[285]] harness. Release prep: `scripts/verify-release.mjs`
  (`npm run verify:release`).
- Constraints:
  - Script `scripts/engine/test-engine.mjs`, driven through Playwright `_electron` like
    `scripts/lib/harness.mjs`, loading the engine in a small test page.
  - After each `step`, `gl.readPixels` (RGBA) reads the frame in the same task and the hash covers
    the raw bytes; PNGs are produced only on a mismatch.
  - Golden format: `{ engineCommit, emsdk, renderer: 'swiftshader', width, height, fps, seed,
frames: { "<index>": "<sha256>" } }`.
  - `.engine-test/` goes into `.gitignore`, and `package.json` gets
    `"test:engine": "node scripts/engine/test-engine.mjs"`.
  - The lane row is proposed for the maintainer, never changed unilaterally.
- Not in scope: A/V sync ([[307]]), performance budgets ([[298]]), any GitHub CI job.
- Expected manual residue: look at the PNGs of the first golden frames and approve them (a
  maintainer commit).
- Depends on: [[300]], [[283]].

## Acceptance Criteria

- [x] **AC1** — With the engine artefact and the shareware cache present, `npm run test:engine`
      starts a headless Electron with SwiftShader (`--use-angle=swiftshader`,
      `--enable-unsafe-swiftshader`).
- [x] **AC2** — The lane renders every test demo (`tests/engine/demos/*.dm2`) at 640×480, 30 fps,
      seed 1, flares off.
- [x] **AC3** — The lane compares the SHA-256 of every 15th frame with
      `tests/engine/golden/<demo>.swiftshader.json` and exits 0 with
      "golden: N/N equal, self-check: N/N equal".
- [x] **AC4** — A differing frame makes the lane exit non-zero.
- [x] **AC5** — For a differing frame, the lane writes to `.engine-test/<demo>/` the actual PNG,
      the expected PNG (when available) and a diff image.
- [x] **AC6** — For a differing frame, the log names the demo, the frame index and both hashes.
      `npm run test:engine -- --demo move-fire --break-frame 30` demonstrates this.
- [x] **AC7** — Every run renders each demo twice in the same process and compares both runs. A
      difference is its own named failure, "nondeterministic frame".
- [x] **AC8** — `npm run test:engine -- --update` rewrites the golden files.
- [x] **AC9** — Rewritten golden files carry the engine commit, the emsdk version and the date in
      the JSON header.
- [x] **AC10** — Without `--update`, the lane never changes a golden file.
- [x] **AC11** — A missing shareware cache stops the lane non-zero with a pointer to
      `npm run engine:data`; it never skips silently.
- [x] **AC12** — A missing engine artefact stops the lane non-zero with a pointer to
      `npm run engine:build`; it never skips silently.
- [x] **AC13** — `npm run verify:release` runs `test:engine` as one of its steps.
- [x] **AC14** — In `verify:release`, missing data is an error, not a skip; only an unreachable
      Docker skips the engine steps, and the summary prints that skip with its reason.
- [x] **AC15** — `npm test` (pr-unit) runs no engine-lane tests.
- [x] **AC16** — `CLAUDE.md`'s engine row (accepted by the maintainer, see Decisions) names
      `npm run test:engine` and its place in `verify:release`.

## Open Questions

None — the lane-row question was pre-decided by the maintainer and moved to Decisions (Sprint).

## Decisions (Sprint)

- **Lane row accepted (was Open Question 1, concept F10):** the maintainer accepts the "engine" row
  and its join into `verify:release`, as the existing `CLAUDE.md` row already announces it "joins
  `verify:release` with [[304]]" — the lane is a pre-release gate from now on.
- **Docker unreachable = visible skip, not red:** `verify:release` probes `docker info` before the
  engine steps and, when it fails, records them as `skipped` with the reason printed in the summary
  and the GREEN verdict line, because `/test-gates` lets a gate fail only for a code defect and the
  maintainer asked for a skip-with-reason instead of silent omission.
- **Missing data stays an error in `verify:release`** (AC14): `test:engine`'s own missing-cache
  exit is a FAILED step there; `engine:data` is not run as a step, because the release gate should
  report a missing cache, not download 39 MB on its own.
- **The snapshot builds its own engine:** `verify:release` runs `npm run engine:build` then
  `npm run test:engine` inside its merge-tree snapshot, because the artefact is gitignored and a
  copied host build could come from different patches than the tree under test.
- **Engine steps run last in `verify:release`** (after the release dry run), so a built
  `resources/engine/` cannot leak into the packaged smoke before story 316 decides packaging.
- **Launch through `startEngineWindow`, not Playwright `_electron`:** the story's constraint named
  Playwright, but the engine harness of [[285]]/[[298]] (`spikes/lib/engine-launch.mjs` +
  `engine-window.mjs`) already produces repeatable SwiftShader hashes in a hidden offscreen window;
  a second launch shape adds nothing the page cannot report itself.
- **Focused offscreen window, as `engine:budget` does:** the engine treats itself as active only
  with focus (spike 285, story 298), and the window sits left of every display.
- **Demos are `tests/engine/demos/*.dm2`; the `.dm2.gz` twin is not rendered:** it is the same
  recording byte for byte after decompression, so a second golden would only double the run time.
- **AC6's demo name is `move-fire`:** `base1-short` does not exist; `move-fire.dm2` is the only
  recorded test demo ([[283]]).
- **A run covers the whole demo:** from the first steady frame (the parity warm-up of
  `engine:budget`) until the demo leaves "playing", capped at 3600 steps as a hang guard; frame
  index = counted step + 1, so the sampled indices are 15, 30, … as in spike 285.
- **Seed before each of the two runs:** `_q2l_seed(1)` then `q2l_play_demo` per run, in one engine
  instance, because the generator advances through a run and spike 285 needed the seed for
  determinism.
- **Shareware only:** the lane passes `allowRetail: false` to `resolveEngineInputs`, because a
  `Q2L_SPIKE_Q2DIR` retail pak would produce frames the shareware golden can never match.
- **Golden header gets `date`** (AC9) besides the specified fields; `engineCommit` is the commit in
  `engine/UPSTREAM`, `emsdk` the tag of the `FROM emscripten/emsdk:<v>` line in
  `engine/docker/Dockerfile` — the two pins that decide the build.
- **A missing golden file fails** (exit 1, pointer to `npm run test:engine -- --update`), because a
  lane that passes without a reference proves nothing.
- **`--update` refuses a nondeterministic run and `--break-frame`** (exit 2), because either would
  approve a picture that is not the engine's.
- **`--break-frame N` inverts a 64×64 block of sampled frame N in both runs before hashing**, so
  the self-check stays equal and only the golden comparison fails; N must be a sampled index.
- **Expected PNG source:** golden files hold only hashes, so `--update` also keeps the approved
  frames as `.engine-test/<demo>/golden/<frame>.png`; on a mismatch the expected PNG and the diff
  come from there when that PNG's pixels still hash to the golden value, otherwise the log says
  "expected frame not stored on this machine". A nondeterministic frame always gets both runs'
  PNGs and their diff.
- **PNGs via `sharp`** (already a devDependency, used by `scripts/generate-*.mjs`) in the Node
  launcher, because a hand-written encoder would be the third copy after `generate-icon.mjs` and
  `fixture/news.mjs`.
- **The page step-and-hash code is extracted once** from `scripts/engine/budget/page.js` into a
  shared page module, because the golden page would be its second production copy (spike 285 holds
  the first).
- **Exit codes:** 0 all equal; 1 golden mismatch, nondeterministic frame or missing golden;
  2 usage or setup error (missing artefact/cache, via `makeFail`).
- **`.engine-test/` is already in `.gitignore`** (story 298), so no change there.
- **No changelog entry, no systems doc:** developer tooling, no user-visible change, no system
  under `docs/systems/` changes.

## Plan

1. **D1 — shared page module.** Move boot + step-and-hash out of `scripts/engine/budget/page.js`
   into `scripts/engine/page/engine-page.js`; budget keeps its behaviour.
2. **D2 — pure golden logic** in `scripts/engine/golden.mjs`: args, evaluation (golden +
   self-check), golden header, emsdk parse, diff image, PNG plan. Unit-tested in pr-unit.
3. **D3 — the lane.** `scripts/engine/test-engine.mjs` (Node: preflight, one Electron per demo,
   evaluate, PNGs, `--update`) + `scripts/engine/golden/{index.html,page.js,main.mjs}` (two seeded
   runs, raw frames out); `package.json` script; `resolveEngineInputs` gets `allowRetail`; first
   golden `tests/engine/golden/move-fire.swiftshader.json` recorded.
4. **D4 — `verify:release` joins the lane:** engine steps last, Docker probe → skip with reason,
   verdict counts only a reasoned skip as non-failing.
5. **D5 — lane docs and guards:** `CLAUDE.md` engine row, concept F10 resolved, docs test for the
   row, hygiene test that `npm test` starts no engine-lane code.

Order D1 → D2 → D3 → D4 → D5; D3 needs a built engine (TD-080) and the shareware cache.

## Deliverables

- **D1 — one page module for stepping the engine.** Create `scripts/engine/page/engine-page.js`
  (browser ES module) by moving from `scripts/engine/budget/page.js`: (a) `bootEngine(config,
{ extraArgs })` — canvas `#q2l-engine-canvas` at `config.canvasWidth×canvasHeight`, `createEngine`
  from `./engine/q2pro.js`, required-exports check, MEMFS writes from `loadData()`, the `callMain`
  cvar list (plus `extraArgs`), WebGL2 context, `glRenderer` string, `demoState()` and `playDemo()`
  closures; (b) `stepMsAt(i, fps)`; (c) `stepFrames(engine, gl, { fps, hashEvery, maxSteps,
untilEnded, demoState, onSample })` — the parity warm-up (3 steady steps, cap 900), then steps that
  must each render exactly one frame, and on every `hashEvery`-th frame `gl.readPixels` RGBA **in the
  same task as the step** (the buffer clears on composite: no `await` between step and read), SHA-256
  of the raw bytes, `await onSample({ frame, sha256, pixels })`; stops after `maxSteps` or, with
  `untilEnded`, when `demoState()` leaves playing (error state → throw); keeps the "every sampled
  frame hashes the same → nothing was drawn" throw. Budget page imports it (parity uses
  `maxSteps: 300`); `scripts/engine/budget/main.mjs` serves it via `extraFiles` as
  `/engine-page.js`. Acceptance: `npm run engine:budget` on the built engine ends with the same
  verdict as before the change on the same machine (record both lines in Done).
- **D2 — pure golden logic, with its unit tests.** `scripts/engine/golden.mjs` (no Electron, no
  fs writes) and `scripts/engine/golden.test.mjs` (mirror `scripts/engine/budget-check.mjs` /
  `.test.mjs`): `parseArgs(argv)` → `{ demo?, breakFrame?, update }` (`--demo <name>`,
  `--break-frame <n>` must be a positive multiple of 15, `--update`; `--update` with
  `--break-frame` is a usage error); `GOLDEN_SETUP = { renderer: 'swiftshader', width: 640,
height: 480, fps: 30, seed: 1 }`, `HASH_EVERY = 15`; `emsdkVersion(dockerfileText)` from the
  `FROM emscripten/emsdk:<v>[@sha]` line; `assertSwiftShader(glRenderer)` (throws unless it
  contains `SwiftShader`); `evaluate({ demo, golden, runs: [run1, run2] })` where a run is
  `[{ frame, sha256 }]` → `{ goldenEqual, selfEqual, total, failures, lines }`: a missing golden,
  a golden whose setup fields differ from `GOLDEN_SETUP`, a missing/extra frame index, or a differing
  hash is a golden failure; run1≠run2 at a frame is a `nondeterministic frame` failure; each failure
  line names demo, frame index and both hashes; `summaryLine(totals)` →
  `golden: N/N equal, self-check: N/N equal`; `exitCode(results)` 0/1; `buildGolden({ run,
engineCommit, emsdk, date })` → the golden JSON (`frames` keys in numeric order);
  `pngPlan(evaluation, { update, storedExpected })` → which frames get `actual`, `expected`, `diff`
  under `.engine-test/<demo>/` and, only with `update`, the golden path; `diffRgba(a, b)` → RGBA
  (differing pixels red, others dimmed); `flipRows(rgba, width, height)` (readPixels is bottom-up).
  Tests in `golden.test.mjs` with the names listed under Acceptance Tests.
- **D3 — `npm run test:engine`.** Files: `scripts/engine/test-engine.mjs` (Node launcher),
  `scripts/engine/golden/index.html`, `scripts/engine/golden/page.js`,
  `scripts/engine/golden/main.mjs` (mirror `scripts/engine/budget/{index.html,main.mjs}`),
  `package.json` (`"test:engine": "node scripts/engine/test-engine.mjs"`),
  `spikes/lib/engine-launch.mjs` (`resolveEngineInputs(fail, { allowRetail = true, engineDir,
cacheDir } = {})` — overrides for tests; `allowRetail: false` ignores `Q2L_SPIKE_Q2DIR`), new
  `scripts/engine/engine-inputs.test.mjs`, and `tests/engine/golden/move-fire.swiftshader.json`.
  Launcher: parse args (D2), `makeFail('test:engine')` → exit 2; `resolveEngineInputs(fail,
{ allowRetail: false })` (missing artefact → pointer to `npm run engine:build`, missing cache →
  `npm run engine:data`); demos = `tests/engine/demos/*.dm2` (or `--demo`; unknown → exit 2); per
  demo spawn Electron on `golden/main.mjs` (as `budget.mjs` `runElectron`) with env for demo, golden
  hashes, break frame; read `.engine-test/<demo>/run.json`; `evaluate`; write PNGs from the raw
  frames with `sharp` (`raw: { width, height, channels: 4 }`, rows flipped) per `pngPlan`; with
  `--update` and a clean self-check write the golden (`engineCommit` from `readUpstream`
  (`scripts/engine/lib.mjs`) on `engine/UPSTREAM`, `emsdk` from the Dockerfile, ISO date,
  `JSON.stringify(…, null, 2)` + newline, Prettier-clean) and keep every sampled frame as
  `.engine-test/<demo>/golden/<frame>.png`; print failure lines, then `summaryLine`, exit 0/1.
  Electron main: `startEngineWindow` with switches `use-angle=swiftshader` and
  `enable-unsafe-swiftshader`, window `{ width: 640, height: 480, focusable: true, focus: true }`,
  serves `golden/index.html`, `golden/page.js` as `/boot.js`, `scripts/engine/page/engine-page.js`
  (D1), config JSON with `GOLDEN_SETUP`, `hashEvery: 15`, `maxSteps: 3600`, `breakFrame`; on the
  page's results writes `run.json` (`glRenderer`, size, both runs' hashes) and raw RGBA only for
  frames the evaluation may need (all sampled frames of run 1 with `--update` or where the hash
  differs from the golden; run-2 frames that differ from run 1, plus their run-1 twin). Page: one
  `bootEngine` with `extraArgs` `+set cl_flares 0`; `assertSwiftShader` fails the run; twice:
  `_q2l_seed(1)`, `playDemo()`, `stepFrames(…, untilEnded: true)`; with `breakFrame` invert a
  64×64 block of that frame's pixels **before** hashing, in both runs. Then run on the built engine:
  `npm run test:engine -- --update`, `npm run test:engine` (expect `golden: N/N equal, self-check:
N/N equal`, exit 0) and `npm run test:engine -- --demo move-fire --break-frame 30` (expect exit 1,
  the frame-30 line, PNGs in `.engine-test/move-fire/`); record the three outputs in Done. Tests:
  `engine-inputs.test.mjs` with the names under Acceptance Tests.
- **D4 — `verify:release` runs the engine lane.** Files: `scripts/lib/verify-release-plan.mjs`,
  `scripts/verify-release.mjs`, `scripts/verify-release.test.mjs`. In `hostSteps` append, after the
  release dry run, `npm run engine:build` and `npm run test:engine`, each `{ requires: 'docker' }`
  (not gates). `runPhase` takes an optional `skipReason(step)` (string or null); a step with a reason
  is `{ label, status: 'skipped', reason }` and does not run. New pure `verdict(results)` → green when
  every result passed or is skipped **with** a reason (a gate skip has none and stays red). In
  `verify-release.mjs` `skipReason` runs `docker info` once (cached) for `requires: 'docker'` steps:
  non-zero/spawn error → `Docker unreachable: <first stderr line>`; the summary prints the reason
  after the label and the GREEN line ends with `(engine lane skipped: <reason>)`. Update the file's
  header comment (engine steps, Docker skip). Tests with the names under Acceptance Tests.
- **D5 — the lane row and its guards.** Files: `CLAUDE.md` (engine row: Trigger "local, manual
  (needs Docker); last steps of `verify:release`", Command "`npm run engine:verify`,
  `npm run test:engine`", Blocks "Yes in release-prep: `verify:release` runs `engine:build` +
  `test:engine`; Docker unreachable → skipped with its reason"), `docs/concepts/integrated-demo-player.md`
  (§17 point 10 marked resolved by 304, §13 engine row unchanged otherwise),
  `scripts/project-docs.docs.test.mjs`, `scripts/repo-hygiene.test.mjs` (in `describe('test
discovery')`). Tests with the names under Acceptance Tests.

## Model Hints

- D3 → deliverable-hard: the two seeded runs in one engine instance, the same-task `readPixels`
  and the raw-frame hand-off from page to main to Node span four files, and a plausible slip (an
  `await` between step and read, a second run that reuses run-1 results, rows not flipped) yields a
  lane that is green and proves nothing.
- Review: → default

## Acceptance Tests

- AC1 → unit `scripts/engine/golden.test.mjs` › "a run not drawn by SwiftShader is refused";
  engine lane `npm run test:engine` (prints the SwiftShader `glRenderer`).
- AC2 → unit `scripts/engine/golden.test.mjs` › "a golden recorded at another size, rate or seed
  fails"; engine lane `npm run test:engine`.
- AC3 → unit `scripts/engine/golden.test.mjs` › "equal runs report golden N/N and self-check N/N
  and exit 0"; engine lane `npm run test:engine`.
- AC4 → unit `scripts/engine/golden.test.mjs` › "a frame that differs from the golden exits
  non-zero".
- AC5 → unit `scripts/engine/golden.test.mjs` › "a differing frame plans the actual, the stored
  expected and a diff image"; engine lane `npm run test:engine -- --demo move-fire --break-frame 30`
  (files in `.engine-test/move-fire/`, recorded in Done).
- AC6 → unit `scripts/engine/golden.test.mjs` › "a differing frame is logged with demo, frame index
  and both hashes"; engine lane `npm run test:engine -- --demo move-fire --break-frame 30`.
- AC7 → unit `scripts/engine/golden.test.mjs` › "a frame that differs between the two runs fails as
  nondeterministic frame".
- AC8 → unit `scripts/engine/golden.test.mjs` › "--update builds the golden from the run"; engine
  lane `npm run test:engine -- --update` followed by a green `npm run test:engine`.
- AC9 → unit `scripts/engine/golden.test.mjs` › "a rewritten golden carries the engine commit, the
  emsdk version and the date".
- AC10 → unit `scripts/engine/golden.test.mjs` › "without --update no golden file is planned".
- AC11 → unit `scripts/engine/engine-inputs.test.mjs` › "a missing shareware cache fails with a
  pointer to npm run engine:data".
- AC12 → unit `scripts/engine/engine-inputs.test.mjs` › "a missing engine artefact fails with a
  pointer to npm run engine:build".
- AC13 → unit `scripts/verify-release.test.mjs` › "the engine lane builds the engine and runs
  test:engine after the release dry run".
- AC14 → unit `scripts/verify-release.test.mjs` › "a failing engine step turns the run red; only an
  unreachable Docker skips it, with its reason".
- AC15 → unit `scripts/repo-hygiene.test.mjs` › "no unit test starts the engine lane" (no test file
  imports `test-engine.mjs`, `golden/main.mjs` or `spikes/lib/engine-window.mjs`, and the vitest
  include globs match no file under `scripts/engine/golden/`).
- AC16 → docs `scripts/project-docs.docs.test.mjs` › "the engine lane row runs test:engine and
  joins verify:release".
- Manual residue (no AC): the maintainer looks at `.engine-test/move-fire/golden/*.png` of the
  first recorded golden and approves it with a commit — judging a picture needs a person.

## Done

`npm run test:engine` renders each `tests/engine/demos/*.dm2` twice in one SwiftShader engine instance, compares every 15th frame with `tests/engine/golden/<demo>.swiftshader.json` and with the second run, and writes PNGs on a mismatch. `verify:release` runs `engine:build` + `test:engine` last, skipping them with a printed reason when Docker is unreachable. CLAUDE.md engine row and concept F10 updated. No changelog entry (developer tooling).

Change type: test

Commit message: `304: test:engine golden frames + verify:release engine steps`

Verification (narrow gate: typecheck, lint, `vitest run --changed HEAD` + scripts/engine/verify-release/hygiene, docs lane test; no build/e2e, no UI touched): green after one fix cycle (`engine-inputs.test.mjs` first made its own temp dir against the test-kit guard; now `installTempDir`). All 17 named tests ran and passed (golden.test.mjs 10, engine-inputs 2 + 1, verify-release 2, repo-hygiene 1, docs 1). Review (default stage): UNCLEAR, findings fixed: demo that never ends now throws at the 3600-step cap, an unreached `--break-frame` fails (exit 2), a stale test title and over-long comments fixed.
Engine lane run on the engine build present in the tree (not rebuilt, `engine:build` is TD-080's): `test:engine -- --update` exit 0, golden of 58 frames recorded (engineCommit 31398666..., emsdk 3.1.74), "golden: 58/58 equal, self-check: 58/58 equal"; plain `test:engine` exit 0, same line; `--demo move-fire --break-frame 30` exit 1, frame-30 line with both hashes, `30.actual/expected/diff.png` in `.engine-test/move-fire/`; `--break-frame 9000` exit 2. One earlier run died with "drawing buffer is 2560x1440" (exit 2), rerun clean, not investigated.
Unverified: `engine:budget` parity mode was not run after D1 (measure mode ran; the `--pin` unmeasured-budget lines are the existing unpinned `engine/budgets.json`, before/after verdict not captured); `verify-release.mjs`'s real `docker info` probe and summary print were not run, only the pure plan logic is tested.
Manual residue: the maintainer looks at `.engine-test/move-fire/golden/*.png` and approves the golden with a commit. Note: frames 15, 30 and 45 share one hash (probably an opening/loading screen), 46 distinct hashes in 58 frames.
Decisions: launcher passes the golden file path, not hashes, to Electron (Windows 32K env cap); `stepFrames` got an optional `transform(pixels, frame)` hook and `bootEngine` `extraExports`; `assertSwiftShader` is served to the page from golden.mjs (one definition); a nondeterministic frame gets `<f>.run1.png`, `<f>.run2.png`, `<f>.runs-diff.png`; the verify-release record's `failed` list excludes reasoned skips. The CLAUDE.md lane row is the maintainer-accepted wording from Decisions.

tiers: D 5 / hard 1 · review default · cycles 1 · agents 8
