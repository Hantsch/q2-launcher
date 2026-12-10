---
date: 2026-12-09
stage: live
stories-done: 341
---

# Solution review 2026-12-09 — tests and release prep

Commit `91b8788a` (`dev`), stage `live` → **`live`, unchanged**. Focus: tests and release prep. Test engineer consulted (`test-review` short form + `test-gates`); no tech lead.

## Where the project stands

- No release since v0.9.0 (2026-10-29, `git tag`): 164 commits on `dev` since; `dev` is pushed (`origin/dev` = `91b8788a`), `origin/main` is `a31dbd9f`.
- **The sprint-end release verification has not been green since S41** (2026-12-03). S45, S46 and S47 ended `releasable: NO — engine:build: Docker Desktop not running` (`.git/ai-scrum/trail.md`, last 12 lines); S44 left no verdict. The sprints closed anyway; neither `docs/TECH-DEBT.md` nor `docs/ROADMAP.md` records it.
- `.verify-release/last-run.json` for HEAD: red, 21 of 23 steps. `engine:build` is a `gate: true` step (`scripts/lib/verify-release-plan.mjs:34`), so the audit, release plan, `ui:verify`, the eight `windows-verify` flows, the packaged smoke and the release dry run **did not run** on the merge for three sprints.
- Every sprint since S45 ends with 1–2 `fix from release check` commits made after the regression gate: docs formatting (`3bdff629`, `08a4426b`, `486d8d52`) and flow edits (`ea16aa28`, `91b8788a`).
- Stories 348–350 of the 2026-12-05 review are done: one flow wait budget with a shrink-only scan, the flaky flows fixed, quarantine empty (`scripts/flows/quarantine.json` = `[]`), a machine-wide run lock.
- S47's gate: 19 of 206 flows red because `npm run build` left a release `out/` that `ui:flows` reused (TD-119); one unit test red once on a 500 ms wall-clock bound (TD-120).
- PR lanes unchanged: `ci.yml` (no `timeout-minutes`) and `ui-flows.yml` `windows-verify` (30 min); `release.yml` dispatch-only with `ci`, `plan`, `build-engine`, packaged smoke, its jobs without `timeout-minutes`.
- Tech debt 74/10 (67 rows in `TECH-DEBT.md`, 59 overdue, plus 7 roadmap lines). Last test review 2026-10-27; the `/test-review all` commissioned on 2026-12-02 and 2026-12-05 has not run.

## Recommended stage

**live.** Users get releases through the update channel; both PR lanes block and the release blocks on a packaged smoke. Nothing moves the stage. What does not match it is the practice: a `live` project whose release check has said NO three sprints running and nobody stopped. Signal to watch: a fourth sprint closing with `releasable: NO` — then the release-check step is no longer a gate and should be treated as removed.

## Core journeys

Unchanged since 2026-12-02, all in `windows-verify` (`ui-flows.yml:40-68`):

1. First start sets up a playable Quake II: `bootstrap-wizard.mjs`.
2. Add an installation, change a setting, launch: `linux-user-journey.mjs`.
3. Find a server and join it: `servers-join.mjs`.
4. Play a demo from the library: `replays-play-q2pro.mjs`.
5. Install a mod from the catalog: `mods-install.mjs`.
6. See what changed after an update: `about-release-notes.mjs`.

## Profile diff

```
## Stage
stage: live
core-journeys: first start sets up a playable Quake II; add an installation, change a setting, launch; find a server and join it; play a demo from the library; install a mod from the catalog; see what changed after an update

## Acceptance
ac-tests-required: true
ui-acceptance-required: core

## Verify
e2e: npm run ui:verify
e2e-all: npm run ui:flows -- --parallel=4

## Release
release-verify: npm run verify:release
release-plan: node scripts/release.mjs --print-plan
release-dry-run: npm run release -- --dry-run
```

Changes: core-journeys none -> the six above, ui-acceptance-required true -> core (third review in a row, still unapplied). This narrows the UI acceptance rule rather than tightening a gate, so it does not wait for story 351.

## Release and tests

Fit of the mechanics: sound. `verify:release` mirrors every blocking CI step on the merge tree under runner conditions, and a test pins that (`scripts/verify-release.test.mjs`). The problems are with how it is run:

- **The release check depends on a host prerequisite.** `engine:build` needs a running Docker (`scripts/engine/build.mjs:58,69`). Nothing is reused: `build.sh:53` wipes the build dir and `snapshot.mjs:47` wipes the snapshot. The engine inputs have not changed since 2026-12-04 (`git log -- engine/`), so all three red runs rebuilt an identical artefact.
- **"The sprint ends releasable" (user decision 2026-10-29) has no teeth.** The profile's note says a refusal for a reason outside the code is "reported", so a NO ends the sprint like a yes and leaves no record.
- **Ordering gap.** The gate runs `format:check`. Phase 3 then writes review.md, ROADMAP.md and TECH-DEBT.md, and nothing formats them before the release check (`core.hooksPath` unset; `docs/` not in `.prettierignore`). That caused three `fix from release check` commits.
- **A guard sidestepped.** `91b8788a` renamed a fourth copy of `waitUntil` to `waitForSeqs` to get under the helper-duplication limit of 3 (`scripts/lib/flow-helper-duplication.mjs:3,80-82`). The poll loop is still hand-rolled (`replays-timeline-burst.mjs:53-58`).
- `ci.yml` and `release.yml` jobs carry no `timeout-minutes` (0 hits); `test-gates` wants one on every CI job.
- `release.yml:175`'s `.engine-build` cache key omits `engine/patches/**` and `engine/cross/**` (TD-115).
- The PR-lane budget is unknown: `windows-verify` allows 30 min, `test-gates` aims for 6. The time is `not measured` and goes to `/common:architecture-review tests`.

**Gate health: unhealthy** (release check). Signals: three NO verdicts accepted and the work went on, and fix commits after the gate in three sprints running. The class the test engineer named is a **host prerequisite**, which `test-gates` does not list: the Docker daemon masks 20 of 23 steps. Secondary classes:

- **order:** docs written after the gate, 3 commits;
- **artefact:** `out/` reused across build modes, 19 flows, 6 commands share `ensureBuild`'s existence-only check (`scripts/lib/harness.mjs:99-120`);
- **speed:** 6 non-perf tests assert a wall-clock upper bound (`watchlist-regex-host.test.ts:40`, `config-syntax.test.ts:458`, `dm2-frames.test.ts:444`, `mvd2-frames.test.ts:298`, `name-template.test.ts:361`, `dm2-roster.test.ts:199`), and there is no lint rule against them.

## Test lanes

No change to the `CLAUDE.md` table. Story 351 changes no command; the release-prep row stays `npm run verify:release`.

## Stories

| Id  | Story                                                                  | Kind | After |
| --- | ---------------------------------------------------------------------- | ---- | ----- |
| 351 | The release check reuses an unchanged engine instead of needing Docker | debt | —     |
| 352 | Sprint docs are formatted before the release check sees them           | debt | —     |
| 353 | Flows never run against a release build                                | debt | —     |
| 354 | No gate test asserts elapsed time                                      | debt | —     |
| 355 | Flows poll through one shared helper                                   | debt | —     |

Open tech debt: 74 + 5 = 79 / limit 10. Almost eight times over the limit; a cleanup sprint (`/roadmap plan debt`) is the user's call. The five stories are one sprint's worth of S/M work and can be that sprint.

## Specialists

- Consulted: test engineer. The class is a host prerequisite (Docker); its guard is an engine artefact cache keyed on every engine input, where a miss still builds under the gate (M). A `docker info` preflight alone only reports the NO sooner. That answer changes if the engine inputs change in most sprints.
- Commissioned, for the third time: `/test-review all` (measure: yes). Look first at:
  - a per-step duration list of `verify:release` once it runs past `engine:build`;
  - the six wall-clock tests above;
  - the 131 allowlisted local flow waits in 58 flows (`scripts/flow-wait-allowlist.json`);
  - `windows-verify`'s real duration against the 6-minute budget.

## Next step

Run `/refine 351` first: without it no release check can say yes. `/ai-scrum:setup` reads this review and offers the profile diff as preselected answers. Until 351 lands, start Docker Desktop before a sprint's phase 4 and treat a NO as a blocker, not a footnote.
