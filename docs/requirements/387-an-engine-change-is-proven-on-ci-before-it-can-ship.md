---
id: 387
title: An engine change is proven on CI before it can ship
status: draft
kind: debt
prototypes: none
created: 2026-12-13
---

## Requirement

Players get the engine that `release.yml` builds; a change to the engine inputs must be proven by the engine lane before a release can publish it, whatever machine the maintainer has.

Today ([solution review 2026-12-13](../architecture/2026-12-13-solution-review.md)): no workflow runs `test:engine` (only `verify-release-plan.mjs:77`, local, behind the Docker-gated `engine:build` at `:34`); `release.yml:146-200` builds the engine on push to `main` and proves only that it starts (`release.yml:377`). WIP patch `engine/patches/0018-*.patch` (`e2e43faa`) is on `dev` unproven.

## Acceptance Criteria

- [ ] **AC1** — `.github/workflows/engine.yml` exists, triggers on `pull_request` into `main` with paths covering `engine/**` and `scripts/engine/**`, builds the engine on ubuntu and runs `npm run test:engine` on windows-latest, every job with `timeout-minutes`.
- [ ] **AC2** — `release.yml` has a job running `npm run test:engine` on the built engine, and the `release` job's `needs` includes it.
- [ ] **AC3** — `scripts/verify-release.test.mjs`'s workflow-coverage test passes with both new `test:engine` run lines covered.
- [ ] **AC4** — A seeded broken engine patch makes the `engine.yml` run red (one dispatch run, linked in the Done section).

## Open Questions

- Goldens were recorded on a local SwiftShader run; if they do not reproduce on the runner: re-record on the runner, or run a smoke subset in CI (tech lead).
- Required check for engine PRs only: a rollup job or a ruleset exception.
- Lane-table change in `CLAUDE.md` needs the maintainer's sign-off.

## Decisions (Sprint)

<Leave empty. Filled by `/sprint`'s clarification round and by `/refine <id>` when it runs
inside a sprint: one line per decision the user made, with the answer and why. Outside a
sprint only the answer of a card lands here.>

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
  specific machine, a paid external service>. Becomes a card for the user and goes into the
  sprint review; blocks nothing.>

## Done

<Leave empty. Filled by `/build <id>` after implementation:

- Short summary (2–5 lines): what was done.
- `Change type: feat | fix | perf | refactor | test | docs | build | ci | chore` — decides the release bump.
- Commit message (1–2 lines, keywords are enough).
- Verification: build/test/lint result + review outcome; open points/blockers, if any.>
