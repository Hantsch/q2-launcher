# AI Scrum — Project Profile

<!--
  Written by `/ai-scrum:setup` (ai-scrum plugin). Safe to edit by hand — setup only
  rewrites values you confirm, and never touches your `## Notes`.

  This file holds FACTS the workflow commands need verbatim (verify commands, paths,
  branch strategy). Project RULES and architecture guardrails stay in CLAUDE.md —
  the commands read both.

  The workflow itself lives in this repository: `.claude/commands/{refine,build,sprint,
  roadmap,concept,release-check,design-review}.md` plus `.claude/agents/{deliverable-hard,
  story-review-hard,design-reviewer,design-system-author}.md`.
  Everyone who clones the repo can use it; the plugin is only needed to install or
  update those files (`/ai-scrum:setup`). Hashes of the managed copies: .claude/ai-scrum.lock
-->

ai-scrum-version: 4.21.0
project: Q2 Launcher

stage: live <!-- prototype | mvp | stable | live — a profile without the key ran as live; kept -->
core-journeys: first start sets up a playable Quake II; add an installation, change a setting, launch; find a server and join it; play a demo in the launcher; install a mod from the catalog; see what changed after an update <!-- only read with ui-acceptance-required: core -->
tech-debt-limit: 10 <!-- open tech-debt items before a cleanup sprint is due -->
architect-review-every: 20 <!-- stories done since the last solution review before a new one is recommended; 0 = never by count -->
architect-auto: true <!-- true | false — /sprint starts /solution-architect (tech-rules) itself, at its end, when /roadmap check newly asks for a review; false = the advice line only -->
architecture-path: docs/architecture <!-- where /solution-architect writes its dated reviews -->

## Verify

Commands the build step runs before a story may be called done. Use `none` when a
step does not exist in this project.

build: npm run build
test: npm run check:runner
lint: npm run lint
typecheck: npm run typecheck
e2e: npm run ui:verify
<!-- what "e2e" means across lanes, and which lane blocks what: CLAUDE.md#test-lanes -->
<!--
  `e2e` is the acceptance gate for user-facing stories: an acceptance criterion that
  describes something the user does is proven here, through the real surface. It is a
  separate entry because it is usually slower than `test` and lives in its own suite.
  `none` means the project has no such harness yet — see `ui-acceptance-required` below
  for what the workflow then does instead.
-->
<!-- npm run ui:verify: builds if needed, seeds the fixture, screenshots every screen and runs an accessibility report against the real app; see docs/UI-VERIFICATION.md. -->

test-story: npx vitest run --changed HEAD
e2e-story: npm run ui:flows -- --affected {files} --parallel=4 --shard={shard}
e2e-story-slices: 2 <!-- /build runs e2e-story once per slice, {shard} = 1/2 and 2/2, so a selection of most of the suite still fits two ten-minute calls at 4 workers -->
e2e-all: npm run ui:flows -- --parallel=4
e2e-core: npm run ui:flows -- --tier=smoke --parallel=4 <!-- the smoke tier of scripts/flows/areas.json; the only flows /sprint runs at its end -->
gate-budget: 10 <!-- minutes the sprint's regression gate should take, all its steps together; tracked every sprint, and what the solution architect measures the gate against -->
e2e-cleanup: none <!-- e.g. taskkill /F /IM electron.exe | pkill -f electron | none -->
<!--
  Narrow gates /build runs per-story instead of the full `test`/`e2e` above.
  `/sprint` runs `build`, full `test` and `e2e-core` once after the last story; full `e2e` and
  `e2e-all` run in the release prep, before a release.
  `e2e-story` is one run per slice: the story's named flow files ({files}) plus the flows its diff
  can break (--affected), each reseeded per flow (scripts/flows-all.mjs). `--shard={shard}` takes
  the slice of that selection first, then `--parallel=4` splits the slice over four child runs
  (each under .ui-verify/shard-<i>, ~3x the serial throughput on this machine); the five pinned
  flows (fixed UDP/HTTP ports or window focus, scripts/lib/flow-parallel.mjs) run serially in the
  parent afterwards. `ui:flow -- <name>` still runs one flow.
  `e2e-all` runs every flow in scripts/flows/, each against a freshly seeded fixture
  (scripts/flows-all.mjs), through the same parallel runner (~22 s per flow serially, about 65 min
  for the suite; roughly a third of that at 4 workers). `e2e` (ui:verify) does not cover it: it
  only screenshots and audits screens, and running all flows together is what caught S18's
  regression.
-->

test-support: src/test-support/ <!-- shared fixtures, builders and fakes — pasted into every deliverable prompt by /build -->
e2e-quarantine: scripts/flows/quarantine.json <!-- e.g. tests/e2e/quarantine.json | none — the expected-failure list the e2e-all runner reads; /sprint's regression gate writes a pre-existing or flaky test into it -->

## Conventions

doc-language: en <!-- language for generated artifacts: stories, sprint reviews, concepts -->
requirements-path: docs/requirements
sprints-path: docs/sprints
roadmap-path: docs/ROADMAP.md
concepts-path: docs/concepts
systems-path: docs/systems
asks-path: docs/asks <!-- the cards: one small file per thing that waits on you (a decision, a check, a merge); a profile without this key uses docs/asks -->
intake-path: docs/intake <!-- the ideas that reach the project: one small file each, read by /roadmap plan; a profile without this key uses docs/intake -->
friction-path: docs/friction.md <!-- the friction log: one line per thing that cost a finished run time, appended by the commands (see templates/friction.md); a profile without this key uses docs/friction.md -->
prototypes-path: docs/prototypes <!-- design prototypes: one folder of static pages per prototype, named in its story's `prototypes:` line; a profile without this key uses docs/prototypes -->
story-id-format: NNN <!-- three digits + slug, e.g. 042-npc-haggling.md -->
sprint-id-format: SNN <!-- e.g. S07 -->

changelog-path: CHANGELOG.md
changelog-style: unreleased <!-- unreleased | version-section — where the next release's notes go -->
<!--
  Optional. Path to a USER-FACING changelog (e.g. version.md, CHANGELOG.md) — not the
  git history. When set, /build and /sprint require an entry for every user-facing
  change; when `none`, the rule is dormant and nothing asks for it.

  The house style for such a file, if you set one:
    - one entry per user-facing feature or fix, under `# Features` / `# Fixes`
    - tests, refactors and internal changes do not appear — they change nothing for the user
    - append to the current version section only; never restructure earlier ones
    - short, punchy, a little funny. Not a paragraph explaining the implementation.
    - the language is `doc-language`
-->

## Release

Whether a sprint ends releasable: `/sprint` merges the release branch in at its start and runs
`/release-check` as its very last step — the merge of the final commit into the release branch,
in a throwaway clone with a clean install, every blocking step of the PR and the release
pipelines (the release as a dry run), under CI conditions. Its verdict, `releasable: yes | NO |
UNVERIFIED`, heads the sprint's final report. Run `/release-check` yourself before opening a PR.

release-branch: main <!-- the branch PRs target and releases run on, e.g. main | none -->
release-verify: npm run verify:release <!-- the project's own check: merges, runs every blocking step; /release-check runs it in place of its own steps -->
release-plan: node scripts/release.mjs --print-plan <!-- read-only, prints the next version + bump level, e.g. pwsh -File scripts/plan-release.ps1 | node scripts/release.mjs --print-plan | npx semantic-release --dry-run | none -->
release-dry-run: npm run release -- --dry-run <!-- the release minus commit, tag, push, publish, e.g. pwsh -File scripts/ci-release.ps1 -DryRun | node scripts/release.mjs --dry-run | none -->
commit-style: plain <!-- plain | conventional — the subjects /sprint and /build write -->
<!--
  release-branch  = where GitHub (or your CI) runs the PR checks against and the release after
                    the merge. `/sprint` merges `origin/<release-branch>` into its work branch at
                    the start and before its last check, when that is conflict-free — that is
                    how the release commit your pipeline pushes gets back. `none` = no PR target
                    and no release: the check runs the PR lane on HEAD.
  release-verify  = auto: /release-check reads the CI workflow files of the merge on every run and
                    runs every blocking step, so it cannot drift from them.
                    <command>: your own check, if you already have one that merges, runs every
                    blocking step and emulates the runner — /release-check runs it in place of
                    its own steps and still checks the merge, the notes and the bump itself.
                    none: only the short suites run, on HEAD — and the verdict is UNVERIFIED,
                    never yes.
  release-plan    = how the release decides its next version. Without it, the verdict names no
                    version and the bump is not checked.
  release-dry-run = how the release lane is checked without releasing. Without it, the release
                    step is reported as not run, and the verdict cannot be yes for a due release.
  commit-style    = conventional when your release derives the bump from Conventional-Commit
                    types (feat → minor, fix → patch): story commits become `feat(042): …`,
                    `fix(042): …`, `test(042): …` from the story's change type, bookkeeping
                    `docs(S07): …`. plain keeps `042: …` / `S07: …`, which such a script reads
                    as patch — a feature sprint then ships as a patch release.
-->



## Branching

branch-base: dev <!-- branch a sprint is cut from -->
sprint-branch: false <!-- true = cut a sprint branch, commit there, you merge it; false = commit every story directly on branch-base -->
sprint-branch-pattern: sprint/{id}
auto-commit-per-story: true <!-- /sprint commits once per story ON THE SPRINT BRANCH only -->
protected-branches: main <!-- never commit here, never push, never merge -->

## Acceptance

**Acceptance is the test suite, not a person with a click list.** Every acceptance
criterion is proven by an automated test that the workflow writes as part of the story.
A story is done when its criteria's tests pass and the clean-agent review is through —
there is no separate manual gate, no "built, acceptance pending", no user tick.
What a walk-through afterwards finds becomes a new story.

ac-tests-required: true
<!--
  true  = P1 applies: every acceptance criterion needs a named automated test before
          `status: ready` (`/refine` writes the AC → test mapping) and a passing one
          before `status: done` (`/build` re-checks it). A criterion that genuinely
          cannot be automated is declared as `manual residue` with a reason and does
          not block anything — see below.
  false = the mapping is advisory; the workflow only asks for tests where the story
          itself does. Use this for throwaway or spike projects.
-->

ui-acceptance-required: core
<!--
  true  = a criterion that describes something the USER does is proven through the
          real surface — the `e2e` command from `## Verify`. A console command, a
          direct call into an internal module, or a renderer test with a faked
          backend does not count as a substitute for the real path. Criteria without
          a surface (core logic, IPC, parsing) are covered by `test`.
          If `e2e` is `none`, the harness does not exist yet: `/refine` then plans it
          as the story's first deliverable, or, when that is out of scope, covers the
          criterion at the next level down AND names the gap in the story and the
          sprint review. It never quietly becomes a manual step.
  false = for a library, CLI, mod or service without a user-facing surface.
-->

manual-residue-allowed: true
<!--
  true  = a criterion that cannot be automated for a real reason (an OS signature
          dialog, a specific piece of hardware, an external paid service) is marked
          in the story as `manual residue: <reason>`. It is listed in the sprint
          review and, if the project generates one, in `testplan.md` — the only
          things left that anyone walks by hand. It does NOT hold the story or the
          sprint open.
  false = such a criterion has to be reformulated or dropped in refine.
-->

testplan: optional
<!--
  optional = `/sprint` writes `testplan.md` only for the criteria marked
             `manual residue`, and skips the file entirely when there are none.
  required = always write the full step-by-step plan (the old behaviour).
  off      = never write it.
  In no case is `testplan.md` an acceptance gate — the tests are.
-->

## Design

design-system: docs/design/README.md <!-- e.g. docs/design/README.md | none -->
design-scan: node scripts/design-scan.mjs {files} <!-- e.g. npm run lint:design -- {files} | none -->

## Context to read before coding

Files every implementation and review agent must read before touching code.
Keep this short — it is pasted into every subagent prompt.

- CLAUDE.md
- docs/ARCHITECTURE.md

## Notes

<!-- Free text. Never overwritten by setup/update. Project quirks worth knowing. -->

This repo's CHANGELOG.md uses Keep-a-Changelog category headings (`### Added`/`### Changed`/`### Fixed`/`### Removed`/`### Security`), not the `changelog-path` comment's suggested `# Features`/`# Fixes` shape.

Regression gate attribution and the sprint review judge a red flow against docs/UI-VERIFICATION.md#what-a-flow-may-assert — a flow asserting another story's incidental detail is fixed in the flow, not in the product.

The sprint review (phase 3) checks that every story touching `src/main/modules/<id>/` or `src/renderer/src/modules/<id>/` also touched that module's doc under `docs/systems/`, and lists a miss as a finding.

Unfixed review findings and ageing: in `/sprint` phase 3, an unfixed review finding that is a defect or debt goes into `docs/TECH-DEBT.md` as a row (next id, `since` = this sprint, source = this review) — not into a follow-up line and not into the review alone. `/roadmap check` step 4 runs `node scripts/check-docs.mjs --overdue` and lists every overdue row in its report for the maintainer to promote or delete (it does not delete rows itself). The plugin's follow-up ageing (older than three sprints -> draft or delete) applies unchanged. Overdue means current sprint minus `since` > 3.

`/roadmap check` and `/sprint` phase 3 run `npm run check:docs` and fix a violation in the doc before the review commit (a formatting violation is fixed with `node scripts/check-docs.mjs --fix`); it blocks no PR or release.

Sprint end — the sprint ends releasable (user decision 2026-10-29: after every sprint the project is releasable; opening a PR or starting a release must not fail; nothing runs by itself, the process runs every check). ai-scrum 4.8.0 does this as `/sprint` phase 4 with `release-verify` above. **Until `.claude/commands/sprint.md` has that phase** (`/ai-scrum:setup` after the plugin release — then delete this paragraph and its list), run it by hand after phase 3 step 6, before `## Closing the run`:

1. **Linux check, advisory.** After the regression gate, `npm run verify:linux` once: one background `Bash`, `2>&1 | tee <sprints>/$1/gate-verify-linux.log`, end the turn, and let it finish before `verify:release` starts. The review records it as advisory — green, or yellow with the failing checks. A Linux finding becomes a `docs/TECH-DEBT.md` row (TECH-DEBT) or a follow-up, never a gate fix or a merge blocker.
2. **Roadmap check.** ONE fresh `Agent` (`model: "sonnet"`, `run_in_background: false`) reads `.claude/commands/roadmap.md` and runs its mode `check` (step 4 includes `node scripts/check-docs.mjs --overdue`). It asks nothing — a step that needs the user, like an older-shape rebuild, is reported, not done — commits nothing and returns its report in at most 15 lines. Commit what it changed as `$1: roadmap check`.
3. **Release verification, last.** Run `npm run check` first and fix a cheap failure before the long run. Then `release-verify` on the final commit, from your session like `e2e-all` in phase 2b step 1b: one background `Bash`, `2>&1 | tee <sprints>/$1/gate-release-verify.log`, end the turn, read the summary when it returns. A refusal for a reason outside the code (`origin/main` ahead of the work branch) is reported with the action that unblocks it, never fixed by a merge — merging is the user's job.
4. **Red** → per failing step ONE fresh fix agent (fix the cause, never the test), commit `$1: fix from release verification`, run step 3 again. Two rounds without green → the sprint is **not releasable**: a blocker, first and loud in the final report.
5. **Nothing is committed after a green run.** The verdict is the final report's first line — `releasable: yes · <sha> · npm run verify:release`, or `releasable: NO — <step>: <reason> · <what unblocks it>` — never a file. After the green run `npm run verify:release -- --status` must exit 0; its output goes under the `releasable: yes` line. Why no commit: a commit after the verification is an unverified commit, the cause of the red PR of 2026-10-29. The final report also carries the roadmap check's report.

Before building the first story, `/sprint` runs `npm run doctor`; a MISSING line a sprint story's lanes need goes into the sprint's `progress.md` and is resolved before that story is built, not found halfway (story 388, A022).
