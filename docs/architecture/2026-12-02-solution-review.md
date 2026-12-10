---
date: 2026-12-02
stage: live
stories-done: 306
---

# Solution review 2026-12-02

Commit `9e56e161` (`dev`), stage `live` (inherited default, "kept") → **`live`, confirmed from evidence**. Test engineer consulted (`test-review` short form + `test-gates`); no tech lead — no stack question was open.

## Where the project stands

- 8 releases v0.2.0–v0.9.0 between 2026-09-13 and 2026-10-29 (`git tag`); `package.json:4` is 0.9.0. S37–S39 are on `dev`, unreleased; pushing `dev` waits on the user (`docs/ROADMAP.md`, Where we stand).
- Users receive releases through the in-app update check and changelog (Phase 7 done; flow `about-release-notes`). User feedback drove S35 (`docs/ROADMAP.md` History).
- Blocking PR lanes: `ci.yml` (audit, format, typecheck, lint, unit) and `ui-flows.yml` `windows-verify` (ui:verify + 8 flows, `timeout-minutes: 30`). `release.yml` is dispatch-only, re-runs `ci` on its commit and blocks on a packaged launch smoke (`release.yml:48-81,269-284`).
- Branch protection on `main`: unknown (`gh` not installed), so it counts as unprotected. That is fine, because the release re-runs the PR checks itself.
- Tests: 187 flows in `scripts/flows/`, smoke/full tiers, quarantine with owners (`scripts/flows/quarantine.json`: 20 Linux-only, 1 Windows `news-feed` since S39). Perf, docs, Linux and engine lanes are separate, as `CLAUDE.md` § Test lanes records.
- Churn over the last 90 days is in feature folders (`src/renderer/src` 2794, `src/main/modules` 2123) while `src/main/ipc` (100) and `src/main/lib` (257) stay still: the core has settled.
- Last tests review: 2026-10-27 (`docs/reviews/2026-10-27-tests-review.md`). Its stories 264–272 are all done, and more than 50 stories (273–329) have been done since. 306 stories are done with no solution review before this one.
- Tech debt: 40 rows in `docs/TECH-DEBT.md` plus story 344 plus roadmap lines, 47/10 (roadmap § Stage). TD-080: the engine lane for Phase 12 has never run (no Docker).

## Recommended stage

**live.** People get every release through an auto-update channel, so a bad release reaches users without them asking. Releases were roughly weekly until v0.9.0. Both PR lanes block, and the release blocks on a packaged smoke. The gates already match `live`. What was missing is a written list of what they protect (`core-journeys: none`), and `ui-acceptance-required: true` forces every user-facing criterion through the real surface instead of only the core journeys.

Signal to watch: none upward. The signal that would justify **stable** is a release gap longer than one month with no users on the update channel. The current five-week gap is the maintainer's pace, not a lack of users.

## Core journeys

1. First start: the wizard downloads and sets up a playable Quake II. Covered by `scripts/flows/bootstrap-wizard.mjs`.
2. Add an existing installation, change a setting, see it written to the real config file, launch the game. Covered by `scripts/flows/linux-user-journey.mjs`, which also runs on Windows.
3. Find a server in the browser and join it. Covered by `scripts/flows/servers-join.mjs`.
4. Play a demo from the library. Covered by `scripts/flows/replays-play-q2pro.mjs`.
5. Install a mod from the catalog. Covered by `scripts/flows/mods-install.mjs`.
6. After an update, see what changed and update again. Covered by `scripts/flows/about-release-notes.mjs`, which is also the release smoke.

All six already block PRs in `windows-verify`. The integrated player and MP4 export (Phase 12) become a journey once they ship.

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

Changes: core-journeys none -> the six above, ui-acceptance-required true -> core. Waiting for stories: `test: npm test -> npm run check:runner after story 345`.

## Release and tests

Fit: the release re-runs the PR checks because `main` is not provably protected, which is correct. It smokes the packaged app instead of re-running flows, also correct. Misfits:

- **The sprint gate and the release check run different shapes.** The profile's `test`/`lint`/`typecheck` run neither `format:check` nor `audit`, and they run without `runnerEnv` (CI=true, TZ=UTC, non-canonical TEMP; `scripts/verify-release.mjs:115-116,242`). `verify:release` runs all of that, so "green" means two different things.
- `commit-style: plain` with a release that plans its bump from story `Change type` lines (`release-plan`): the bump does not come from commit subjects, so this is not a misfit.

**Gate health: unhealthy.** Each of the last three sprints needed a fix commit after a green sprint gate:

- S37 `b8907371`: a path fix in `update-job.test.ts`, because TEMP was a junction.
- S38 `adfecc1a`: `format:check` on story files. This is inferred from the diff; S36 and S37 were also format-red (`docs/sprints/done/S37/review.md:61`).
- S39 `9e56e161`: a live advisory turned `npm audit` red.

The test engineer's class: **the gate does not run in the shape CI runs it**. One leg each falls under path, artefact (format) and external state (audit). The path class is unguarded:

- 93 test files call `mkdtemp` directly.
- `installTempDir` (`src/test-support/temp-dir.ts:13`) does not canonicalise.
- `vitest.config.ts` has no TZ pin.
- Local Node is v26.1.0 against `.node-version` 22.22.2, and nothing warns.

Audit stays blocking by user decision (story 271). It is a live read, so it can still go red at release time; story 345 moves it into the sprint gate.

## Test lanes

Proposal for `CLAUDE.md`, one row changed:

| Lane        | Trigger                                 | Command                                                                                           | OS      | Blocks                   |
| ----------- | --------------------------------------- | ------------------------------------------------------------------------------------------------- | ------- | ------------------------ |
| sprint gate | local, after the last story of a sprint | `npm run check:runner` (story 345), `npm run ui:flows` (full), `npm run ui:flows -- --tier=smoke` | Windows | Blocks the sprint review |

All other rows stay as they are.

## Stories

| Id  | Story                                                                   | Kind | After |
| --- | ----------------------------------------------------------------------- | ---- | ----- |
| 345 | The sprint gate runs the release check's shape                          | debt | —     |
| 346 | Test temp paths are canonical and the zone is pinned in the test config | debt | 345   |
| 347 | Tests run on the shipped Node and waits have one central budget         | debt | 345   |

Open tech debt: 47 + 3 = 50 / limit 10. That is five times over the limit; whether to plan a cleanup sprint (`/roadmap plan debt`) before 12.5 is the user's call. TD-080 (the engine lane) is existing debt and gets no new story here.

## Specialists

- Consulted: test engineer (`test-review` short form, `test-gates`). The three post-gate reds share no single environment class; the cause is the gate's shape. The guard is one command that runs `npm run check` + audit under `runnerEnv`.
- Commissioned: `/test-review all` (measure: yes; look first at the 95 temp-dir tests without `realpath`, the 573 waits on runner defaults with `testTimeout` 20 s, the margin list of the full unit run, the `news-feed` flake, and whether one full run per machine needs a lock: none exists today). Run it after story 345.

## Next step

`/ai-scrum:setup` reads this review and offers the profile diff as preselected answers. The `## Test lanes` row goes into `CLAUDE.md` by hand.
