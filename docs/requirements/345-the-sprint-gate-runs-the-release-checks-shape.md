---
id: 345
title: The sprint gate runs the release check's shape
status: ready # draft -> ready -> in-progress -> done
kind: debt # feature | debt — debt counts against the profile's tech-debt-limit
created: 2026-12-02
---

## Requirement

The maintainer needs a green sprint gate to mean a green release check, so no fix commit lands after a sprint's gate. Today the sprint gate and `verify:release` run different steps in different environments.

Today ([solution review 2026-12-02](../architecture/2026-12-02-solution-review.md)):

- Each of S37, S38 and S39 needed a fix commit after a green gate: `b8907371` (TEMP path), `adfecc1a` (format), `9e56e161` (audit).
- The profile's `test` (`.claude/ai-scrum.md`) is `npm test`, with no `format:check` and no `npm audit`.
- The profile's `test` runs without `runnerEnv` (`scripts/verify-release.mjs:115-116,242`: CI=true, TZ=UTC, non-canonical TEMP).

## Acceptance Criteria

- [ ] **AC1** — `npm run check:runner` exists and runs format:check, typecheck, lint, `npm audit --audit-level=high` and `npm test` under the same environment `verify:release` builds (one shared function, no copy).
- [ ] **AC2** — A seeded unformatted file under `docs/requirements/` makes `npm run check:runner` exit non-zero.
- [ ] **AC3** — A seeded probe test (not committed, like AC2's seeded file) that compares a `mkdtemp` path with its `realpathSync.native` form fails under `npm run check:runner` and passes under plain `npm test` on a canonical TEMP. This proves the environment is applied.
- [ ] **AC4** — A guard test fails when the step list of `check:runner` and the blocking steps of `ci.yml` drift apart.
- [ ] **AC5** — The sprint-gate row of `CLAUDE.md` § Test lanes names `npm run check:runner`; a search for the old row's command list returns nothing.

## Open Questions

- ~~Audit is a live read. Should it also run with a short cache, or stay live? Story 271 made it blocking on purpose.~~ answered -> Decisions (Sprint)
- ~~Should the profile's `test` key itself become `npm run check:runner`, or does only the sprint gate run it, so that `/build` keeps fast per-story runs?~~ answered -> Decisions (Sprint)
- ~~From a working directory whose drive letter is lowercase (`c:\…`, what VS Code hands its agent shells) every test file fails at collection with "Vitest failed to find the runner" (measured 2026-12-02, vitest 4.1.12; `--root C:/…` does not help). Should `check:runner` start its steps from `realpathSync.native(process.cwd())`, so the gate cannot go red for the shell it was started from?~~ answered -> Decisions (Sprint)

## Decisions (Sprint)

- Audit stays a live read, no cache: story 271 made it blocking on purpose, and a cache would hide exactly the S39 class (a fresh advisory).
- The profile's `test` key becomes `npm run check:runner`: `/build` runs `test-story` per story, so only the sprint gate and `/build`'s full-run fallback pay for it (the solution review's proposed change).
- `check:runner` runs every step from `realpathSync.native(REPO_ROOT)`: one call removes the lowercase-drive collection failure, so the gate cannot go red for the shell it was started from.
- The steps run in `ci.yml`'s order (audit, format:check, typecheck, lint, test), so the drift guard compares one ordered list; AC1 names the set, not an order.
- No step gates another: every step runs and the summary names every red step, so the sprint gate gets one fix agent per failing step from one run (like `verify:release` after its gates).
- `verify:release`'s own step list stays as it is; only the environment (`runnerEnv`) and the npm spawn helper are shared, because AC1 asks for one environment, not one step list.
- `npm run check` stays unchanged (pinned by `scripts/verify-release.test.mjs` and used inside `verify:release`'s snapshot).
- AC2 and AC3 are proven inside `test` (prettier API on a story path, a child-process TEMP probe, an injected spawn), not by committing a seeded file; running the real seeded probes once by hand is build verification, recorded in `## Done`.
- The TEMP probe is Windows-only (`test.skipIf(process.platform !== 'win32')`): on Linux `runnerEnv` sets no TEMP, as on the runner; the Linux lane is advisory.
- The CLAUDE.md sprint-gate row takes the solution review's proposed cell verbatim; the release-prep row and the profile's sprint-end note stay unchanged.

## Plan

1. **Share the runner environment** — move `runnerEnv()` and `shortPath()` (and the cmd.exe-quoting npm spawn helper) out of `scripts/verify-release.mjs` into `scripts/lib/runner-env.mjs`; `runnerEnv(scratchDir)` takes the folder its TEMP junction/8.3 dir lives in. `verify-release.mjs` imports it with `SNAPSHOT_ROOT` — behaviour unchanged.
2. **`check:runner`** — a pure step list `checkRunnerSteps()` plus a drift check against `ci.yml` in `scripts/lib/check-runner-plan.mjs`; `scripts/check-runner.mjs` builds `runnerEnv(join(tmpdir(), 'q2-launcher-check-runner'))`, runs each step through the shared npm helper with `cwd = realpathSync.native(REPO_ROOT)`, reuses `runPhase` from `verify-release-plan.mjs` (no gates), prints a summary and exits 1 on any red step. `package.json` gets `"check:runner": "node scripts/check-runner.mjs"`.
3. **Gate wiring** — `CLAUDE.md` § Test lanes sprint-gate row and the profile's `test` key name `npm run check:runner`; a docs test pins the row.

Order: D1 → D2 → D3. Interplay with this sprint: story 347 may already have created `scripts/check-runner.mjs` with a Node-major refusal (its AC1) and 346 may have a guard against `mkdtemp`/`os.tmpdir()` in test files — D2 extends rather than replaces, and D1/D2's tests obey 346's guard.

## Deliverables

- [ ] D1 — **`runnerEnv` is one shared function.** Create `scripts/lib/runner-env.mjs` exporting `runnerEnv(scratchDir)` (verbatim logic from `scripts/verify-release.mjs:101-130`: `CI`, `GITHUB_ACTIONS`, `TZ=UTC`; on Windows a TEMP/TMP that is the 8.3 short form of `<scratchDir>/runneradmin-temp`, or a junction `<scratchDir>/runneradmin-link` when the volume has no 8.3 names; throws when the result is canonical), `shortPath(path)`, and `runNpm(args, { cwd, env })` (the `npm` helper of `verify-release.mjs:70-99`: `npm.cmd` through the shell with space-quoting on Windows, returns the exit status). Change `scripts/verify-release.mjs` to import all three (pass `SNAPSHOT_ROOT` to `runnerEnv`) and delete its local copies — no second copy may remain (`run`/`capture` used for git stay local if `runNpm` does not need them). Test in new `scripts/lib/runner-env.test.mjs`, Windows-only (`test.skipIf(process.platform !== 'win32')`, reason: on Linux the runner's TEMP is canonical and `runnerEnv` sets none): "a step under runnerEnv sees a TEMP that is not its own realpath" — spawn `process.execPath` with a probe script that does `mkdtemp` under `os.tmpdir()` and prints whether the path equals its `realpathSync.native` form; under `{ ...process.env, ...runnerEnv(scratch) }` it reports different, with TEMP/TMP set to `realpathSync.native(env.TEMP)` it reports equal. Use the temp helper/rules story 346 established for `scratch`; if 346's guard flags the probe's `mkdtemp`/`tmpdir` text in a test file, put the probe in a non-test file `scripts/lib/temp-probe.mjs` and spawn that. Files: `scripts/lib/runner-env.mjs`, `scripts/verify-release.mjs`, `scripts/lib/runner-env.test.mjs` (+ optional `scripts/lib/temp-probe.mjs`). Acceptance: the new test and all of `scripts/verify-release.test.mjs` pass; `scripts/verify-release.mjs` no longer defines `runnerEnv`/`shortPath`.
- [ ] D2 — **`npm run check:runner` runs ci.yml's checks under the runner environment.** New `scripts/lib/check-runner-plan.mjs` (pure, no I/O): `CHECK_RUNNER_STEPS` — ordered commands `npm audit --audit-level=high`, `npm run format:check`, `npm run typecheck`, `npm run lint`, `npm test`, each `{ label: <command>, gate: false, kind: 'npm', args: <command minus leading "npm"> }` — and `checkRunnerDrift(ciDoc, steps)` returning the ordered run strings of `ci.yml`'s blocking runs (reuse `blockingRuns` from `scripts/lib/verify-release-plan.mjs` on `[{ file: 'ci.yml', doc }]`) vs. the step labels, as `{ ciOnly, localOnly, sameOrder }` or an equivalent shape that is empty/true when in sync. New `scripts/check-runner.mjs`: exports `runChecks({ steps, env, cwd, spawnNpm, log })` returning the `runPhase` results (reuse `runPhase` from `verify-release-plan.mjs`; add an optional `title` option to `runPhase` defaulting to `'verify:release'` so its log line reads `check:runner - …` here — keep the existing default output identical), and when run as the entry point: `env = runnerEnv(join(tmpdir(), 'q2-launcher-check-runner'))`, `cwd = realpathSync.native(REPO_ROOT)` (`REPO_ROOT` from `scripts/lib/paths.mjs`), `spawnNpm = runNpm` from D1, prints a `passed/FAILED` summary per step and sets `process.exitCode = 1` when any step failed. If the file already exists from story 347 (Node-major refusal), keep that refusal as the first act and add the above after it. `package.json`: `"check:runner": "node scripts/check-runner.mjs"`. Tests in new `scripts/check-runner.test.mjs`: (a) "check:runner runs exactly the blocking steps of ci.yml in ci.yml's order" — `loadWorkflow('ci.yml')` (`scripts/lib/workflow-yaml.mjs`) → `checkRunnerDrift` reports no drift; (b) "a step added to ci.yml and missing from check:runner is reported" — a ci doc with an extra `run: npm run brand-new-gate` step → drift names it; a removed step likewise; (c) "every step runs from the canonical repo root with the runner environment" — `runChecks` with a fake `spawnNpm` records each call's `cwd` (`=== realpathSync.native(REPO_ROOT)`) and `env` (contains the given `TEMP`, `CI: 'true'`, `TZ: 'UTC'`); (d) "a red step fails check:runner and the remaining steps still run" — fake `spawnNpm` returns 1 for `run format:check`: results show it `FAILED`, every later step `passed`, and the entry-point exit decision (export a tiny `exitCodeFor(results)`) is 1; (e) "an unformatted story file fails check:runner's format step" — prettier API (`prettier.getFileInfo(join(REPO_ROOT, 'docs/requirements/999-probe.md'), { ignorePath: join(REPO_ROOT, '.prettierignore') })` is not ignored, and `prettier.check('#  Probe\n\n\n* a\n', { filepath: '…/999-probe.md' })` with the repo's resolved config is false) — no file is written. Files: `scripts/lib/check-runner-plan.mjs`, `scripts/check-runner.mjs`, `scripts/lib/verify-release-plan.mjs` (only the `runPhase` title option), `package.json`, `scripts/check-runner.test.mjs`. Acceptance: tests pass; build verification (recorded in `## Done`, not a test): run `npm run check:runner` once green, once with a seeded unformatted `docs/requirements/999-probe.md` (non-zero exit, then deleted), and once with a seeded probe test comparing a `mkdtemp` path with `realpathSync.native` (red under `check:runner`, green under plain `npm test`, then deleted).
- [ ] D3 — **The sprint gate names `check:runner`.** In `CLAUDE.md` § Test lanes replace the sprint-gate row's command cell `` `npm run ui:flows` (full), `npm run ui:flows -- --tier=smoke` `` with `` `npm run check:runner`, `npm run ui:flows` (full), `npm run ui:flows -- --tier=smoke` `` (re-align the table with prettier). In `.claude/ai-scrum.md` § Verify set `test: npm run check:runner` (the profile is hand-editable, not hash-locked). Test in `scripts/project-docs.docs.test.mjs`, inside `describe('lane map in CLAUDE.md')`: "the sprint gate runs check:runner before the flows" — the `sprint gate` row's command cell contains `npm run check:runner`, that occurs before `npm run ui:flows`, and the cell is not the old string `` `npm run ui:flows` (full), `npm run ui:flows -- --tier=smoke` ``. The existing "every workflow and npm script the lane map names exists" test then also proves the script exists. Files: `CLAUDE.md`, `.claude/ai-scrum.md`, `scripts/project-docs.docs.test.mjs`. Acceptance: `npm run check:docs` green.

## Model Hints

All Ds default tier: D1 is a verbatim move under existing tests, D2/D3 are small scripts with injected I/O.

Review: → default

## Acceptance Tests

- AC1 → unit `scripts/check-runner.test.mjs` › "check:runner runs exactly the blocking steps of ci.yml in ci.yml's order" and › "every step runs from the canonical repo root with the runner environment"; the shared function is `runnerEnv` in `scripts/lib/runner-env.mjs`, proven by unit `scripts/lib/runner-env.test.mjs` › "a step under runnerEnv sees a TEMP that is not its own realpath" (D1, D2)
- AC2 → unit `scripts/check-runner.test.mjs` › "an unformatted story file fails check:runner's format step" and › "a red step fails check:runner and the remaining steps still run" (D2)
- AC3 → unit `scripts/lib/runner-env.test.mjs` › "a step under runnerEnv sees a TEMP that is not its own realpath" plus `scripts/check-runner.test.mjs` › "every step runs from the canonical repo root with the runner environment" (D1, D2)
- AC4 → unit `scripts/check-runner.test.mjs` › "a step added to ci.yml and missing from check:runner is reported" (D2)
- AC5 → docs `scripts/project-docs.docs.test.mjs` › "the sprint gate runs check:runner before the flows" (D3)

## Done

<Leave empty. Filled by `/build <id>` after implementation:

- Short summary (2–5 lines): what was done.
- `Change type: feat | fix | perf | refactor | test | docs | build | ci | chore` — decides the release bump.
- Commit message (1–2 lines, keywords are enough).
- Verification: build/test/lint result + review outcome; open points/blockers, if any.>
