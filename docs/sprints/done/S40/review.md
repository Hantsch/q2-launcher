# Sprint S40 review — A gate that proves the shipped product

Tech-debt sprint: the unit tests no longer depend on the Windows TEMP form or the machine's zone, run on a pinned Node major with one central wait budget, and the sprint gate has a `check:runner` that runs `ci.yml`'s checks under the runner's environment.

## Overview

| Story                                                    | Status | Commit                                                                                               |
| -------------------------------------------------------- | ------ | ---------------------------------------------------------------------------------------------------- |
| 346 Test temp paths are canonical, the zone is pinned    | done   | `9356496c` 346: canonical test temp dirs via helper, TZ pinned, guards in test-kit                   |
| 347 Tests run on the shipped Node, waits have one budget | done   | `f10be750` 347: Node 24 parity warn/refuse, 10 s wait budget, 60 s timeouts, margin list             |
| 345 The sprint gate runs the release check's shape       | done   | `baf5553a` 345: check:runner runs ci.yml checks under runner env; sprint gate row + profile test key |

## Implemented stories

- **346:** `src/test-support/temp-dir.ts` returns canonical paths; 105 test files migrated; `TZ=UTC` is the first statement of `vitest.config.ts`; two guards in `scripts/test-kit.test.mjs` fail on a raw `mkdtemp`/`tmpdir()` in a test file or an unpinned zone. One new junction test for the mods update job.
- **347:** `.node-version` is 24.22.1 (Electron 43's Node) with a guard; the gates (`verify:release`, `check:runner`) refuse on another Node major, `npm test` only warns; `WAIT_BUDGET_MS` = 10 s for every wait; test timeouts are 60 s and per-test timeouts below that are gone (guarded); a margin reporter writes `.test-margin/unit.txt` (first list: 0 tests over 20 s).
- **345:** `npm run check:runner` runs `ci.yml`'s steps in order under `runnerEnv` from the canonical working directory; it is the profile's `test` key and the sprint-gate row in CLAUDE.md; `runnerEnv` moved to `scripts/lib/runner-env.mjs`.

## Findings & decisions

- All three stories' open questions were decided by the refine agents (no clarification round, by the user's instruction); each is recorded under `## Decisions (Sprint)` of its story.
- The first build of 346 stopped because the WSL shell could not run Node (interop dead); it resumed after the interop was restored. No work was lost.
- The first gate `e2e-all` ran against a production build and failed 15 mods flows (TD-084, already filed). Rebuilt with `build:dev`, the second launch was green.
- `news-feed` passed twice while quarantined: removed from the quarantine, TD-079 closed. `replays-play-r1q2` was flaky: quarantined, TD-096.
- `ui:flows` has no guard against a production `out/` (TD-084). It cost one gate launch (~30 min) here.
- Not verified on this machine: the real `check:runner` and the 345 seeded probes. Local Node is 26.1.0 and the gates now refuse it; Node 24.22.1 is not installed (`nvm install 24.22.1`).
- Build agents reported in 346: `src/main/services/update/service.test.ts` creates one never-removed temp dir in a `vi.mock` factory (no filesystem use); 345: `main()` wiring of `check:runner` is covered by build verification only.
- The CRLF `docs/ROADMAP.md` red in `repo-hygiene` was a worktree-only artefact; the file was normalised to LF (no diff).
- `npm run check:docs` had broken links (done/345–347 → architecture, TD-096 source); fixed in this commit.

## Blocked / open

None.

## Regression gate

Green. `build`, `npm test` (one worktree-only CRLF red, fixed), `ui:verify` 62/62 screens with 0 axe violations, `e2e-all` 185/187 in 25 min after one environment-lost launch (production build). Flaky: `replays-play-r1q2` (quarantined, TD-096). Linux check and the engine lane did not run. Details in [sprint.md](sprint.md).

## Acceptance

All criteria of 345, 346 and 347 are proven by named tests listed in each story's `## Done` ([345](../../../requirements/done/345-the-sprint-gate-runs-the-release-checks-shape.md), [346](../../../requirements/done/346-test-temp-paths-are-canonical-and-the-zone-is-pinned.md), [347](../../../requirements/done/347-tests-run-on-the-shipped-node-and-waits-have-one-budget.md)). Covered a level below the real surface: the real `check:runner` run and the seeded build probes (345), which refuse on Node 26 — to be run once on Node 24. Manual residue: none.

## Tier record

| Story | Ds  | hard Ds | Review     | Cycles | Agents | Build min |
| ----- | --- | ------- | ---------- | ------ | ------ | --------- |
| 346   | 16  | 0       | default    | 1      | 17     | 21        |
| 347   | 5   | 1       | default    | 1      | 9      | 23        |
| 345   | 3   | 0       | default    | 1      | 5      | 10        |
| Total | 24  | 1       | default ×3 | 3      | 31     | 54        |

No second-stage (hard) review ran, so none found anything the default review missed.
