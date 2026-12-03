---
id: 346
title: Test temp paths are canonical and the zone is pinned in the test config
status: draft # draft -> ready -> in-progress -> done
kind: debt # feature | debt — debt counts against the profile's tech-debt-limit
created: 2026-12-02
---

## Requirement

A unit test must pass on any Windows TEMP: an 8.3 short name, a junction, or a long path. It must also pass in any zone. Otherwise the path class that broke S37's release check comes back.

Today ([solution review 2026-12-02](../architecture/2026-12-02-solution-review.md)):

- 93 test files call `mkdtemp` directly (83 under `src/`, 10 under `scripts/`), and 95 of 111 temp-using tests never canonicalise.
- `installTempDir` (`src/test-support/temp-dir.ts:15`) does not canonicalise.
- `vitest.config.ts` pins no TZ; only `verify-release.mjs:116` does.

## Acceptance Criteria

- [ ] **AC1** — `src/test-support/temp-dir.ts` returns paths resolved with `fs.realpathSync.native` / `fs.promises.realpath`; its test proves it with a junction under TEMP.
- [ ] **AC2** — A guard test fails when a test file outside `src/test-support/` calls `mkdtemp` or `os.tmpdir()`; a search for those calls in test files outside the helper returns nothing.
- [ ] **AC3** — `vitest.config.ts` sets `process.env.TZ` at the top; a guard test fails when it is removed.
- [ ] **AC4** — `npm run check:runner` (story 345) exits 0 with TEMP set to its 8.3 short form.

## Open Questions

- Should the guard also cover `scripts/**/*.test.mjs`, or only `src/`?
- Once every test temp path is canonical, the non-canonical TEMP of `runnerEnv` (story 345) no longer reaches product code that compares or resolves paths; S37's `b8907371` was such a comparison (planning hashes realpath'd paths). Which product paths get an explicit junction or 8.3 test instead? AC1 only covers the helper.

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
