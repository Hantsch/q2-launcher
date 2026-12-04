---
id: 316
title: Release builds ship the engine
status: done # draft -> ready -> in-progress -> done
created: 2026-10-30
---

## Requirement

As a user I want the installed launcher (Windows installer, Linux AppImage) to bring the
integrated player with it, so that it works without a developer setup.

Context:

- Source layout and build in [concept §8.1](../../concepts/integrated-demo-player.md), delivery in
  [concept §8.6](../../concepts/integrated-demo-player.md), open question F3 (artefacts are not
  checked in; the release job builds them).
- `electron-builder.yml`: `extraResources` (e.g. `resources/geoip` → `geoip`) and the per-platform
  `resources/bin` filters; `electron-builder.smoke.yml` is the smoke variant.
- Runtime resource resolution: `src/main/lib/resource-path.ts` (`resolveResourcePath`); the
  engine protocol handler from [[288]] must read `process.resourcesPath/engine/` in the package.
- `.github/workflows/release.yml`: jobs `plan` (ci-guard), `build-linux` (ubuntu-latest), `release`
  (windows-latest). `scripts/verify-release.mjs` is the local release gate (host + act).
  CLAUDE.md: a release needs a green `ci` run on its SHA.
- Constraints: `extraResources: - from: resources/engine, to: engine, filter: ['q2pro.js',
'q2pro.wasm', 'SOURCE.txt']`, no debug build in the package. A pre-check
  `scripts/engine/assert-artifacts.mjs` runs before `electron-builder` in the `package:*` scripts
  (like `fetch:7za`). The release job uses `actions/upload-artifact` / `download-artifact`; the
  Docker image is pinned by digest ([[281]]); optional cache for `.engine-build/` keyed by commit.
  `scripts/release.mjs` attaches the source tarball at `gh release create`; it is built by
  `scripts/engine/source-tarball.mjs` reproducibly (fixed mtime, sorted entries). The new
  `build-engine` job blocks, because both packages need it.
- Pushing and releasing is the maintainer's call (org rule); the story ends with a green local
  `verify:release` and act run, the workflow changed but not pushed.
- Not in scope: licence texts and About entries ([[317]]); ffmpeg in the package ([[313]], only
  after legal clarification); macOS.
- Depends on: [[288]], [[298]].

Expected manual residue: the installer on a clean Windows machine and the AppImage on a Linux
desktop — play a demo integrated, export briefly.

## Acceptance Criteria

- [x] **AC1** — After `npm run engine:build && npm run package:dir`,
      `release/<version>/win-unpacked/resources/engine/q2pro.wasm` exists next to `app.asar`, not
      inside it.
- [x] **AC2** — The unpacked package loads the engine in integrated mode through
      `q2launcher://engine/`; the packaged smoke (`npm run package:dir:smoke`) reports the engine
      `ready` event.
- [x] **AC3** — `npm run package:*` without engine artefacts stops with the message
      "run npm run engine:build"; a package without the engine is never produced silently.
- [x] **AC4** — A release-workflow job `build-engine` (Linux, Docker) builds the engine once with
      `npm run engine:build` and uploads `q2pro.js`, `q2pro.wasm` and `engine/SOURCE.txt`
      (upstream commit, patch hashes, emsdk digest) as an artefact
      (`act workflow_dispatch -W .github/workflows/release.yml -j build-engine` green).
- [x] **AC5** — `build-linux` and `release` download that artefact instead of building again, and
      the SHA-256 of the engine files is the same in both packages.
- [x] **AC6** — `npm run verify:release` runs the engine build and `npm run test:engine` (golden
      frames, A/V sync); a red engine test makes the gate red.
- [x] **AC7** — A release carries the source tarball `q2pro-engine-source-<version>.tar.gz`
      (pinned upstream state, `engine/patches/`, build scripts, Dockerfile) as an asset — the basis
      for L2 in [[317]].
- [x] **AC8** — The tarball is reproducible: two runs give the same SHA-256
      (`npx vitest run scripts/engine/source-tarball.test.mjs`).
- [x] **AC9** — The package size before and after is recorded in the sprint review against the
      budget from [[298]].
- [x] **AC10** — `docs/systems/replays-module.md` names the engine build under "External inputs".

## Open Questions

- ~~F10 / lane policy~~ — answered by the sprint default below.

## Decisions (Sprint)

- **(Default, user away)** F10 lane policy: the engine lane blocks releases (AC6 as written); CLAUDE.md test lanes are updated accordingly. Maintainer to confirm or revert after the sprint.
- AC2's "ready event" is proven by the packaged app compiling the wasm it serves and matching its SHA-256 to the shipped `SOURCE.txt`, because the integrated `ready` event fires before the engine loads and a real play needs game data the release runner does not have (L8).
- The engine route is `q2launcher://app/engine/` (story 288's path prefix on the existing host), which is what AC2's `q2launcher://engine/` means.
- `SOURCE.txt` also lists the SHA-256 of `q2pro.js`/`q2pro.wasm`, because that one file then proves AC5 in every package without a second manifest.
- `assert-artifacts.mjs` also refuses artefacts whose hashes differ from `SOURCE.txt`, because a half-copied or stale artefact is the other way a package ships without the right engine.
- The source tarball holds the upstream tree at the pinned commit (`git archive`), `engine/` and `scripts/engine/{build,lib}.mjs`, because a GPL source offer is only complete with the source itself.
- The tarball is a required Windows-set asset in `artifacts.mjs`, so a release without it is refused, not warned about.
- `verify:release` runs `engine:build` as a gate right after `npm run check` and treats an unreachable Docker as red, because packaging now refuses without the engine (AC3) and the binding F10 default makes the engine lane block releases — this replaces story 304's Docker skip.
- `linux-verify.yml` builds the engine before `package:linux`, because the advisory Linux lane would otherwise always be yellow on the new pre-check.
- `build-engine` caches `.engine-build/` keyed on `engine/UPSTREAM` + `engine/docker/**`, because those name the pinned upstream commit and toolchain.
- One CHANGELOG line under `### Added`, because "the installer brings the integrated player" is user-visible and not a refinement of an existing entry.
- AC9 is recorded by `/build` in `## Done` from the size line `assert-artifacts` prints, measured on `release/<v>/win-unpacked` with and without `resources/engine`, for the sprint review to copy.

## Plan

Artefacts stay unchecked-in (concept F3); every path that packages builds or downloads them.

1. `engine:build` writes `resources/engine/SOURCE.txt` (upstream repo+commit, patch SHA-256s,
   emsdk image digest from the Dockerfile `FROM`, artefact SHA-256s). New pre-check
   `scripts/engine/assert-artifacts.mjs` in every `package:*` script after `fetch:7za`; the
   `electron-builder.yml` engine filter gains `SOURCE.txt`; a release-guard test pins the entry.
2. New flow `packaged-engine`: fetches `/engine/q2pro.{js,wasm}` from the renderer, compiles the
   wasm under the real CSP; with `--app` it checks the hash against the package's `SOURCE.txt`.
3. `scripts/engine/source-tarball.mjs` (`npm run engine:source -- --version <v>`) writes
   `release/<v>/q2pro-engine-source-<v>.tar.gz` reproducibly (`tar` dep, sorted, fixed mtime,
   uid/gid 0); `artifacts.mjs` requires it.
4. `release.yml`: blocking `build-engine` job (ubuntu, Docker) → artefact `engine`;
   `build-linux` and `release` download it, never build; `release` runs the `packaged-engine`
   smoke after `about-release-notes`. `linux-verify.yml` builds the engine before packaging.
5. `verify:release`: `engine:build` gate after `check`, `engine:source` before the dry run,
   `packaged-engine` after the packaged smoke, `test:engine` last; no Docker = red.
6. Docs: CLAUDE.md lanes (release + engine rows), `replays-module.md` External inputs, concept
   §8.1/§17.10, CHANGELOG; `/build` records AC9 sizes in `## Done`.

Order: D1 → D2, D3 (independent) → D4 → D5 → D6. Finish with a green `npm run verify:release`
and the act run of `build-engine` (AC4); nothing is pushed.

## Deliverables

- **D1 — The engine ships with its provenance, and packaging refuses without it.**
  Files: `scripts/engine/build.mjs` (after copying, a release — not `--debug` — build writes
  `resources/engine/SOURCE.txt`: `upstream: <repo> <commit>` from `engine/UPSTREAM`, one
  `patch: <sha256> <name>` per `engine/patches/*.patch` in apply order, `emsdk: <image@sha256:…>`
  read from `engine/docker/Dockerfile`'s `FROM`, `sha256: <hex> q2pro.js` / `q2pro.wasm`);
  new pure helper `scripts/engine/source-info.mjs` (format + parse `SOURCE.txt`, used by build and
  assert); new `scripts/engine/assert-artifacts.mjs` (CLI + exported pure check: the three files
  exist and the two hashes match `SOURCE.txt`, else exit 1 with
  `engine artefacts missing in resources/engine - run npm run engine:build` (or `… do not match
SOURCE.txt - run npm run engine:build`); on success prints
  `engine: q2pro.wasm <bytes> bytes, gzip <bytes> (budget <max> from engine/budgets.json)`);
  `package.json` (`&& node scripts/engine/assert-artifacts.mjs` after `npm run fetch:7za` in
  `package:dir`, `package:dir:smoke`, `package:win`, `package:linux`); `.gitignore`
  (`resources/engine/SOURCE.txt`); `electron-builder.yml` (engine filter `q2pro.js`, `q2pro.wasm`,
  `SOURCE.txt`; comment names the pre-check). Mirror `scripts/fetch-7za.mjs` for the CLI shape,
  `src/main/release-guard-ffmpeg.test.ts` for reading `electron-builder*.yml`.
  Tests: `scripts/engine/assert-artifacts.test.mjs` (temp dirs, no Docker) › "packaging without
  engine artefacts stops and says run npm run engine:build", › "an artefact whose hash differs from
  SOURCE.txt stops packaging", › "the size line reports the wasm gzip size against the budget";
  `scripts/engine/source-info.test.mjs` › "SOURCE.txt names the upstream commit, every patch hash,
  the emsdk digest and both artefact hashes"; new `src/main/release-guard-engine.test.ts` › "the
  package carries the engine beside app.asar: three files, no debug build" (every
  `electron-builder*.yml` resolves to one `extraResources` entry `resources/engine` → `engine`
  with exactly that filter; `files:` never includes `resources/engine`).

- **D2 — Flow `packaged-engine`: the app compiles the engine it serves.**
  Files: new `scripts/flows/packaged-engine.mjs`; `scripts/flows/areas.json` (register it with
  the replays-player area and as a smoke-tier flow); engine fixture in `scripts/lib/fixture/`
  (mirror the `engineDir` / `Q2L_UI_ENGINE_DIR` env of `scripts/lib/fixture/replays-play.mjs:377`).
  Steps: in the renderer, `fetch('/engine/q2pro.wasm')` (the app's own origin, the
  `q2launcher://app/engine/` route) → 200, `WebAssembly.compileStreaming` succeeds under the
  document's CSP, `WebAssembly.Module.exports` is non-empty (export names may be minified); `fetch('/engine/q2pro.js')`
  → 200, non-empty. Unpackaged: the fixture dir holds a hand-written minimal wasm (bytes in the
  fixture) exporting one function plus a one-line `q2pro.js`. **With `--app` the flow sets no
  `Q2L_UI_ENGINE_DIR`** and asserts the fetched wasm's SHA-256 equals the `sha256 … q2pro.wasm`
  line of `<dir of --app>/resources/engine/SOURCE.txt` — a run against the fixture must fail
  there. Logs `engine ready: <sha256>` on success. Branch on packaged vs unpackaged like
  `scripts/flows/about-release-notes.mjs`.
  Test: the flow itself (e2e).

- **D3 — Reproducible source tarball, required by the release.**
  Files: new `scripts/engine/source-tarball.mjs` (CLI `--version <v> [--out <dir>]`, default
  `release/<v>/`; exported `buildSourceTarball({ root, version, outDir })`); `package.json`
  (`"engine:source": "node scripts/engine/source-tarball.mjs"`); `scripts/lib/release/artifacts.mjs`
  (`q2pro-engine-source-<v>.tar.gz` joins the Windows expected set); `artifacts.test.mjs`.
  Contents under the prefix `q2pro-engine-source-<v>/`: `upstream/` = `git -c safe.directory=*
-C .engine-build/src archive <commit from engine/UPSTREAM>` extracted to a temp dir (the build
  dir is root-owned on Linux runners; the work tree has patches applied, so never pack it
  directly), `engine/**`, `scripts/engine/build.mjs`, `scripts/engine/lib.mjs`. Missing checkout
  or wrong commit → exit 1 "run npm run engine:build". Pack with the `tar` dependency: sorted
  entry list, `portable: true`, fixed `mtime` (`new Date('2000-01-01T00:00:00Z')`), uid/gid 0,
  modes normalised to 0644/0755, gzip header mtime 0.
  Tests: `scripts/engine/source-tarball.test.mjs` (fixture tree + a temp git repo standing in for
  `.engine-build/src`) › "two runs give the same SHA-256", › "a touched file mtime does not change
  the tarball", › "the tarball holds the pinned upstream tree, the patches and the build scripts";
  `scripts/lib/release/artifacts.test.mjs` › "a release without the engine source tarball is
  refused".

- **D4 — `build-engine` job; both packages download its artefact.**
  Files: `.github/workflows/release.yml`, `.github/workflows/linux-verify.yml`,
  `scripts/workflows.test.mjs` (or `scripts/build-linux-workflow.test.mjs` where the build-linux
  assertions live).
  `build-engine` (ubuntu-latest, `needs: plan`, same `!cancelled()` guard as `build-linux`,
  **blocking — no continue-on-error**): checkout at `github.ref_name`, SHA guard like
  `build-linux`, `setup-node-electron` (`electron: 'false'`), `actions/cache` for `.engine-build/`
  keyed `engine-build-${{ hashFiles('engine/UPSTREAM', 'engine/docker/**') }}`,
  `npm run engine:build`, `npm run engine:source -- --version <planned>`, `upload-artifact`
  name `engine`, paths `resources/engine/q2pro.js`, `q2pro.wasm`, `SOURCE.txt` and
  `release/<planned>/q2pro-engine-source-<planned>.tar.gz`, `if-no-files-found: error`,
  retention 1. `build-linux`: `needs: [plan, build-engine]`, runs only when `build-engine`
  succeeded, `download-artifact` name `engine` to the workspace root before `package` (its
  continue-on-error convention). `release`: `needs: [plan, build-engine, build-linux]`,
  `if` requires `plan` **and** `build-engine` success but still tolerates a failed/skipped
  `build-linux`; downloads `engine` to the workspace root before `package:dir:smoke`; new step
  `npm run ui:flow -- packaged-engine --app="${{ steps.smoke-app.outputs.path }}"` after the
  `about-release-notes` smoke. `linux-verify.yml`: `npm run engine:build` before `package:linux`
  (its own advisory convention). Update the job-overview comment at the top.
  Under act, `build.mjs`'s `docker run -v` host paths must resolve: run act with `--bind` (or
  whatever `scripts/lib/act.mjs` / `scripts/verify-linux.mjs` already pass) so the workspace path
  is the same on host and container; fix there, not by special-casing act in the build.
  Tests: › "build-engine builds the engine once and uploads the artefacts and the source
  tarball", › "build-linux and release download the engine artefact and never build it",
  › "release waits for build-engine but not for build-linux". Verification run (by /build):
  `act workflow_dispatch -W .github/workflows/release.yml -j build-engine` green.

- **D5 — `verify:release` builds the engine first and checks the packaged engine.**
  Files: `scripts/lib/verify-release-plan.mjs` (`hostSteps`: `npm run engine:build` as a `gate`
  right after `npm run check`, no `requires: 'docker'`; `engine:source --version <planned>` after
  the release plan, a new `kind` resolved like `release-dry-run`; `npm run ui:flow --
packaged-engine --app=<packaged app>` after the about-release-notes smoke; `test:engine` stays
  last and blocking; CI-step mapping entries for the new `release.yml` steps), its test,
  `scripts/verify-release.mjs` (header comment and the new kind), `scripts/verify-release.test.mjs`.
  Tests: `scripts/lib/verify-release-plan.test.mjs` › "the engine is built before anything is
  packaged and test:engine runs last" (replaces "the engine lane builds the engine and runs
  test:engine after the release dry run"), › "a failing engine step turns the run red; an
  unreachable Docker is red too, with its reason" (replaces the skip test);
  `scripts/verify-release.test.mjs` existing › "every blocking CI step has a local step" stays green
  with the new release.yml steps.

- **D6 — Docs, lanes and changelog.**
  Files: `CLAUDE.md` (`## Test lanes`: release row command adds `build-engine` + the
  `packaged-engine` smoke; engine row Blocks → "Yes — runs in `verify:release` (release-prep);
  needs Docker"); `docs/systems/replays-module.md` (`## External inputs`: "Engine build:
  `npm run engine:build` → `resources/engine/{q2pro.js,q2pro.wasm,SOURCE.txt}`, packaged via
  `extraResources`, release job `build-engine`, source tarball per release"); concept
  `docs/concepts/integrated-demo-player.md` §8.1 (SOURCE.txt, assert, tarball) and §17 point 3
  (resolved by 316) and point 10 (Docker now required); `CHANGELOG.md` `### Added`: "The installer
  and the AppImage bring the integrated demo player's engine along." `/build` also measures
  `release/<v>/win-unpacked` with and without `resources/engine` and writes both sizes plus the
  wasm gzip size vs `engine/budgets.json` into `## Done` (AC9).
  Test: `npm run check:docs` green.

## Model Hints

- D4 → deliverable-hard: the `needs`/`if` chain must stop `release` on a failed `build-engine`
  while still tolerating a failed `build-linux`, and `build.mjs`'s `docker run -v` bind mounts
  must resolve under act — a version that passes the YAML tests can still be red on the runner.

Review: → default

## Acceptance Tests

- AC1 → unit `src/main/release-guard-engine.test.ts` › "the package carries the engine beside
  app.asar: three files, no debug build"; at runtime e2e `scripts/flows/packaged-engine.mjs`
  against the unpacked app (the route reads `process.resourcesPath/engine`, outside the asar).
- AC2 → e2e `scripts/flows/packaged-engine.mjs` (`npm run ui:flow -- packaged-engine
--app=<unpacked app>`, in `release.yml` and `verify:release`) — "engine ready" per the decision.
- AC3 → unit `scripts/engine/assert-artifacts.test.mjs` › "packaging without engine artefacts
  stops and says run npm run engine:build", › "an artefact whose hash differs from SOURCE.txt
  stops packaging".
- AC4 → unit `scripts/workflows.test.mjs` › "build-engine builds the engine once and uploads the
  artefacts and the source tarball"; unit `scripts/engine/source-info.test.mjs` › "SOURCE.txt
  names the upstream commit, every patch hash, the emsdk digest and both artefact hashes";
  workflow run `act workflow_dispatch -W .github/workflows/release.yml -j build-engine` (D4).
- AC5 → unit `scripts/workflows.test.mjs` › "build-linux and release download the engine artefact
  and never build it", › "release waits for build-engine but not for build-linux"; the identical
  hash is enforced per package by `assert-artifacts` (hashes vs `SOURCE.txt`) and checked at
  runtime by `packaged-engine` with `--app`.
- AC6 → unit `scripts/verify-release.test.mjs` › "the engine is built before anything is
  packaged and test:engine runs last", › "a failing engine step turns the run red; an engine build
  that cannot run (no Docker) is red too".
- AC7 → unit `scripts/lib/release/artifacts.test.mjs` › "a release without the engine source
  tarball is refused"; `scripts/engine/source-tarball.test.mjs` › "the tarball holds the pinned
  upstream tree, the patches and the build scripts".
- AC8 → unit `scripts/engine/source-tarball.test.mjs` › "two runs give the same SHA-256", › "a
  touched file mtime does not change the tarball".
- AC9 → unit `scripts/engine/assert-artifacts.test.mjs` › "the size line reports the wasm gzip size
  against the budget"; the before/after numbers are a record in `## Done` and the sprint review.
- AC10 → docs `npm run check:docs` (D6); content checked by the story review.

## Done

Change type: feat
Done: engine ships in every package with provenance. `SOURCE.txt` + `assert-artifacts` pre-check in all `package:*` scripts; flow `packaged-engine`; reproducible source tarball (required release asset); blocking `build-engine` job feeding `build-linux` and `release`; `verify:release` builds the engine first (unreachable Docker = red); lanes, docs, changelog.
Commit message: 316: release builds ship the engine (SOURCE.txt, assert-artifacts, source tarball, build-engine job)
Verification (narrow gate): build, typecheck, lint green; `vitest --changed HEAD` green after fixing two repo guards (test-kit temp dirs, `tar` declared in devDependencies); e2e-story `ui:flows --affected scripts/flows/packaged-engine.mjs` shards 1/2 + 2/2 green; `check:docs` green. Real run: `engine:build` + `package:dir` green, `resources/engine/` beside app.asar holds the 3 files, wasm sha matches `SOURCE.txt`, `packaged-engine --app=release/0.9.0/win-unpacked` logs `engine ready: c28a83eb…608602` (AC1, AC2, AC5). AC4: act run of the `build-engine` job green (~9 min, snapshot of the working tree; see Decisions).
AC -> test: AC1 release-guard-engine.test.ts + packaged-engine flow; AC2/AC5 packaged-engine flow + workflows.test.mjs; AC3/AC9 assert-artifacts.test.mjs; AC4 workflows.test.mjs + source-info.test.mjs + act; AC6 verify-release.test.mjs; AC7/AC8 source-tarball.test.mjs + artifacts.test.mjs; AC10 check:docs. All passed. Manual residue: installer on a clean Windows machine, AppImage on a Linux desktop (play a demo integrated, export briefly).
AC9 sizes (win-unpacked 0.9.0): 349,583,505 B (349.6 MB) with engine, 348,355,808 B (348.4 MB) without `resources/engine` (+1.23 MB); q2pro.wasm 1,020,991 B, gzip 413,560 B vs budget 600,000 B (186,440 B headroom).
Decisions: act cannot run `release.yml -j build-engine` against the local tree (checkout of `github.ref_name`, `needs.plan`), so the job was run from a standalone workflow generated by `releaseJobsWorkflowText` over a working-tree snapshot, with `--bind` and `ENGINE_DOCKER_HOST_ROOT` (build.mjs rebases its `docker run -v` sources; Docker Desktop mounts act's `/mnt/c/...` workspace path empty). `verify:linux`'s generated workflow now builds the engine first. `scripts/flow-select.test.mjs` smoke cap raised 15 -> 16 for the new smoke flow. The `verify:release` tests live in `scripts/verify-release.test.mjs` (no separate plan test file). Review: UNCLEAR on missing Done evidence only; fixed symlink handling, executable bit and test strength of the tarball, doc contradictions. Open (not fixed): build-engine cache key omits `engine/patches/**` (per story decision); tarball gzip bytes are stable per Node/zlib version; the 0755 assertion runs on Linux only.
tiers: D 6 / hard 1 · review default · cycles 1 · agents 12
