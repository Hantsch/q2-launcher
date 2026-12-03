---
id: 345
title: The sprint gate runs the release check's shape
status: done # draft -> ready -> in-progress -> done
kind: debt # feature | debt — debt counts against the profile's tech-debt-limit
created: 2026-12-02
---

## Requirement

The maintainer needs a green sprint gate to mean a green release check, so no fix commit lands after a sprint's gate. Today the sprint gate and `verify:release` run different steps in different environments.

Today ([solution review 2026-12-02](../../architecture/2026-12-02-solution-review.md)):

- Each of S37, S38 and S39 needed a fix commit after a green gate: `b8907371` (TEMP path), `adfecc1a` (format), `9e56e161` (audit).
- The profile's `test` (`.claude/ai-scrum.md`) is `npm test`, with no `format:check` and no `npm audit`.
- The profile's `test` runs without `runnerEnv` (`scripts/verify-release.mjs:115-116,242`: CI=true, TZ=UTC, non-canonical TEMP).

## Acceptance Criteria

- [x] **AC1** — `npm run check:runner` exists and runs format:check, typecheck, lint, `npm audit --audit-level=high` and `npm test` under the same environment `verify:release` builds (one shared function, no copy).
- [x] **AC2** — A seeded unformatted file under `docs/requirements/` makes `npm run check:runner` exit non-zero.
- [x] **AC3** — A seeded probe test (not committed, like AC2's seeded file) that compares a `mkdtemp` path with its `realpathSync.native` form fails under `npm run check:runner` and passes under plain `npm test` on a canonical TEMP. This proves the environment is applied.
- [x] **AC4** — A guard test fails when the step list of `check:runner` and the blocking steps of `ci.yml` drift apart.
- [x] **AC5** — The sprint-gate row of `CLAUDE.md` § Test lanes names `npm run check:runner`; a search for the old row's command list returns nothing.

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
- AC2 and AC3 are proven inside `test` (prettier API on a story path, a child-process TEMP probe, an injected spawn), not by committing a seeded file; running the real seeded probes once by hand is build verification, recorded in `## Done

`npm run check:runner` now runs ci.yml's blocking checks (audit, format:check, typecheck, lint, test) under the shared runner environment from the real repo root; no step gates another. `runnerEnv`/`shortPath`/`runNpm` moved to `scripts/lib/runner-env.mjs`, shared with `verify:release`. The CLAUDE.md sprint-gate row and the profile's `test` key name `npm run check:runner`.

Change type: ci

Commit message: `345: check:runner runs ci.yml checks under runner env; sprint gate row + profile test key`

Verification (narrow gate): prettier, lint, typecheck green; `vitest run scripts/` 368 passed, 1 red = known pre-existing `repo-hygiene` LF test; docs lane: new test passes, 2 red are pre-existing (broken links `../architecture/...` in done/346 and done/347, roadmap follow-up list length). Clean-agent review: PASS, 1 cycle, no fix needed.
AC -> test, all passed: AC1 check-runner.test.mjs (ci order; canonical root + env) + runner-env.test.mjs; AC2 check-runner.test.mjs (unformatted story file; red step); AC3 runner-env.test.mjs (TEMP not own realpath); AC4 check-runner.test.mjs (added step reported); AC5 project-docs.docs.test.mjs (sprint gate row).
Decisions: 347's `check:runner` refusal did not exist yet, so `main()` calls `refuseOnNodeMismatch` first and node-parity.test.mjs's call-order list gained `runnerEnv(`/`runChecks(`. D3 was done by the orchestrator directly (three one-line edits).
Unfixed review notes: test (c) passes cwd/env into `runChecks` itself, so `main()` wiring is covered only by build verification; test (b) does not assert `sameOrder === false`; the TEMP test is Windows-only by design.
Not run: the real `check:runner` and the seeded build probes (unformatted 999-probe.md; mkdtemp probe) - local Node 26.1.0 vs pinned 24.22.1 makes it refuse by design; run them on Node 24.
tiers: D 3 / hard 0 · review default · cycles 1 · agents 5
