---
id: 386
title: The gate refuses a runtime that is not the pinned Node
status: draft
kind: debt
prototypes: none
created: 2026-12-13
---

## Requirement

The maintainer needs the local gate to answer like CI: a red test there is a defect, never "environmental". Today a runtime that only looks like the pin is accepted, so reds get waved through.

Today ([solution review 2026-12-13](../architecture/2026-12-13-solution-review.md)): `scripts/lib/node-parity.mjs:8-16` compares only the major of `process.versions.node`; Electron run as Node reports 24.22.1 and passes `refuseOnNodeMismatch` (`check-runner.mjs:25`) and `warnOnNodeMismatch` (`vitest.config.ts:12`). S50 ran `check:runner` that way and accepted four reds as environmental (`docs/sprints/done/S50/sprint.md`); S48 and S49 each fixed a test or release step after the gate.

## Acceptance Criteria

- [ ] **AC1** — `nodeParity` reports not-ok when `process.versions.electron` is set; a unit test in `scripts/lib/node-parity.test.mjs` pins it.
- [ ] **AC2** — On a gate (`check:runner`), the comparison is against the exact `.node-version`, not the major; a unit test fails on a seeded patch-level mismatch.
- [ ] **AC3** — The refusal message names how to get the pinned Node (nvm, fnm or volta) and exits non-zero; a unit test asserts both.
- [ ] **AC4** — A search for a PATH shim or `ELECTRON_RUN_AS_NODE` in `scripts/` and `docs/` outside this guard and its test returns nothing.

## Open Questions

- Exact version on every gate, or exact on `check:runner` and major-only (warn) in plain `vitest`?
- If the two `%TEMP%` tests stay red on real Node 24, they are a path-class finding of their own, not part of this story.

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
