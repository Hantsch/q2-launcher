---
id: 298
title: The engine ships as an optimized build within budgets
status: done # draft -> ready -> in-progress -> done
created: 2026-10-30
---

## Requirement

The integrated player runs smoothly and loads fast, so 60 fps playback and an export at least in
real time are possible (success criterion K6). The MashedD fork builds with `-O0` and
`-sASSERTIONS=2` ("Avoid optimizer/wasm validation issues"). This story makes the optimized
build the default and pins size and speed budgets.

It is planned for the export sprint rather than the final hardening sprint, because the export's
speed depends on it.

Context:

- [concept §8.1](../concepts/integrated-demo-player.md) (link flags), risk R1 in
  [concept §11](../concepts/integrated-demo-player.md), success criterion K6.
- [[281]] found the highest working optimization level (`spikes/281-engine-build/RESULT.md`). [[284]]
  measured fps, RAM and load time.
- Constraints:
  - Budgets are relative, because CI and developer machines differ. Size is absolute (e.g.
    ≤ 8 MB gzip, a placeholder until measured). Times are factors against a baseline on the same
    machine; `--baseline` writes it to `.engine-test/baseline.json`.
  - Per `/test-gates`, a hard time limit does not belong in the blocking PR lane. The budget runs
    in the engine lane (manual and in `verify:release`, see [[304]]) or in the manual perf lane
    (`perf.yml`).
  - Levers if `-O2` fails: `-O2` only for `src/refresh` and `src/client` (Meson
    `override_options`), `-fno-strict-aliasing`, a newer emsdk in the Dockerfile. Each change is
    recorded in the spike `RESULT.md`.
  - Keep `-sALLOW_MEMORY_GROWTH=1`. Set `-sINITIAL_MEMORY` to the need measured in [[284]], not
    512 MB as in the fork.
- Not in scope: packaging ([[316]]); moving the engine into a worker. That is only needed if load
  stalls break the budget (risk R8), and would be a new story.
- Expected manual residue: AC6 on the maintainer's reference PC, and whether 60 fps playback on a
  real GPU is stutter-free.
- Depends on: [[281]], [[284]].

## Acceptance Criteria

- [ ] **AC1** — `npm run engine:build` without options builds the release build with `-O2` (or the
      highest working level justified in `RESULT.md`), without `ASSERTIONS`, with
      `-sENVIRONMENT=web`; the build log shows the flags.
- [ ] **AC2** — `npm run engine:build -- --debug` builds `-O0 -g -sASSERTIONS=2` into
      `resources/engine/debug/`.
- [x] **AC3** — The launcher loads the debug build only when `Q2L_ENGINE_DEBUG=1` is set.
- [ ] **AC4** — `npm run engine:budget` measures: - WASM size (gzip), - start-up time to `ready`, - load time of the shareware test demo to its first frame, - mean frame time over 30 s of playback under SwiftShader, - step time at 1080p.

      It writes `.engine-test/budget.json` and exits non-zero on any overrun of
      `engine/budgets.json`.

- [ ] **AC5** — The release build renders the same golden-frame hashes as the `-O0` build:
      `npm run test:engine -- --only=golden` passes with the release build.
- [ ] **AC6** — On the maintainer's reference PC, a 1080p60 export runs at least in real time. The
      value is recorded in `engine/budgets.json` as the reference.
- [x] **AC7** — `engine/budgets.json` is committed, and each value's origin is documented.
- [x] **AC8** — Concept §8.1 names the optimization level actually used.

## Open Questions

1. ~~Which machine is the reference PC for the absolute export budget (AC6)?~~ answered → Decisions (Sprint)

## Decisions (Sprint)

- **(User)** Reference PC for the absolute export budget (AC6): this dev machine, recorded with its CPU/GPU in the story.
- `-O2` stays the release level and no fallback lever is pulled: [[281]]'s `RESULT.md` already records "-O2 builds and validates" and `build.mjs` defaults to `O2`, so AC1's remaining work is showing the flags in the build log.
- `-sINITIAL_MEMORY` stays at 128 MB (patch 0005): [[284]] measured a 134217728-byte heap with no growth on shareware, retail and the 180 MB padded run, so 128 MB is the measured need.
- The debug build's extra flags (`-g -sASSERTIONS=2`) are passed by `engine/docker/build.sh` as meson `c_args`/`c_link_args`, not by a new patch: they are build-mode flags, and the patch series carries source changes only.
- `Q2L_ENGINE_DEBUG=1` is honoured only when `app.isPackaged` is false, and a missing debug build is not replaced by the release build: a release never serves a debug engine, and a silent fallback would hide which build is running.
- `Q2L_UI_ENGINE_DIR` (UI harness fake engine) wins over `Q2L_ENGINE_DEBUG`: flows must stay on the fake engine whatever the developer's shell exports.
- `engine:budget` drives Electron through `spikes/lib/engine-launch.mjs` and `engine-window.mjs` by import, not a promoted copy: [[304]] builds the lasting Playwright engine harness, and promoting the spike helpers twice is waste.
- Frame time is the time spent inside one engine frame (main-loop pre/post hooks), not the rAF interval: rAF is vsync-capped and would report 16.7 ms whatever the build costs.
- A missing `.engine-test/baseline.json` stops `engine:budget` non-zero with a pointer to `--baseline`; it never skips the time budgets silently.
- Initial budgets: gzip size = measured size + 25 % rounded up to 0.1 MB (replaces the 8 MB placeholder), time factors 1.25× against the baseline: 25 % absorbs run-to-run noise on one machine while still catching an `-O0` regression (2.5× the wasm, far slower steps).
- AC5 is proven with `npm run engine:budget -- --parity` (release vs debug build, 640×480, 30 fps, seed 1, SHA-256 of every 15th frame, the [[285]] method) instead of `test:engine --only=golden`: the golden lane is [[304]], increment 5, not in S39; 304 takes over this proof when it lands.
- AC6 is measured on this machine with `npm run engine:budget -- --renderer=gpu --reference`, which writes the 1080p step time (must be ≤ 16.7 ms) plus CPU/GPU into `budgets.json` `reference`; the end-to-end 1080p60 export speed is manual residue, because the export pipeline lands only with 299–303 later in this sprint.
- `engine:budget` is a local, manual command in the existing engine lane; it joins no `npm test`, `ci.yml` or `verify:release`, and the `CLAUDE.md` lane table is not edited: time budgets do not belong in a blocking lane (`/test-gates`), and lane policy is the maintainer's.
- No changelog entry: `-O2` already shipped with [[281]]; the debug switch and the budget command change nothing a user sees.

## Plan

`-O2` is already the default (281). The story adds the debug build and its switch, a budget
command, and pins the measured numbers.

1. **Build modes** (D1): `--debug` in `scripts/engine/lib.mjs` `parseArgs` → `O0` + `-g -sASSERTIONS=2`
   via `build.sh`, staged separately, copied to `resources/engine/debug/`. `build.sh` prints the
   effective compile and link flags; two new `engine:verify` checks pin release and debug flags.
2. **Debug switch** (D2): `resolveEngineRoot` gains a debug flag; `src/main/index.ts` reads
   `Q2L_ENGINE_DEBUG` before `boot-env` strips `Q2L_*`, unpackaged only.
3. **Budget command** (D3, hard): `scripts/engine/budget.mjs` + `scripts/engine/budget/` page:
   SwiftShader Electron run measuring the five AC4 numbers; pure `budget-check.mjs` compares them
   with `engine/budgets.json` and the baseline.
4. **Parity + reference** (D4): `--parity` (release vs debug frame hashes), `--renderer=gpu
   --reference` (writes the reference block with CPU/GPU).
5. **Pin numbers + docs** (D5): run baseline, budgets, parity and reference on this machine;
   commit `engine/budgets.json` with an origin per value; concept §8.1 names `-O2`; record the
   CPU/GPU in `## Done`.

Order: D1 → D2 → D3 → D4 → D5. D2 is independent of D3/D4.

## Deliverables

- **D1 — The build has a release and a debug mode, and the log shows the flags.**
  Files: `scripts/engine/lib.mjs` (`parseArgs`: `--debug` → `{ opt: 'O0', debug: true }`; `--debug`
  with `--opt` other than `O0` is an error; keep `O2` default), `scripts/engine/build.mjs` (debug
  stages in its own work subdir, e.g. `.engine-build/out-debug`, and copies `q2pro.js` + `q2pro.wasm`
  to `resources/engine/debug/`; release still to `resources/engine/`), `engine/docker/build.sh`
  (a third arg `--debug` adds `-Dc_args=-g -Dc_link_args="-g -sASSERTIONS=2"` to `meson setup`; after
  the build, print a `@@FLAGS@@` block: the unique compile flags from `compile_commands.json` and the
  final link command — `build.mjs` echoes it to its log), `.gitignore` (`resources/engine/debug/`),
  `scripts/engine/verify.mjs` (two checks, mirror the existing named checks there).
  Release link must carry `-O2`, `-sENVIRONMENT=web`, no `ASSERTIONS`, no `-g`; leave patch 0005's
  `-sINITIAL_MEMORY=128MB` and `-sALLOW_MEMORY_GROWTH=1` as they are.
  Tests: unit `scripts/engine/lib.test.mjs` › "--debug builds O0 with assertions into the debug
  folder" (parseArgs result + rejection of `--debug --opt=O2`); engine lane `scripts/engine/verify.mjs`
  checks "the default build links -O2 for the web without assertions" and "the debug build carries
  -O0 -g -sASSERTIONS=2 into resources/engine/debug" (both read the `@@FLAGS@@` block).

- **D2 — `Q2L_ENGINE_DEBUG=1` serves the debug build in an unpackaged launcher.**
  Files: `src/main/lib/renderer-source.ts` (`resolveEngineRoot(harness, shippedRoot, debug: boolean)`:
  `Q2L_UI_ENGINE_DIR` override first, else `debug ? join(shippedRoot, 'debug') : shippedRoot`; the
  `ENGINE_FILE_NAMES` allowlist is unchanged), `src/main/index.ts` (~l.255–275: compute
  `debug = !app.isPackaged && process.env.Q2L_ENGINE_DEBUG === '1'` where the env is still unstripped —
  see the rule in `src/main/lib/boot-env.ts:6-9`; log one line naming the debug root when on; no
  fallback if the debug files are missing), `src/main/lib/renderer-source.test.ts` (extend the
  `resolveEngineRoot` tests at ~l.484–507), `docs/systems/replays-module.md` (one line next to
  `Q2L_UI_ENGINE_DIR`: what `Q2L_ENGINE_DEBUG` does, unpackaged only).
  Tests: unit `src/main/lib/renderer-source.test.ts` › "the debug flag serves the engine from the
  debug folder", › "without the debug flag the shipped engine is served", › "the UI harness engine
  dir wins over the debug flag"; the packaged/unpackaged gate is a pure helper
  (`engineDebugRequested(env, isPackaged)`) in the same file with › "a packaged launcher ignores
  Q2L_ENGINE_DEBUG".

- **D3 — `npm run engine:budget` measures the engine and checks the budgets.**
  Files: `scripts/engine/budget.mjs` (CLI; `package.json` script `"engine:budget": "node
  scripts/engine/budget.mjs"`), `scripts/engine/budget/main.mjs` + `page.js` (Electron side; open the
  window with `spikes/lib/engine-window.mjs`, launch with `launchElectron` and inputs from
  `resolveEngineInputs` in `spikes/lib/engine-launch.mjs`; mirror the step loop of
  `spikes/285-deterministic-step/` — `Module.pauseMainLoop()` before stepping, `_q2l_step(ms)`,
  `_q2l_frames_rendered()`), `scripts/engine/budget-check.mjs` (pure), `scripts/engine/budget-check.test.mjs`,
  `.gitignore` (`.engine-test/`).
  Switches: `--use-angle=swiftshader --enable-unsafe-swiftshader` (default `--renderer=swiftshader`).
  Demo: the shareware test demo `tests/engine/demos/move-fire.dm2` (the 284 default).
  Measures, written to `.engine-test/budget.json`: (1) `wasmGzipBytes` — `zlib.gzipSync` of
  `q2pro.wasm`, level 9; (2) `startupMs` — factory call to the engine's ready (`onRuntimeInitialized`
  / `callMain` returned); (3) `firstFrameMs` — `demo` command to the first increment of
  `_q2l_frames_rendered()` after it (not the console/loading background); (4) `meanFrameMs` — mean
  time spent inside one main-loop iteration (`Module.preMainLoop`/`postMainLoop` stamps) over 30 s of
  real-time playback — never the rAF interval, which is vsync-capped; (5) `step1080pMs` — canvas and
  `_q2l_resize` at 1920×1080, main loop paused, mean of 300 `_q2l_step(1000/60)` calls each followed by
  a `gl.finish()`. `--baseline` writes the same object to `.engine-test/baseline.json` and exits 0.
  `budget-check.mjs` `checkBudget(measured, baseline, budgets)` → list of overruns: size absolute
  (`wasmGzipBytes ≤ budgets.size.wasmGzipBytes.max`), times `measured ≤ baseline × maxFactor`.
  Exit 1 on any overrun (each printed with value, limit, metric), on a missing baseline (pointer to
  `--baseline`), on a missing engine or shareware cache (pointers to `engine:build`/`engine:data`).
  Tests: unit `scripts/engine/budget-check.test.mjs` › "a time over its factor against the baseline is
  an overrun", › "a wasm over the gzip budget is an overrun", › "within every budget there is no
  overrun", › "a missing baseline is an error naming --baseline". The Electron run itself is the engine
  lane (`npm run engine:budget`), run by D5.

- **D4 — `--parity` compares release and debug frames; `--reference` records the GPU number.**
  Files: `scripts/engine/budget.mjs`, `scripts/engine/budget/main.mjs` + `page.js`,
  `scripts/engine/budget-check.mjs`, `scripts/engine/budget-check.test.mjs`.
  `--parity`: run the step page twice, once on `resources/engine/`, once on `resources/engine/debug/`
  (missing → exit 1 pointing to `engine:build -- --debug`), each at 640×480, 30 fps, `_q2l_seed(1)`,
  300 steps, SHA-256 of `gl.readPixels` RGBA in the same task as every 15th step (the
  `spikes/285-deterministic-step/` method); `compareHashes(a, b)` (pure) → first differing frame index
  or none; print "parity: N/N equal" and exit 1 naming the first differing frame. `--renderer=gpu`
  drops the SwiftShader switches. `--reference` (requires `--renderer=gpu`) measures `step1080pMs` and
  writes `reference: { step1080pMs, cpu: os.cpus()[0].model, gpu: <app.getGPUInfo('basic') device
  string>, date, origin }` into `engine/budgets.json`, failing when `step1080pMs > 1000/60`.
  Tests: unit `scripts/engine/budget-check.test.mjs` › "frame hashes that differ name the first
  differing frame", › "equal frame hashes report N/N equal".

- **D5 — The numbers are measured on this machine, committed and documented.**
  Run on this dev machine: `npm run engine:build`, `npm run engine:build -- --debug`, `npm run
  engine:budget -- --baseline`, `npm run engine:budget`, `npm run engine:budget -- --parity`,
  `npm run engine:budget -- --renderer=gpu --reference`, `npm run engine:verify`.
  Files: `engine/budgets.json` (`size.wasmGzipBytes.max` = measured + 25 % rounded up to 0.1 MB;
  `time.<metric>.maxFactor` = 1.25 for the four times; `reference` from D4; every value has an
  `origin` string naming the command, date and story), `docs/concepts/integrated-demo-player.md` §8.1
  (link flags line names `-O2` as used, "per story 281 `RESULT.md`"; the R1 line there and in §11 says
  resolved; one line on `--debug`/`Q2L_ENGINE_DEBUG` and `engine:budget`),
  `scripts/engine/spike-result.docs.test.mjs` (two tests), story `## Done` (CPU/GPU, the numbers).
  Tests: unit `scripts/engine/spike-result.docs.test.mjs` › "the concept names the build's default
  optimisation level" (reads `parseArgs([]).opt` from `lib.mjs` and finds it in §8.1), › "every engine
  budget names its origin" (parses `engine/budgets.json`: every leaf budget and `reference` carry a
  non-empty `origin`; `reference` has `cpu`, `gpu`, `step1080pMs`).

## Model Hints

- D3 → deliverable-hard: a new Electron measurement harness whose numbers can be silently wrong —
  the first frame taken from the loading background, frame time read from the vsync-capped rAF
  interval, or a step time without `gl.finish()` that measures only command submission.
- Review: → default

## Acceptance Tests

- AC1 → engine lane `scripts/engine/verify.mjs` › "the default build links -O2 for the web without
  assertions" (+ unit `scripts/engine/lib.test.mjs` › "--opt accepts O0, O1, O2 and rejects anything
  else", existing, for the `O2` default).
- AC2 → engine lane `scripts/engine/verify.mjs` › "the debug build carries -O0 -g -sASSERTIONS=2 into
  resources/engine/debug"; unit `scripts/engine/lib.test.mjs` › "--debug builds O0 with assertions
  into the debug folder".
- AC3 → unit `src/main/lib/renderer-source.test.ts` › "the debug flag serves the engine from the debug
  folder", › "a packaged launcher ignores Q2L_ENGINE_DEBUG" (a developer env switch, no user surface).
- AC4 → unit `scripts/engine/budget-check.test.mjs` › "a time over its factor against the baseline is
  an overrun", › "a wasm over the gzip budget is an overrun", › "a missing baseline is an error naming
  --baseline"; the measurement run is the engine lane `npm run engine:budget` (D5 runs it).
- AC5 → engine lane `npm run engine:budget -- --parity` ("parity: N/N equal"; pure compare in unit
  `scripts/engine/budget-check.test.mjs` › "frame hashes that differ name the first differing frame").
  [[304]]'s `test:engine --only=golden` takes this over when it lands.
- AC6 → engine lane `npm run engine:budget -- --renderer=gpu --reference` on this machine (1080p step
  ≤ 16.7 ms, recorded with CPU/GPU) + unit `scripts/engine/spike-result.docs.test.mjs` › "every engine
  budget names its origin" for the recorded reference. **Manual residue:** a full 1080p60 export runs
  at least in real time — needs the export pipeline (299–303) and a real GPU; checked in the S39
  review. Also manual residue: 60 fps playback on a real GPU is stutter-free (perceptual).
- AC7 → unit `scripts/engine/spike-result.docs.test.mjs` › "every engine budget names its origin".
- AC8 → unit `scripts/engine/spike-result.docs.test.mjs` › "the concept names the build's default
  optimisation level".

## Done

Summary: Debug build mode (`engine:build -- --debug`, `@@FLAGS@@` block in the build log, two engine:verify checks), `Q2L_ENGINE_DEBUG=1` switch (unpackaged only, harness dir wins, no fallback), `engine:budget` command (measure, `--baseline`, `--pin`, `--parity`, `--renderer=gpu --reference`) with a pure `budget-check.mjs`, concept §8.1 and docs tests. Also fixed three stale repo-meta test reds left by stories 295-297 (areas.json `replays-player` area, fixed sleep in `replays-play-integrated.mjs`, `mockClient` in `native-player.test.ts`).
Change type: build
Commit message: 298: engine debug build mode + Q2L_ENGINE_DEBUG switch, engine:budget (measure/baseline/pin/parity/reference), budgets.json unmeasured, concept 8.1 names -O2
Verification (narrow gate: `npx vitest run --changed HEAD` + `scripts/engine` + renderer-source tests + docs config; typecheck, lint, build green; no e2e mapped): all 14 named unit/docs tests ran and passed (AC1/AC2 lib tests, AC3 four renderer-source tests, AC4 four budget-check tests, AC5 compareHashes tests, AC7/AC8 docs tests); 3 pre-existing sprint reds fixed, re-run green. Review (default, 1 cycle): no blocking findings.
Manual residue (Docker unavailable, nothing measured, no numbers invented) — run later in this order: `npm run engine:build`, `npm run engine:build -- --debug`, `npm run engine:verify` (AC1, AC2 flag checks), `npm run engine:budget -- --baseline`, `npm run engine:budget -- --pin` (AC4/AC7 measured values into `engine/budgets.json`, currently null), `npm run engine:budget` (AC4), `npm run engine:budget -- --parity` (AC5), `npm run engine:budget -- --renderer=gpu --reference` (AC6 step time, CPU/GPU). AC6 end-to-end 1080p60 export and stutter-free 60 fps remain manual residue (needs 299-303 and a real GPU). ACs 1, 2, 4, 5, 6 are therefore not ticked.
Decisions: `engine/budgets.json` uses `null` for unmeasured values with an `origin` naming the pin command; `checkBudget` reports `unmeasured` (never skips, never invents). Added `--pin` (writes budgets from a measurement: size +25 % to 0.1 MB decimal, factor 1.25) so the later step is one command. Since story 294 the engine has no own main loop: the page drives `_q2l_frame` per animation frame, `meanFrameMs` is time inside that call; demo (29.5 s) restarts to fill 30 s. Local engine build predates `_q2l_frame`/`_q2l_state`, so the harness stops with a rebuild pointer. Baseline taken with another `--renderer` is an error. Open points: `meanFrameMs` has no gl.finish (CPU cost per frame); the AC8 docs test also passed against the old doc (names the default, does not prove the edit).
tiers: D 5 / hard 1 · review default · cycles 1 · agents 9
