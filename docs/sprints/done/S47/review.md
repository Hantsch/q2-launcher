# Sprint S47 review — The flow lane has one wait budget and no flaky flows

## Overview

Goal: the flow lane gets one wait budget with a guard that keeps flow-local waits out, and the quarantined and flaky flows are fixed at their cause.

| Story                                                       | Status | Commit                          |
| ----------------------------------------------------------- | ------ | ------------------------------- |
| 348 — One wait budget and a guard that keeps local ones out | done   | `45b8761a`                      |
| 349 — Quarantined and flaky flows fixed at their cause      | done   | `6f1513c8`, gate fix `2edd04a1` |

## Implemented stories

- **348:** `FLOW_WAIT_BUDGET_MS`, a `withApp` default timeout and a wait scan with a shrink-only allowlist; AC4 is proven by the gate below.
- **349:** `news-feed` judges only its own instance's requests, `replays-demo-file-actions` waits on the reveal signal, `replays-timeline-burst` counts queued seqs instead of timing clicks; a flow that passes only on the confirmation pass now fails the run as flaky. `quarantine.json` is `[]`; TD-097, 113, 118 are closed.

## Findings & decisions

- The gate's `npm run build` replaces `out/` with a release build without the dev-only modules (Mods, Assets); `ui:flows` then reuses it and every Mods flow fails at `nav-mods`. Debt: [TD-119 in TECH-DEBT.md](../../../TECH-DEBT.md) — the flow runner should rebuild with `build:dev` when `out/` is not a dev build.
- `watchlist-regex-host.test.ts` "too-slow within the budget plus slack" is timing-sensitive (572 ms vs 500 ms once); passed on rerun. Not quarantined (unit lane): [TD-120](../../../TECH-DEBT.md).
- Build agents cannot run a command over ~180 s (Bash auto-backgrounds): 348's AC4 and 349's `--repeat=10` runs had to be run from the orchestrator. Not a debt row: a limit of the harness.
- Left unfixed from 349's review: the stub's seq-count stamping has no unit test of its own beyond `stub-control-seqs.test.mjs`; the settle sleep before the hold is gone, so a late-acknowledged seq could in theory raise the count. 348: `timeout: 0` over-reports in the scan.

## Blocked / open

Nothing blocked.

## Regression gate

Green after one fix (`2edd04a1`) and one environment rerun; details in [sprint.md](sprint.md#regression-gate).

## Acceptance

- 348: AC1–AC3 by unit tests (`flow-wait-scan.test.mjs`, harness tests, repo-hygiene); AC4 by the gate's full flow run (no new quarantine entry).
- 349: AC1 by the gate's full run with empty quarantine; AC2/AC3 by the flows themselves; AC4 by `--repeat=10` for the three flows (10/10 each); AC5 by `flow-gate.test.mjs`.
- Manual residue: none. Nothing needs walking by hand.

## Tier record

| Story | Ds  | hard Ds | Review  | Cycles | Agents |
| ----- | --- | ------- | ------- | ------ | ------ |
| 348   | 4   | 1       | default | 0      | 8      |
| 349   | 4   | 1       | default | 1      | 11     |
| Total | 8   | 2       |         | 1      | 19     |

The default review found nothing the hard tier would have added; no second-stage review ran.
