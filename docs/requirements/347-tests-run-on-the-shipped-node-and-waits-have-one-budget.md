---
id: 347
title: Tests run on the shipped Node and waits have one central budget
status: draft # draft -> ready -> in-progress -> done
kind: debt # feature | debt — debt counts against the profile's tech-debt-limit
created: 2026-12-02
---

## Requirement

A green gate has to prove the product that ships. That means it runs on the Node major in `.node-version`, and it must not time out on a busy machine because a wait used the runner's 1 s default.

Today ([solution review 2026-12-02](../architecture/2026-12-02-solution-review.md)):

- Local Node is v26.1.0 against `.node-version` 22.22.2, and nothing warns.
- `testTimeout` is 20 s (`vitest.config.ts:40`) against the 60 s that `test-gates` asks for.
- 573 wait/poll/findBy calls have no central wait budget.
- On 2026-12-03 a full `npm test` on a busy machine failed two tests that pass alone: `AddToAddressBookDialog.test.tsx` (a `waitFor` on the 1 s default) and `state.test.ts` (a debounced write left over by the previous suite, since fixed).
- The shipped runtime is neither of the two: Electron 43.8.4 bundles Node 24.22.1 (`ELECTRON_RUN_AS_NODE=1 npx electron -p process.versions.node`), `.node-version` says 22.22.2 and `@types/node` is `^26.2.0`. `test-gates` § Parity wants the version file to name the Node that Electron bundles.

## Acceptance Criteria

- [ ] **AC1** — `npm test` prints a warning naming both versions when the local Node major differs from `.node-version`; `npm run check:runner` refuses to run in that case.
- [ ] **AC2** — A setup file gives `vi.waitFor`, `vi.waitUntil`, `expect.poll` and Testing Library's async utils a 10 s budget; a counted guard test (more than 25 tries at 50 ms) passes.
- [ ] **AC3** — `testTimeout` and `hookTimeout` are 60 s in `vitest.config.ts`; a guard test fails on a lower value or a per-test timeout below it.
- [ ] **AC4** — After a full run, a margin list names every test over 20 s; the list is written, not a failure.

## Open Questions

- Should the local refusal also apply to `/build`'s `test-story`, or only to the sprint gate?
- If the margin list is long, should it become its own story?
- Should this story move `.node-version` (with `engines.node` and `@types/node`) to the Node major Electron bundles, with a guard that fails when an Electron bump changes it? Until then "the shipped Node" means CI's Node 22, not the product's Node 24. Story 271 pinned 22.22.2; the maintainer's machine runs 26.1.0 and has 22.23.5 under nvm, no 24.x.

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
