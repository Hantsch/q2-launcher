# Sprint S46 review — Dialogs, controls and rows are calm and safe; the flow lane stops flaking

Goal: destructive confirms focus Cancel, choice dialogs use the choice card, segmented controls stop competing with the primary action, cvar and bind rows are calm; the flow lane gets one wait budget, a machine lock and no quarantined flows.

## Overview

| Story | Status  | Commit     | What                                                                |
| ----- | ------- | ---------- | ------------------------------------------------------------------- |
| 338   | done    | `3ef815a1` | Destructive confirms open with Cancel focused                       |
| 348   | blocked | `491c349b` | Flow wait budget + scan guard built; AC4 not observed (WIP commit)  |
| 349   | skipped | —          | Depends on 348; flaky flows not fixed                               |
| 350   | done    | `bbee61e3` | Machine-wide run lock for ui:flows, verify:release, verify:linux    |
| 342   | done    | `a602c6dc` | Choice dialogs use the kit ChoiceCard                               |
| 339   | done    | `863a0e45` | Segmented control uses tint + check, not the flame fill             |
| 340   | done    | `b52d49df` | Calm cvar rows, one action menu per controls row, quieter bound key |

## Findings & decisions

- User decisions: a flow that passes only on the confirmation pass must exit non-zero (349); `verify:linux` takes the run lock (350).
- 348 is blocked on AC4 only: build agents' flow-slice calls are moved to the background at 180 s in this environment, so no narrow flow gate could be observed. The sprint's full `ui:flows` run was green apart from `custom-action-row` (below), which is the evidence AC4 asked for, but 348 was not re-opened and has no clean-agent review. Next sprint: re-run 348's review and Done, then build 349.
- Gate fix `fadffcf5`: story 340's row menu broke the `custom-action-row` flow; the flow was updated to assert the menu trigger and its items.
- Prettier failures on story docs 340/342 fixed in `8a58cbb1`.
- 348 left `lib/servers-flow` and seven flows with 8 s waits in `scripts/flow-wait-allowlist.json` (shrink-only).
- 350 accepted: a probabilistic stale-takeover test, a tiny rename-aside window, Ctrl-C leaves the lock ~60 s.
- 340 accepted: the Settings legend's "unsaved change" swatch text is gone; raw `<button>` DS-C1 hits remain on untouched lines.
- `npm run check:docs` is red on broken links in `docs/requirements/done/{338,339,342,350}` (found by the 340 build); see the tech-debt line in the roadmap.
- `news-feed` and `replays-demo-file-actions` passed twice and are still in `quarantine.json` (349 removes them).

## Blocked / open

- 348: AC4 unobserved, review not run, status `in-progress`. 349 is waiting on it. Both remain in the sprint list for the next sprint.

## Regression gate

Green after one fix. `check:runner` format fix `8a58cbb1`; `ui:flows` 203/206 in 27 min; `custom-action-row` bisected to story 340, fixed in `fadffcf5`. Nothing quarantined. Details in [sprint.md](sprint.md).

## Acceptance

- 338, 350, 342, 339, 340: every criterion was proven by the tests named in each story's Acceptance Tests (unit tests plus flows `destructive-confirm-focus`, `servers-lan-mode`, `replays-playback-mode`, `config-rows-calm`, `installation-remove-from-disk` and others; `run-lock` unit tests for 350). See the stories under `docs/requirements/done/`.
- 348: AC1–AC3 proven (harness test, 7 scan tests, AC3 grep); AC4 unobserved narrowly, covered by the full gate. 349: not started.
- Manual residue: none. Criteria covered a level below the real surface: none.

## Tier record

| Story | Ds  | Hard Ds | Review         | Cycles | Agents | Build min |
| ----- | --- | ------- | -------------- | ------ | ------ | --------- |
| 338   | 2   | 0       | default        | 1      | 5      | 6         |
| 348   | 3   | 1       | default (none) | 0      | 6      | 22        |
| 350   | 3   | 1       | default        | 1      | 5      | 16        |
| 342   | 3   | 0       | default        | 1      | 8      | 22        |
| 339   | 2   | 0       | default        | 1      | 3      | 7         |
| 340   | 5   | 0       | default        | 1      | 7      | 35        |
| Total | 18  | 2       | —              | 5      | 34     | 108       |

No second-stage review ran, so there is nothing to compare.
