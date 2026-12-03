---
id: 345
title: The sprint gate runs the release check's shape
status: draft # draft -> ready -> in-progress -> done
kind: debt # feature | debt — debt counts against the profile's tech-debt-limit
created: 2026-12-02
---

## Requirement

The maintainer needs a green sprint gate to mean a green release check, so no fix commit lands after a sprint's gate. Today the sprint gate and `verify:release` run different steps in different environments.

Today ([solution review 2026-12-02](../architecture/2026-12-02-solution-review.md)):

- Each of S37, S38 and S39 needed a fix commit after a green gate: `b8907371` (TEMP path), `adfecc1a` (format), `9e56e161` (audit).
- The profile's `test` (`.claude/ai-scrum.md`) is `npm test`, with no `format:check` and no `npm audit`.
- The profile's `test` runs without `runnerEnv` (`scripts/verify-release.mjs:115-116,242`: CI=true, TZ=UTC, non-canonical TEMP).

## Acceptance Criteria

- [ ] **AC1** — `npm run check:runner` exists and runs format:check, typecheck, lint, `npm audit --audit-level=high` and `npm test` under the same environment `verify:release` builds (one shared function, no copy).
- [ ] **AC2** — A seeded unformatted file under `docs/requirements/` makes `npm run check:runner` exit non-zero.
- [ ] **AC3** — A seeded probe test (not committed, like AC2's seeded file) that compares a `mkdtemp` path with its `realpathSync.native` form fails under `npm run check:runner` and passes under plain `npm test` on a canonical TEMP. This proves the environment is applied.
- [ ] **AC4** — A guard test fails when the step list of `check:runner` and the blocking steps of `ci.yml` drift apart.
- [ ] **AC5** — The sprint-gate row of `CLAUDE.md` § Test lanes names `npm run check:runner`; a search for the old row's command list returns nothing.

## Open Questions

- Audit is a live read. Should it also run with a short cache, or stay live? Story 271 made it blocking on purpose.
- Should the profile's `test` key itself become `npm run check:runner`, or does only the sprint gate run it, so that `/build` keeps fast per-story runs?
- From a working directory whose drive letter is lowercase (`c:\…`, what VS Code hands its agent shells) every test file fails at collection with "Vitest failed to find the runner" (measured 2026-12-02, vitest 4.1.12; `--root C:/…` does not help). Should `check:runner` start its steps from `realpathSync.native(process.cwd())`, so the gate cannot go red for the shell it was started from?

## Decisions (Sprint)

<Leave empty. Filled by `/sprint`'s clarification round and by `/refine <id>` when it runs
inside a sprint: one line per decision the user made, with the answer and why. Empty outside
a sprint.>

## Plan

<Leave empty. Filled by `/refine <id>`: a short, precise overview — max. ~50 lines.
Concrete steps, affected files, order. No essay.>

## Deliverables

<Leave empty. Filled by `/refine <id>`: small pieces, each with its own acceptance
(scrum-like) and the files it touches. `/build` implements them in order, in one go.
Every acceptance criterion above must be covered by at least one deliverable **and** by the
test named for it in `## Acceptance Tests` — the test is part of the deliverable that
implements the behaviour, never a clean-up afterwards. Refine checks both before
`status: ready`, build refuses to start without them.>

- [ ] D1 — <smallest useful, individually acceptable result; names the files it touches>
- [ ] D2 — ...

## Model Hints

<Agent tier per deliverable. Default is the cheap tier with `/build`'s effort — leave
unmarked. If a step needs more brainpower: "D3 (balancing formula) → deliverable-hard" (Opus +
high effort, agent in `.claude/agents/`) plus a one-sentence risk justification.
Plus one line for the code review, default: "Review: → default".>

## Acceptance Tests

<Leave empty. Filled by `/refine <id>`: one line per acceptance criterion above, naming the
automated test that proves it — level, file, and the test name it will carry. The tests are
written by the deliverables, not afterwards; `/build` re-checks this mapping and that the
tests pass before `status: done`. This section replaces the manual test plan: acceptance is
the suite, not a click list.

Example paths below; your real test layout and the commands that run it are in
`.claude/ai-scrum.md` (`e2e-story`, `test-story`).

- AC1 → e2e `tests/e2e/<flow>.spec.ts` › "<test name>" (real surface, per
  `ui-acceptance-required`)
- AC2 → unit `tests/core/<module>.test.ts` › "<test name>"
- AC3 → **manual residue:** <the real reason it cannot be automated — an OS dialog, a
  specific machine, a paid external service>. Goes into the sprint review; blocks nothing.>

## Done

<Leave empty. Filled by `/build <id>` after implementation:

- Short summary (2–5 lines): what was done.
- `Change type: feat | fix | perf | refactor | test | docs | build | ci | chore` — decides the release bump.
- Commit message (1–2 lines, keywords are enough).
- Verification: build/test/lint result + review outcome; open points/blockers, if any.>
