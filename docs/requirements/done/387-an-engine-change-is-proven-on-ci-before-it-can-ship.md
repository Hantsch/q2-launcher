---
id: 387
title: An engine change is proven on CI before it can ship
status: done
kind: debt
prototypes: none
created: 2026-12-13
---

## Requirement

Players get the engine that `release.yml` builds; a change to the engine inputs must be proven by the engine lane before a release can publish it, whatever machine the maintainer has.

Today ([solution review 2026-12-13](../../architecture/2026-12-13-solution-review.md)): no workflow runs `test:engine` (only `verify-release-plan.mjs:77`, local, behind the Docker-gated `engine:build` at `:34`); `release.yml:146-200` builds the engine on push to `main` and proves only that it starts (`release.yml:377`). WIP patch `engine/patches/0018-*.patch` (`e2e43faa`) is on `dev` unproven.

## Acceptance Criteria

- [x] **AC1** — `.github/workflows/engine.yml` exists, triggers on `pull_request` into `main` with paths covering `engine/**` and `scripts/engine/**`, builds the engine on ubuntu and runs `npm run test:engine` on windows-latest, every job with `timeout-minutes`.
- [x] **AC2** — `release.yml` has a job running `npm run test:engine` on the built engine, and the `release` job's `needs` includes it.
- [x] **AC3** — `scripts/verify-release.test.mjs`'s workflow-coverage test passes with both new `test:engine` run lines covered.
- [ ] **AC4** — A seeded broken engine patch makes the `engine.yml` run red (one dispatch run, linked in the Done section).

## Open Questions

- ~~Goldens were recorded on a local SwiftShader run; if they do not reproduce on the runner: re-record on the runner, or run a smoke subset in CI (tech lead).~~ decided → Decisions (Sprint)
- ~~Required check for engine PRs only: a rollup job or a ruleset exception.~~ answered → Decisions (Sprint)
- ~~Lane-table change in `CLAUDE.md` needs the maintainer's sign-off.~~ answered → Decisions (Sprint)

## Decisions (Sprint)

- **(User)** Lane-table change in CLAUDE.md: approved by the maintainer (A020).

- **(User)** Required check for engine PRs: a rollup job that always runs and passes when the engine lane is skipped; no GitHub settings change (A019).

- Goldens on the runner (tech lead): CI runs the full default `npm run test:engine` against the committed SwiftShader goldens — no smoke subset, no pre-emptive re-record; a failed run uploads `.engine-test/` so a mismatch can be judged, and a runner-only mismatch becomes a follow-up story (re-record on the runner, local becomes rehearsal). Reason: a subset drops the frame-level proof that catches a broken patch (AC4), and re-recording needs a runner run this sprint cannot make.
- AC1's "paths covering" is realised by a `changes` job, not by `on.pull_request.paths`. Reason: with a trigger-level `paths` filter the workflow does not run at all on other PRs, so A019's always-present rollup check could never report.
- The path list is `engine/`, `scripts/engine/`, `tests/engine/` and `.github/workflows/engine.yml`. Reason: AC1's two globs plus the lane's own goldens/demos and the workflow itself, whose change must prove itself.
- The ubuntu build job is the one exception to the "no push or pull-request workflow runs a Linux job" test, pinned by name (`engine.yml:build`); `changes` and the rollup run on windows-latest. Reason: Ubuntu is only the Docker build host of a platform-neutral WASM artefact (as `release.yml:build-engine`), A020 approved exactly this lane shape, and a narrow exception keeps the Linux-advisory rule intact.
- No third-party path-filter action; a small tested module (`scripts/engine/lane-ci.mjs`) decides "changed" and the rollup verdict. Reason: the verdict is the part a wrong `if:` silently breaks, so it must be unit-testable, and the repo pins no third-party actions beyond `actions/*`.
- The rollup fails when `changes` itself did not succeed. Reason: otherwise a broken `changes` job skips build and test and the rollup would report green.
- Timeouts: `changes` 5, `build` 60, `test` 30, rollup 5 minutes; `release.yml:test-engine` 30. Reason: no duration is measured yet (solution review: "not measured"); 60 covers a cold emscripten image + build, and the first runner runs give the numbers to tighten them.
- Shareware data on the runner: `npm run engine:data` with `actions/cache` on its default Windows cache dir, keyed on `tests/engine/data.lock.json`. Reason: the download was approved (A012), the lock pins the sha256, and the cache keeps the external mirror out of most runs.
- `release.yml:test-engine` tests the release's own `engine` artefact (download, never build), and `release`'s `if:` requires its success, not only its `needs` entry. Reason: under `!cancelled()` a `needs` entry alone does not stop the release on a red test job.
- `verify:release` gets no `engine:data` host step; the run line is covered as `local: false` with a reason. Reason: the local data cache is a host prerequisite that story 388's doctor names, not a step to repeat each run.
- Making the rollup a _required_ status check on `main` is not this story's acceptance: AC2 already makes the release refuse an unproven engine; listing the check `engine` as required is on-GitHub residue named in Done. Reason: A019 rules out a settings change inside the story, and "before it can ship" is guaranteed by the release gate alone.
- AC4 is proven locally as a rehearsal of engine.yml's build step with a seeded non-applying patch; the dispatch run itself is manual residue. Reason: a dispatch run needs the workflow pushed to GitHub, and the sprint never pushes.

## Plan

Two gates for the same lane: a PR workflow (`engine.yml`) that proves an engine-input change before
merge, and a `test-engine` job in `release.yml` that the release cannot skip.

1. **D1 — lane logic as a tested module.** `scripts/engine/lane-ci.mjs`: the path list, "did this
   diff touch engine inputs", and the rollup verdict; a CLI for the two workflow calls.
2. **D2 — `engine.yml`.** Jobs `changes` (windows) → `build` (ubuntu, Docker, cached
   `.engine-build`, uploads `engine-pr` artefact) → `test` (windows, downloads it, cached shareware
   data, `npm run test:engine`, uploads `.engine-test/` on failure) → rollup `engine` (windows,
   `if: always()`, runs the D1 verdict). Triggers: `pull_request` into `main` + `workflow_dispatch`.
   Structural tests in `scripts/workflows.test.mjs` (hoist `runsWhen`, teach it `always()`),
   the Linux-job exception narrowed to `engine.yml:build`, and the `COVERAGE` entries in
   `scripts/lib/verify-release-plan.mjs` for every new run line (`test:engine` maps to the existing
   host step). Local rehearsal for AC4.
3. **D3 — `release.yml:test-engine`.** Windows job after `build-engine`, guard step, downloads the
   `engine` artefact, data cache, `npm run engine:data`, `npm run test:engine`; `release` needs it
   and its `if:` requires success. Tests in `scripts/workflows.test.mjs`.
4. **D4 — lane map.** `CLAUDE.md` `## Test lanes`: new `pr-engine` row, `release` row names
   `test-engine`, `engine` row becomes the local rehearsal (A020).

Order D1 → D2 → D3 → D4. No product code, no IPC, no UI, no changelog entry (`ci`).
On-GitHub residue (sprint review): the first `engine.yml` dispatch run (AC4), the runner's golden
reproduction and durations, listing `engine` as a required check.

## Deliverables

- [x] D1 — **Engine-lane CI logic.** New `scripts/engine/lane-ci.mjs` exporting
      `ENGINE_LANE_PATHS = ['engine/', 'scripts/engine/', 'tests/engine/', '.github/workflows/engine.yml']`,
      `touchesEngine(files)` (true when any repo-relative, `/`-separated path starts with one of them —
      the workflow file by equality), and `laneVerdict({ changes, changed, build, test })` →
      `{ ok, reason }`: ok only when `changes === 'success'` and either `changed === 'false'` (lane
      skipped, reason names it) or `build` and `test` are both `'success'`; any `failure`, `cancelled`
      or `skipped` of a job that should have run is not ok, reason names the job. CLI:
      `node scripts/engine/lane-ci.mjs changed <base> <head>` runs `git diff --name-only <base>...<head>`
      and prints `engine=true|false` (append to `$GITHUB_OUTPUT` in the workflow); `node
scripts/engine/lane-ci.mjs verdict` reads `CHANGES_RESULT`, `ENGINE_CHANGED`, `BUILD_RESULT`,
      `TEST_RESULT` from env, prints the reason and exits 0/1. Keep the git call out of the pure
      functions. Tests in new `scripts/engine/lane-ci.test.mjs`: "a PR touching engine or
      scripts/engine runs the lane, one touching only src does not", "the rollup passes a skipped lane
      and a green lane only", "a failed changes job fails the rollup". Mirror the module/test style of
      `scripts/engine/engine-cache.mjs` + `engine-cache.test.mjs`.
- [x] D2 — **`.github/workflows/engine.yml` + its tests + coverage.**
      `Reference: .github/workflows/release.yml` (job `build-engine`: ubuntu, `setup-node-electron`
      with `electron: 'false'`, `actions/cache` of `.engine-build` keyed on the engine inputs,
      `npm run engine:build`, `upload-artifact`; job `release`: `download-artifact` of the engine into
      `${{ github.workspace }}`) and `.github/workflows/ui-flows.yml` (PR trigger, concurrency, windows
      job with `setup-node-electron`). Differences from the reference, each with its reason:
  - `on: pull_request: branches: [main]` + `workflow_dispatch`, no `paths` — the rollup must always report (A019).
  - Job `changes` (windows-latest, `timeout-minutes: 5`, checkout `fetch-depth: 0`): one step `id: diff` that on `pull_request` runs `node scripts/engine/lane-ci.mjs changed "$BASE_SHA" "$HEAD_SHA" >> "$GITHUB_OUTPUT"` (env from `github.event.pull_request.base.sha` / `github.sha`) and on dispatch writes `engine=true`; output `engine`. Simplest form: one bash `run` with an `if [ "$EVENT" = workflow_dispatch ]` branch.
  - Job `build` (ubuntu-latest, `timeout-minutes: 60`, `needs: changes`, `if: needs.changes.outputs.engine == 'true'`): no plan/guard steps, no `engine:source` (nothing is released); uploads artefact `engine-pr` with only `resources/engine/q2pro.js`, `q2pro.wasm`, `SOURCE.txt`, `retention-days: 1`, `if-no-files-found: error`.
  - Job `test` (windows-latest, `timeout-minutes: 30`, `needs: build`): `setup-node-electron` with the Electron binary (default), download `engine-pr` into `${{ github.workspace }}`, `actions/cache` path `~\AppData\Local\q2l-engine-test` key `engine-data-${{ hashFiles('tests/engine/data.lock.json') }}`, `npm run engine:data`, `npm run test:engine`, then `upload-artifact` of `.engine-test/` with `if: failure()`, `retention-days: 7`.
  - Job `engine` (rollup, windows-latest, `timeout-minutes: 5`, `needs: [changes, build, test]`, `if: always()`): env `CHANGES_RESULT`, `ENGINE_CHANGED`, `BUILD_RESULT`, `TEST_RESULT` from `needs.*`, run `node scripts/engine/lane-ci.mjs verdict`. It needs checkout + `actions/setup-node` only via `setup-node-electron` with `electron: 'false'` (the "no job runs setup-node itself" test forbids a bare `setup-node`).
  - `concurrency: group: engine-${{ github.ref }}`, `cancel-in-progress: true` (as ui-flows).
    No step carries `continue-on-error`. Tests in `scripts/workflows.test.mjs`, new `describe('engine workflow')`:
    "engine.yml runs the engine lane on pull requests into main" (triggers, no `paths`, ubuntu build →
    windows `npm run test:engine`, every job has `timeout-minutes`, the D1 path list contains
    `engine/` and `scripts/engine/`), "the engine rollup always runs and only build and test are
    skipped for a PR without engine changes" (via `runsWhen`). Hoist `runsWhen` from the release
    `describe` to module scope and map `always()` to `true` and `needs.<job>.outputs.<x>` to a given
    value. Change the Linux-job rule: `PUSH_PR_EXCEPTED` stays file-level for release.yml; add a
    job-level exception `engine.yml:build` and assert it is the only ubuntu job of engine.yml.
    In `scripts/lib/verify-release-plan.mjs` `COVERAGE`: `{ match: /^npm run test:engine$/, step:
'npm run test:engine' }`, and `local: false` entries with a reason for the `changes` script
    ("decides whether a PR touches engine inputs; verify:release always runs the engine steps"), for
    `npm run engine:data` ("the shareware data cache is a host prerequisite, named by `npm run
doctor`, never re-fetched per run") and for the rollup verdict ("aggregates the CI engine jobs
    into one check; verify:release runs those steps itself"). Each regex anchored to one command
    shape. AC3's existing test must pass unchanged.
    **Local rehearsal (AC4):** add an uncommitted `engine/patches/0099-broken.patch` that does not apply, run `npm run engine:build` and record in
    Done that it exits non-zero naming the patch; delete the file afterwards (never commit it).
- [x] D3 — **`release.yml` job `test-engine`.** `Reference: .github/workflows/release.yml` job
      `release` (guard step "Refuse a commit the ci checks did not see", `setup-node-electron`,
      download of the `engine` artefact into `${{ github.workspace }}`). Differences: `runs-on:
windows-latest`, `timeout-minutes: 30`, `needs: [plan, build-engine]`, `if: ${{ !cancelled() &&
needs.plan.result == 'success' && needs.build-engine.result == 'success' }}`; with the Electron
      binary (default input); then the same data cache, `npm run engine:data` and `npm run
test:engine` steps as engine.yml's `test` job, and the `.engine-test/` upload on failure; no
      packaging, no publish. `release`: `needs: [plan, build-engine, build-linux, test-engine]` and its
      `if:` adds `&& needs.test-engine.result == 'success'`; update the header comment's job list with
      one line for `test-engine`. Tests in `scripts/workflows.test.mjs`: extend "release waits for
      build-engine but not for build-linux" into "the release waits for test:engine on the built
      engine" (release does not run for `test-engine` failure/skipped; test-engine does not run after
      plan or build-engine failure), add `test-engine` to the job lists of "later release jobs refuse a
      commit plan did not see" and "Windows jobs and the release pipeline stay blocking", and assert
      test-engine downloads the `engine` artefact and never runs `engine:build`/`engine:source`. The
      `test:engine` and `engine:data` coverage entries come from D2.
- [x] D4 — **Lane map in `CLAUDE.md` `## Test lanes`** (approved, A020). Add row `pr-engine` —
      Trigger: PR into main, manual (`engine.yml`); Command: `changes` → `engine:build` (ubuntu) →
      `test:engine` (windows) → rollup `engine`; OS: Ubuntu build host + Windows; Blocks: yes, the
      rollup `engine` passes when no engine input changed. `release` row: Command gains
      `test-engine` (`test:engine` on the built engine; `release` needs it). `engine` row: Blocks
      becomes "Yes — runs in `verify:release` (release-prep); a local rehearsal, CI is the proof".
      Keep the table aligned (`npm run format:check`); no other CLAUDE.md change.

## Model Hints

- All Ds on the default tier: D1 is pure logic with unit tests, D2/D3 copy a green reference with a
  listed set of differences and structural tests that evaluate the `if:` expressions.
- Review: → default — the wrong implementations that would pass a naive test (a `needs` entry
  without the `if:` condition, a rollup that passes a failed `changes` job) are each pinned by a
  named test above.

## Acceptance Tests

- AC1 → unit `scripts/workflows.test.mjs` › "engine.yml runs the engine lane on pull requests into
  main", and "the engine rollup always runs and only build and test are skipped for a PR without
  engine changes"; unit `scripts/engine/lane-ci.test.mjs` › "a PR touching engine or
  scripts/engine runs the lane, one touching only src does not", "the rollup passes a skipped lane
  and a green lane only", "a failed changes job fails the rollup".
- AC2 → unit `scripts/workflows.test.mjs` › "the release waits for test:engine on the built engine".
- AC3 → unit `scripts/verify-release.test.mjs` › "every blocking step of the PR workflows and the
  release job has a local step or a stated reason" (existing test, both `npm run test:engine` run
  lines in `blockingRuns`).
- AC4 → **manual residue:** the `engine.yml` dispatch run with a seeded broken patch needs the
  workflow on GitHub, and a sprint never pushes; locally D2's rehearsal records `npm run
engine:build` red on a non-applying patch, the first command of that run. The link goes into
  Done after the maintainer's push.

## Done

Added the engine lane to CI: `engine.yml` (changes -> ubuntu build -> windows `test:engine` -> always-running rollup `engine`), a tested `scripts/engine/lane-ci.mjs` deciding "engine inputs touched" and the rollup verdict, and a `test-engine` job in `release.yml` that `release` needs and requires green. The `CLAUDE.md` lane table has the `pr-engine` row (A020).

Change type: ci

Commit message: `387: engine lane on CI (engine.yml + release test-engine), rollup check, lane map`

Verification: narrow gate (story touches no UI, so no e2e flows). `npm run build`, `typecheck`, `lint`, `format:check` green; `npx vitest run --changed HEAD` green (56 tests); all seven named tests ran and passed (workflows.test.mjs x3, lane-ci.test.mjs x3, verify-release.test.mjs coverage test). Review 1 (default tier): one real finding fixed, the `engine-pr` artefact stores its three files flat, so `test` now downloads into `resources/engine` (pinned in the engine.yml test); re-verified green. Format fix of story 386's done file (prettier) was out of this story's files but red in the gate.

- AC1-AC3 PASS by the tests above. AC4 manual residue (A024): dispatch run needs a push. Local rehearsal: `npm run engine:build` with an uncommitted non-applying `0099-broken.patch` exited 1 (`applying 0099-broken.patch`, `engine:build failed (exit 128)`); patch deleted. The dispatch-run link goes here after the maintainer's push. On-GitHub residue: that run, golden reproduction and durations on the runner, listing `engine` as required check.
- Unfixed review notes: the rollup test only proves `always()` and the needs list, not the env wiring; the lane-ci CLI paths have no test.

tiers: D 4 / hard 0 · review default · cycles 1 · agents 6

- Sprint gate regression fixed in 0654179d (see the S51 regression gate record).
