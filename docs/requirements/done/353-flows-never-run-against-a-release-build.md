---
id: 353
title: Flows never run against a release build
status: done # draft -> ready -> in-progress -> done
kind: debt # feature | debt — debt counts against the profile's tech-debt-limit
created: 2026-12-09
---

## Requirement

As the maintainer I need every flow-running command to notice when `out/` is a release build without the dev-only modules, so a gate is never red for the build mode it found on disk.

Today ([solution review 2026-12-09](../../architecture/2026-12-09-solution-review.md)): in S47's gate 19 of 206 flows failed at `nav-mods` after `npm run build` replaced `out/` (TD-119). `ensureBuild` checks existence and mtime only (`scripts/lib/harness.mjs:99-120`); six commands share it (`ui:flow`, `ui:flows`, `ui:verify`, `ui:shot`, `ui:a11y`, `design:reference`), and four package scripts write a release `out/`.

## Acceptance Criteria

- [x] **AC1** — After `npm run build`, `npm run ui:flow -- mods-install` rebuilds with `build:dev` (or refuses with a message naming the build mode) instead of failing at `nav-mods`; a harness unit test proves the build-mode check with a seeded release marker.
- [x] **AC2** — The build mode of `out/` is recorded by the build itself (a marker file or a build-time constant), not inferred from file times.
- [x] **AC3** — All six commands above go through that one check: a search for another `out/` existence check in `scripts/` returns nothing.
- [x] **AC4** — TD-119 is removed from `docs/TECH-DEBT.md`.

## Open Questions

- ~~Rebuild silently vs refuse with a message.~~ answered → Decisions (Sprint)
- ~~Whether the packaged smoke's release build should write to a separate folder instead.~~ answered → Decisions (Sprint)

## Decisions (Sprint)

- **Rebuild, not refuse, and not silently:** `ensureBuild()` runs `npm run build:dev` when `out/` is missing, older than the sources, or not a development build, and prints one line naming the cause and the mode it found — a gate must not go red for the build it found, and `ui:verify`/`design:reference` already rebuild today, so refusing would regress them.
- **Refuse only where rebuilding is unsafe:** when a parent run already owns the build (`Q2L_BUILD_ENSURED=1`, set by `ui:flows` before it spawns flows or shards), `ensureBuild()` only checks and throws a `HarnessError` naming the mode — four parallel children rebuilding one `out/` under each other's running apps is worse than a red flow.
- **Marker file, not a bundle constant:** the build writes `out/main/build-mode.json` (`{"mode":"development"|"production"}`) through a small Vite plugin, because reading a JSON file needs no bundle parsing and electron-vite empties `out/main` on every build, so a marker can never outlive its build; a missing marker counts as "not development".
- **No separate output folder for the release/packaged build:** out of scope — the marker makes a release `out/` harmless to every flow command, and moving `package:*`'s output changes the blocking release lane for no further gain.
- **The marker module is shared:** `scripts/lib/build-mode.mjs` (+ `.d.mts`, the existing `fixture.d.mts` pattern) owns the file name, the plugin and the reader, so writer and reader cannot disagree on the path.
- **AC3 is pinned by a test, not a one-off grep:** a scan over `scripts/**/*.mjs` (tests excluded) fails on any `'out'` path existence check outside `harness.mjs`, so a seventh command cannot reintroduce its own check.

## Plan

1. **Marker (D1).** `scripts/lib/build-mode.mjs`: `BUILD_MODE_FILE = 'build-mode.json'`, `buildModePlugin(mode)` (emits the asset into the main bundle → `out/main/build-mode.json`), `readBuildMode(root)` (`'development' | 'production' | null`). `electron.vite.config.ts` adds the plugin to `main.plugins`.
2. **One check (D2).** `ensureBuild({ root, runBuild, env } = {})` in `scripts/lib/harness.mjs`: checks entries, mtime and mode; repairs by `npm run build:dev` unless `env.Q2L_BUILD_ENSURED === '1'`; re-checks after the build and throws if still wrong. Injectable root/runner for the unit test.
3. **Six commands converge (D3).** `verify.mjs` (`ui:verify`, `ui:shot`, `ui:a11y`) drops `ensureBuilt`/`runBuild`/`MAIN_ENTRY`/`RENDERER_ENTRY` for `ensureBuild()`; `design-reference.mjs` drops `ensureDevBuild` (a dev build always emits `design.html`); `flows-all.mjs` calls `ensureBuild()` once after the run lock and before any flow/shard, then sets `process.env.Q2L_BUILD_ENSURED = '1'`; `flow.mjs` keeps going through `withApp` → `ensureBuild()`. `--app=<path>` runs skip it as today. Scan test pins AC3. `docs/UI-VERIFICATION.md` step 1 updated.
4. **Docs (D4).** Remove TD-119 from `docs/TECH-DEBT.md`.

No change to `CLAUDE.md`'s lane table, CI workflows or `package:*` scripts.

## Deliverables

- [x] D1 — **The build records its mode.** New `scripts/lib/build-mode.mjs` exporting `BUILD_MODE_FILE = 'build-mode.json'`, `buildModePlugin(mode)` (a Vite/Rollup plugin whose `generateBundle` calls `this.emitFile({ type: 'asset', fileName: BUILD_MODE_FILE, source: JSON.stringify({ mode }) })`) and `readBuildMode(root)` (reads `<root>/out/main/build-mode.json`; returns its `mode`, or `null` when the file is missing or unparsable). Add `scripts/lib/build-mode.d.mts` (mirror `scripts/lib/fixture.d.mts`) so the TS config can import it. `electron.vite.config.ts`: add `buildModePlugin(mode)` to `main.plugins` (next to `externalizeDepsPlugin()`); `mode` is `'development'` for `build:dev`, `'production'` for `build`. Test `scripts/lib/build-mode.test.mjs`: the plugin emits `{"mode":"development"}` under `build-mode.json` (fake `this.emitFile`), and `readBuildMode` round-trips that file from a temp root and returns `null` without it. Acceptance: `npm run build:dev` leaves `out/main/build-mode.json` with `development`, `npm run build` with `production`; `npm run typecheck` green.
- [x] D2 — **`ensureBuild()` checks the mode and repairs.** `scripts/lib/harness.mjs` `ensureBuild(options = {})` with `{ root = REPO_ROOT, runBuild = <spawn npm run build:dev, stdio inherit, shell on win32>, env = process.env }`. Causes, in order: an entry (`out/main/index.js`, `out/renderer/index.html`) missing; build older than sources (existing mtime logic, keep `EXTRA_BUILD_INPUTS` and `newestSourceMtime`, now rooted at `root`); `readBuildMode(root) !== 'development'` (from D1's `scripts/lib/build-mode.mjs`). No cause → return. A cause and `env.Q2L_BUILD_ENSURED === '1'` → throw `HarnessError` naming the cause, and for the mode cause the mode found (`out/ is a production build without the dev-only modules` / `has no build-mode marker`) plus `npm run build:dev`. Otherwise print one line `building: npm run build:dev (<cause>)`, call `runBuild()`, throw `HarnessError` if it fails, re-check once and throw if a cause remains. Update the doc comment (it states the invariant, not history). Tests in `scripts/lib/harness.test.mjs`, a `describe('ensureBuild', …)` over a temp root with fresh entries and sources older than them: "a release marker makes it rebuild with build:dev" (seed `{"mode":"production"}`, fake `runBuild` writes a development marker → called once, no throw); "a release marker is refused, naming the mode, when a parent owns the build" (`env: { Q2L_BUILD_ENSURED: '1' }` → `HarnessError` whose message contains `production`, `runBuild` not called); "a development build that is current is left alone" (`runBuild` not called); "a missing marker counts as not development". The existing `withApp` tests keep injecting `ensureBuild` and stay green.
- [x] D3 — **All six commands go through `ensureBuild()`.** `scripts/verify.mjs` (`ui:verify`, `ui:shot`, `ui:a11y`): delete `MAIN_ENTRY`, `RENDERER_ENTRY`, `npmCommand`/`runBuild`/`ensureBuilt` and call `ensureBuild()` from `./lib/harness.mjs` where `ensureBuilt()` was called, skipped when `--app=` is given (as today). `scripts/design-reference.mjs`: delete `ensureDevBuild` and call `ensureBuild()` (a development build always emits `out/renderer/design.html`, so the mode check covers it). `scripts/flows-all.mjs` (`ui:flows`): in the top-level (non-child) run, after `acquireRunLock` and before seeding or spawning any flow or shard, call `ensureBuild()` (skip when the run targets `--app=`, if it supports it), then set `process.env.Q2L_BUILD_ENSURED = '1'` so every spawned `flow.mjs` and shard child (they inherit `process.env`) only checks and never rebuilds `out/` under a running sibling. `scripts/flow.mjs` (`ui:flow`) is unchanged: it reaches `ensureBuild()` through `withApp`, so standalone it repairs, under `ui:flows` it only checks. Remove any now-unused imports (`existsSync`, `execFileSync`, `spawnSync`). Test: add to `scripts/repo-hygiene.test.mjs` "only the harness checks for a built out/": scan `scripts/**/*.mjs` excluding `*.test.mjs` and `scripts/lib/harness.mjs` for an `existsSync`/`statSync` on a path built from `'out'` (e.g. `/join\([^)]*'out'\s*,\s*'(main|renderer)'/` near an `existsSync`), and fail naming the file. `docs/UI-VERIFICATION.md` step 1 (around line 32): `run()` calls the harness's `ensureBuild()`, which rebuilds with `npm run build:dev` when `out/` is missing, stale or not a development build (marker `out/main/build-mode.json`); under `ui:flows` the parent builds once and flows only check. Acceptance: after `npm run build`, `npm run ui:flow -- mods-install` prints the `building: npm run build:dev (…production…)` line and passes.
- [x] D4 — **TD-119 is closed.** Delete the TD-119 row from `docs/TECH-DEBT.md` (leave every other row untouched). Acceptance: `grep -c TD-119 docs/TECH-DEBT.md` prints 0; `npx vitest run scripts/tech-debt.test.mjs` and `npm run check:docs` green.

## Model Hints

- D3 → deliverable-hard: the build must be repaired exactly once per `ui:flows` run in the parent before any shard or flow spawns — a rebuild placed after the spawn, or an env flag that a shard child does not inherit, lets four parallel children rewrite `out/` under each other's running apps, which no unit test of `ensureBuild` sees.
- Review: → default

## Acceptance Tests

- AC1 → unit `scripts/lib/harness.test.mjs` › "a release marker makes it rebuild with build:dev" and › "a release marker is refused, naming the mode, when a parent owns the build"; the real path (`npm run build` then `npm run ui:flow -- mods-install`) is D3's acceptance step and is walked by the sprint gate's `ui:flows`, which runs after the gate's `npm run build`.
- AC2 → unit `scripts/lib/build-mode.test.mjs` › "the build plugin writes the mode into build-mode.json" and › "readBuildMode reads the marker back and is null without one".
- AC3 → unit `scripts/repo-hygiene.test.mjs` › "only the harness checks for a built out/".
- AC4 → no own test: a doc row deletion, D4's acceptance (`grep -c TD-119 docs/TECH-DEBT.md` = 0); `scripts/tech-debt.test.mjs` keeps the table valid.

## Done

`ensureBuild()` now records and checks the build mode: the build writes `out/main/build-mode.json` (Vite plugin in `scripts/lib/build-mode.mjs`), and the one check in `scripts/lib/harness.mjs` rebuilds with `npm run build:dev` for a missing, stale or non-development `out/`. `ui:verify`/`ui:shot`/`ui:a11y`, `design:reference`, `ui:flows` and `ui:flow` all go through it; `ui:flows` repairs once in the parent and sets `Q2L_BUILD_ENSURED=1` so flows and shards only check. TD-119 is removed.

Change type: test
Commit message: 353: ensureBuild checks the build mode marker and rebuilds a release out/, TD-119 closed

Decisions: no `--app=` skip in `flows-all.mjs` (it has no such flag); `build-mode.mjs` joins `EXTRA_BUILD_INPUTS` so editing the marker plugin marks a build stale; `readBuildMode` also returns null for an unknown mode value; the hygiene scan owner list is the harness only.

Verification (narrow gate; no e2e line maps to this story): `npm run build:dev`, `typecheck`, `lint`, `npx vitest run --changed HEAD` (77 tests), the four named test files (39 tests), `node scripts/check-docs.mjs` all green. Manually, after `npm run build`, `ui:flow -- mods-install` printed the `building: npm run build:dev (out/ is a production build ...)` line and passed. AC1-AC4 each walked to its named test, all passed. Review 1 (sonnet): PASS; its two minor findings (build-mode.mjs as build input, redundant owner entry) were applied. Untested by design: the "runBuild failed" and "still wrong after rebuild" throws; a real `ui:flows --parallel` run is left to the sprint gate.

tiers: D 4 / hard 1 · review default · cycles 1 · agents 6
