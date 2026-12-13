---
date: 2026-12-13
stage: live
stories-done: 367
last-sprint: S50
---

# Solution review 2026-12-13 — core journeys, gate health after S50

Commit `066ddc52` (`dev`), stage `live` → **`live`, unchanged**. Focus: the roadmap advice line (no core journeys named, 26 stories since the last review). Consulted: test engineer (`test-review` short form + `test-gates`), tech lead (`electron-release` + `test-gates`).

## Where the project stands

- Two releases since the last review: v0.10.0 (2026-12-10) and v0.11.0 (2026-12-11) (`git tag --sort=-creatordate`); `release.yml` publishes on push to `main` again (`cc4eaa16`, `release.yml:3-5`).
- Profile still has `core-journeys: none` and `ui-acceptance-required: true` (`.claude/ai-scrum.md`); the six journeys were proposed on 2026-12-02, 12-05 and 12-09 and never applied.
- `e2e-core` is the smoke tier: 16 flows (`scripts/flows/areas.json`), which include all six core-journey flows plus ten that only touch core screens. It ran in 3 min in S50.
- Story 371 removed `replays-play-q2pro.mjs`; journey 4 is now proved by `replays-play-integrated.mjs`, which `windows-verify` already runs (`ui-flows.yml:48-50`).
- S50's gate accepted four red tests as "environmental" after running `check:runner` under Electron's Node through a PATH shim. Local Node is 22.14 and `.node-version` is 24.22.1. `scripts/lib/node-parity.mjs:8-16` compares only the major version, so the shim passes (story 385 drafted).
- An unproven engine patch is on `dev`: `engine/patches/0018-*.patch` (`e2e43faa`, WIP 373). It is an engine input (`scripts/engine/engine-cache.mjs:40-54`), so the local engine cache misses. A miss without Docker is red (`scripts/engine/build.mjs:72-86`), and `release.yml:180` would build and ship 0018 on the next merge. No workflow runs `test:engine`.
- The `/test-review all` commissioned in the last three reviews has not run. The last test review is `docs/reviews/2026-10-27-tests-review.md`, 26+ stories and 14 sprints ago.
- Tech debt 83/10 (`docs/ROADMAP.md` `## Stage`), up from 74 on 2026-12-09.

## The sprints since the last review

| Sprint | Stories                        | Gate                                                    | Release                                     | Verdict |
| ------ | ------------------------------ | ------------------------------------------------------- | ------------------------------------------- | ------- |
| S48    | 5 done · 0 blocked             | ~30 of 10 min (old shape, full `e2e-all`) · red → fixed | v0.10.0, after fixes `4b0f9f78`, `54402c1e` | leaky   |
| S49    | 13 done · 0 blocked            | ~28 of 10 min (old shape) · red → fixed, 1 flake fixed  | v0.11.0, after test fix `1826b274`          | leaky   |
| S50    | 8 done · 5 blocked · 1 skipped | 6 of 10 min · red → 1 fixed, 4 left open (385)          | not run yet; a NO is certain without Docker | stuck   |

`.git/ai-scrum/trail.md` holds only three lines (reset), so the release column comes from tags and commits.

- **Host prerequisite, again.** Missing Docker turned the release check NO in S45–S47. In S50 it blocked five stories, and story 351's cache covers only an unchanged engine. → stories 387 and 388.
- **Fixes after the gate, every sprint.** S45–S47 (previous review), then S48 and S49, all fixed between the sprint and the release, and S50 accepted reds. → story 386 is the class guard, and the test review is commissioned.
- **The core-journey profile diff is unapplied in a fourth review.** → profile diff below, unchanged in substance. Only `/ai-scrum:setup` applies it.
- **The test review has been commissioned three times and never run.** → Specialists, a fourth time.
- No story used the hard review stage in S48–S50 → watch. Signal: a fourth sprint without it and the tier is dead weight.

## Recommended stage

**live.** Users get releases through the update channel (two in this window). Both PR lanes block, and the release blocks on a packaged smoke. Nothing moves the stage. The gap is in practice, not in stage: reds are accepted as environmental, and an engine patch can ship with no lane having proved it. Signal to watch: a release published while `verify:release` was not green on its commit.

## Core journeys

1. First start sets up a playable Quake II: `bootstrap-wizard.mjs`.
2. Add an installation, change a setting, launch: `linux-user-journey.mjs`.
3. Find a server and join it: `servers-join.mjs`.
4. Play a demo in the launcher: `replays-play-integrated.mjs`. It replaced `replays-play-q2pro.mjs` after story 371.
5. Install a mod from the catalog: `mods-install.mjs`.
6. See what changed after an update: `about-release-notes.mjs`.

All six are in `windows-verify` and in the smoke tier.

## Profile diff

```
## Stage
stage: live
core-journeys: first start sets up a playable Quake II; add an installation, change a setting, launch; find a server and join it; play a demo in the launcher; install a mod from the catalog; see what changed after an update

## Acceptance
ac-tests-required: true
ui-acceptance-required: core

## Verify
e2e: npm run ui:verify
e2e-all: npm run ui:flows -- --parallel=4
e2e-core: npm run ui:flows -- --tier=smoke --parallel=4
gate-budget: 10

## Release
release-verify: npm run verify:release
release-plan: node scripts/release.mjs --print-plan
release-dry-run: npm run release -- --dry-run
```

Changes: core-journeys none -> the six above, ui-acceptance-required true -> core. This narrows the UI acceptance rule and tightens no gate, so it does not wait for story 386. `e2e-core` stays the smoke tier: it holds every core flow and fits the budget, and no command runs exactly the six.

## Release and tests

Misfits:

- **An unproven engine can ship.** A push to `main` builds the engine (`release.yml:146-200`), and its only proof is the packaged-engine start smoke (`release.yml:377`). `test:engine` runs in no workflow, only at the end of the local `verify:release` (`scripts/lib/verify-release-plan.mjs:77`), and that is unreachable on a machine without Docker. Patch 0018 is that case today. → story 387.
- **The release check needs a host it cannot name in advance.** Docker and the shareware data are found missing mid-build or mid-check, not before a sprint is planned. → story 388.
- **The local gate runs a different runtime than CI.** The Electron-as-Node shim satisfies a major-only pin (`node-parity.mjs:8-16`, `check-runner.mjs:25`, `vitest.config.ts:12`). → story 386; story 385 then fixes the machine.
- `ci.yml` and `release.yml` jobs still carry no `timeout-minutes`. Only `ui-flows.yml:20`, `linux.yml:174` and `linux-update.yml:57` have one (`grep timeout-minutes .github/workflows`).

**Gate health: unhealthy.** Signals:

- S50 accepted four reds;
- fix commits between the gate and the release in S48 (`4b0f9f78`, `54402c1e`) and S49 (`1826b274`);
- local Node major 22 against the 24 pin.

The class the test engineer named is **runtime version**: a runtime that matches the pin's major but is not the runtime CI runs. `architecture.test.ts:595` and `unlock/verify.test.ts:95` failed. Five more files share the exposure: `gate.test.ts`, `ipc/unlock.test.ts`, `unlock/service.test.ts`, `declared-imports.test.mjs` and `repo-hygiene.test.mjs`. The two `%TEMP%` reds (`source-tarball.test.mjs`, `temp-dir.test.ts`) may be the **path** class instead, which only a run on real Node 24 decides. The second class is a **host prerequisite** (Docker, shareware data), which `test-gates` does not name. No gate is tightened before story 386.

**Not slow.** S50's gate took 6 of 10 min. S48 and S49 ran ~28–30 min, but that was the old gate shape (full `e2e-all`), which ai-scrum 4.19 replaced with `e2e-core` (`e736f60a`).

## Test lanes

Proposal for `CLAUDE.md`, after story 387 (the maintainer owns lane policy). This adds one row and changes the `engine` row:

| Lane           | Command                                                                     | Where                                         | Blocks                                     | Budget       |
| -------------- | --------------------------------------------------------------------------- | --------------------------------------------- | ------------------------------------------ | ------------ |
| engine         | `engine:build` (ubuntu) + `test:engine` (windows), `engine.yml` (story 387) | PRs into main touching engine inputs; release | Yes — and `release` needs its release job  | not measured |
| engine (local) | `npm run engine:verify`, `npm run test:engine`                              | inside `verify:release`                       | rehearsal; CI is the proof after story 387 | not measured |

## Stories

| Id  | Story                                                              | Kind | After |
| --- | ------------------------------------------------------------------ | ---- | ----- |
| 386 | The gate refuses a runtime that is not the pinned Node             | debt | —     |
| 385 | The unit suite runs green on the maintainer's machine (open draft) | debt | 386   |
| 387 | An engine change is proven on CI before it can ship                | debt | —     |
| 388 | A missing host prerequisite is named before a lane starts          | debt | —     |

Open tech debt: 83 + 3 = 86 / limit 10. That is more than eight times the limit. A cleanup sprint (`/roadmap plan debt`) is the user's call, and 385–388 fit into one.

## Specialists

- Test engineer: the class is runtime version, and the guard is a parity check that refuses an Electron host and compares the exact `.node-version` (S). Run the four files once on real Node 24 to confirm the class or split off the path class.
- Tech lead: option (d). First, `engine.yml` on PRs that touch engine inputs: build on ubuntu with Docker, then `test:engine` on windows-latest with a cached `engine:data`. Second, a `test-engine` job that `release` needs (M). Risk: the goldens were recorded on a local SwiftShader run and may not reproduce on the runner.
- Commissioned for the fourth time: `/test-review all` (measure: yes). Look first at:
  - the seven runtime-class files and the two `%TEMP%` tests under real Node 24.22.1;
  - `test:engine`'s duration and whether its goldens reproduce on a runner;
  - `windows-verify`'s real duration against the 6-minute PR budget;
  - the wall-clock and allowlisted-wait findings of 2026-12-09.

## Assumed

- Core journeys: the six above, with journey 4's proof swapped to `replays-play-integrated` because story 371 deleted the old flow. The alternative is to keep `none`, which changes only how UI acceptance is scoped.
- `e2e-core` stays the 16-flow smoke tier rather than a six-flow command: no such command exists, and the tier fits the budget. The alternative is a `core` tier in `areas.json`, which would cut the gate by up to 2 min.
- Not a slow gate. The S48/S49 overruns belong to a gate shape that no longer exists. If the next gate runs over 10 min, it is slow.
- Left open: merging `dev` into `main` (A015) while patch 0018 is unproven. The recommendation is not before story 373 is proven or 0018 is reverted (A010 options 1 or 3), since the merge publishes.
- Left open: installing Docker and approving `engine:data` locally (A010–A014), versus moving the proof to CI (story 387). The lane-policy change is the maintainer's.
- Left open: the cleanup sprint against 86/10 tech debt.

## Next step

Answer A010 before pushing `dev`. Then `/refine 386`, then `/refine 387`. `/ai-scrum:setup` reads this review and offers the profile diff as preselected answers. The `## Test lanes` change goes into `CLAUDE.md` by hand.
