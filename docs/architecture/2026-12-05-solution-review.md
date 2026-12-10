---
date: 2026-12-05
stage: live
stories-done: 333
---

# Solution review 2026-12-05

Commit `3bdff629` (`dev`), stage `live` → **`live`, unchanged**. Test engineer consulted (`test-review` short form + `test-gates`); no tech lead.

## Where the project stands

- No release since v0.9.0 (2026-10-29, `git tag`): 141 commits on `dev` since, 72 not pushed (`origin/dev` is `9e56e161`). Merging and pushing is the user's (`docs/ROADMAP.md`).
- 27 stories done since the review of 2026-12-02 (S40–S45; 333 in `done/INDEX.md`). Stories 345–347 from that review are done.
- PR lanes unchanged: `ci.yml` and `ui-flows.yml` `windows-verify` (`timeout-minutes: 30`); `release.yml` is dispatch-only with `ci`, `plan`, `build-engine`, packaged smoke. Branch protection unknown (`gh` not installed) → unprotected; the release re-runs the PR checks.
- 204 flows; the quarantine holds `news-feed` and `replays-demo-file-actions` (`scripts/flows/quarantine.json`, S45).
- Churn, 90 days: `src/renderer` 3077, `src/main` 3046, `src/shared` 1048, `scripts/flows` 849.
- Tech debt 75/10 (`docs/ROADMAP.md` Stage): 68 rows in `TECH-DEBT.md`, 56 overdue.
- The profile diff of 2026-12-02 was not applied: `.claude/ai-scrum.md` still says `core-journeys: none`, `ui-acceptance-required: true`.
- Last test review 2026-10-27; the `/test-review all` commissioned on 2026-12-02 has not run.

## Recommended stage

**live.** Users get releases through the update channel; both PR lanes block and the release blocks on a packaged smoke. Signal for **stable**: none upward, as on 2026-12-02. A five-week gap with 141 unreleased commits is a pace, not a stage change.

## Core journeys

Unchanged from 2026-12-02, all in `windows-verify`:

1. First start sets up a playable Quake II: `bootstrap-wizard.mjs`.
2. Add an installation, change a setting, launch: `linux-user-journey.mjs`.
3. Find a server and join it: `servers-join.mjs`.
4. Play a demo from the library: `replays-play-q2pro.mjs`.
5. Install a mod from the catalog: `mods-install.mjs`.
6. See what changed after an update: `about-release-notes.mjs`.

The integrated player and MP4 export (Phase 12) shipped experimental in S44 and have no journey in `windows-verify`. Add one when it leaves experimental.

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

Changes: core-journeys none -> the six above, ui-acceptance-required true -> core (both carried over from 2026-12-02, still unapplied). No gate is tightened.

## Release and tests

Fit: sound, as on 2026-12-02. One misfit: the profile's `e2e-story` passes `--affected {files}` although `--affected` takes no file arguments (`scripts/flows-all.mjs:11`; S41 review line 26), so narrow gates select most of the suite. A profile fix, no story.

**Gate health: unhealthy** (flow lane). Signals: five flows flaky in five episodes, S40–S45 (TD-096, 097, 098, 113, 118), each quarantined or passed only on the in-runner confirmation pass (`scripts/lib/flow-gate.mjs:245`); S43's gate took 82 min against 22–30 for the others; fix commits after green gates (`93695d85`, `a8cedc33`, `ac3f9431`, `3bdff629`).

The test engineer's class: **load**. Flows wait on budgets sized for an idle machine and run four Electron instances at once.

- 162 of 204 flows set their own wait under 10 s, 146 of them as `TIMEOUT_MS = 8_000`.
- The flow lane has no central budget (`setDefaultTimeout`: 0 hits); the unit lane has one (`src/test-support/wait-budget.ts:9`).
- 55 flows hand-roll `Date.now()+literal` poll loops; 81 sleep.
- `flows-all.mjs` has no lock, so a second heavy run can overlap.

A budget and scan address about three of the five flaky flows; `replays-timeline-burst` and `news-feed` need their own fixes (story 349). Removing the confirmation pass is not recommended: it reports the class and does not cure it, and `news-feed` failed twice in S45 anyway.

## Test lanes

No change to the `CLAUDE.md` table. Story 350 adds the lock to the sprint-gate and release rows when it lands.

## Stories

| Id  | Story                                                                   | Kind | After |
| --- | ----------------------------------------------------------------------- | ---- | ----- |
| 348 | The flow lane has one wait budget and a guard that keeps local ones out | debt | —     |
| 349 | The quarantined and recently flaky flows are fixed at their cause       | debt | 348   |
| 350 | One full flow run per machine at a time                                 | debt | —     |

Open tech debt: 75 + 3 = 78 / limit 10. Seven times over the limit; a cleanup sprint (`/roadmap plan debt`) is the user's call.

## Specialists

- Consulted: test engineer. Class load; guard = a central flow wait budget plus a counted scan test (M, 1–2 days; the whole suite is re-gated).
- Commissioned: `/test-review all` (measure: yes; look first at a per-step duration list from a `--parallel=4` run for steps near a third of the budget, the cause of S43's 82 min, the 23 flows that start a second Electron, the 21 that start a local HTTP server, and the 66 `sleep(` flows the ratchet misses).

## Next step

`/ai-scrum:setup` reads this review and offers the profile diff as preselected answers. Run `/refine 348` first.
