---
id: 354
title: No gate test asserts elapsed time
status: draft # draft -> ready -> in-progress -> done
kind: debt # feature | debt — debt counts against the profile's tech-debt-limit
created: 2026-12-09
---

## Requirement

As the maintainer I need no blocking unit test to compare elapsed wall-clock time against a number, so a loaded machine never reddens the gate.

Today ([solution review 2026-12-09](../architecture/2026-12-09-solution-review.md)): `watchlist-regex-host.test.ts` failed once at 572 ms vs 500 ms (TD-120). Six non-perf tests share the shape: `src/main/modules/servers/watchlist-regex-host.test.ts:40`, `src/shared/config/syntax/config-syntax.test.ts:458`, `src/shared/demos/dm2-frames.test.ts:444`, `src/shared/demos/mvd2-frames.test.ts:298`, `src/shared/replays/name-template.test.ts:361`, `src/shared/demos/dm2-roster.test.ts:199`. `.oxlintrc.json` has no elapsed-time rule.

## Acceptance Criteria

- [ ] **AC1** — Each of the six assertions proves its cost deterministically (iterations, calls, a hang detector) or moves into a `*.perf.test.ts` file the default `npm test` excludes.
- [ ] **AC2** — `npm run lint` fails on a seeded `Date.now() - start` / `performance.now() - t0` comparison in a non-perf test file (the test-gates rule), and passes on a perf file.
- [ ] **AC3** — A search for `(Date|performance)\.now\(\)\s*-` compared against a number in `src/**/*.test.ts` outside `*.perf.test.ts` returns nothing.
- [ ] **AC4** — TD-120 is removed from `docs/TECH-DEBT.md`.

## Open Questions

- Whether oxlint can express the rule or it becomes a scan test like `flow-wait-scan`.
- Which of the six are speed criteria worth keeping in the perf lane.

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
