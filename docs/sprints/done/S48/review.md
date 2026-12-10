# Sprint S48 — Review

## Overview

Goal: the gate and the release check stop failing for host reasons ([solution review 2026-12-09](../../../architecture/2026-12-09-solution-review.md)). All five stories are done; the regression gate is green.

| Story                                                    | Status | Commit     |
| -------------------------------------------------------- | ------ | ---------- |
| 352 — Sprint docs are formatted before the release check | done   | `3424de25` |
| 354 — No gate test asserts elapsed time                  | done   | `e4f8a39f` |
| 353 — Flows never run against a release build            | done   | `59595b24` |
| 355 — Flows poll through one shared helper               | done   | `c4a37e6e` |
| 351 — The release check reuses an unchanged engine       | done   | `5d36de92` |

## Implemented stories

- **352:** `check:docs` fails on unformatted docs and `--fix` formats them.
- **354:** a scan in `npm run lint` rejects elapsed-time assertions; five speed budgets moved to `*.perf.test.ts`.
- **353:** `ensureBuild` reads a build-mode marker and rebuilds a release `out/` before any flow command runs.
- **355:** `pollUntil` replaces four local poll copies; the duplication guard flags any hand-rolled deadline loop and pins 77 existing ones in a shrink-only baseline.
- **351:** `engine:build` restores an unchanged engine from a per-machine cache; a miss without Docker stays red.

## Findings & decisions

- **The first release check after this sprint needs Docker once:** 351's cache key includes `build.mjs` and `engine-cache.mjs`, which this sprint changed, so the first run is a miss.
- **WSL cannot run vitest, lint, typecheck or build** (Linux native binaries missing). Every verify command ran through `powershell.exe` on Windows; the first build agent could not and ran its scenarios by hand, which the orchestrator re-ran on Windows (7/7).
- **Build agents left completed work unmoved or links wrong twice** (352's link after its move into `done/`, 354's move to `done/` and INDEX line); the orchestrator fixed both before committing.
- Minor review notes of 351 (weak half-written-tmp test, untested mtime touch on a hit, `mkdtempSync` without cleanup, tmp dir left after a failed store, the dated review still naming TD-115) are one tech-debt line in the [roadmap](../../../ROADMAP.md).
- 355's guard does not see attempt-counting loops, clock checks inside helpers or recursive `setTimeout` polling; 354's scan misses multi-line subtractions. Both limits are by design and noted in the stories.

## Blocked / open

Nothing blocked. 307 and 330 stay blocked as before.

## Regression gate

See `sprint.md`: `build`, `ui:verify` (62/62, 0 axe) and `ui:flows` (206/206, 25 min) green; `check:runner` red on two test-file problems from 351/353, fixed in `a71c8e45`. No quarantine entries.

## Acceptance

Every criterion of 351, 353, 354 and 355 is proven by the tests named in its story's Done section. 352: AC1 and AC2 by one test in `scripts/check-docs.test.mjs`; **AC3 is manual residue** (see [testplan](testplan.md)). 353's real `npm run build` → `ui:flow` path was observed by the build agent and again by the gate (the gate's `ui:verify` rebuilt the dev `out/` before the flows ran).

## Tier record

| Story     | Ds     | hard Ds | review  | cycles | agents | build min |
| --------- | ------ | ------- | ------- | ------ | ------ | --------- |
| 352       | 1      | 0       | default | 1      | 3      | 6         |
| 354       | 3      | 0       | default | 0      | 4      | 10        |
| 353       | 4      | 1       | default | 1      | 6      | 9         |
| 355       | 3      | 1       | default | 1      | 7      | 17        |
| 351       | 3      | 0       | default | 1      | 5      | 7         |
| **Total** | **14** | **2**   |         |        | **25** | **49**    |

No second-stage review ran, so there is nothing to compare.
