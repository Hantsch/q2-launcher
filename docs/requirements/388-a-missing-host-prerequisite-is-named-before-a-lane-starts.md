---
id: 388
title: A missing host prerequisite is named before a lane starts
status: draft
kind: debt
prototypes: none
created: 2026-12-13
---

## Requirement

The maintainer needs to know before a sprint or a release check starts which lanes this machine can run, so stories are not blocked halfway and a release check does not fail on its tenth minute for a reason outside the code.

Today ([solution review 2026-12-13](../architecture/2026-12-13-solution-review.md)): S50 found missing Docker and shareware data while building and blocked five stories (A010–A014); S45–S47 release checks ended NO on Docker. `build.mjs:79` checks `docker info` only after a cache miss; `engine:data` needs a download nobody approved in advance.

## Acceptance Criteria

- [ ] **AC1** — `npm run doctor` exists and prints one line per prerequisite: Node equals `.node-version`, Docker daemon reachable, shareware data cached, engine cache hit for the current engine inputs.
- [ ] **AC2** — It exits non-zero when a prerequisite of `verify:release` is missing; a unit test with faked probes covers each prerequisite.
- [ ] **AC3** — `verify:release` runs it first and, on a missing prerequisite, stops within 30 s naming it, before `npm ci`; a test on the plan (`verify-release-plan.mjs`) pins the order.
- [ ] **AC4** — It changes nothing on disk and downloads nothing (a test asserts no write outside the OS temp dir).

## Open Questions

- Once story 387 proves the engine on CI, should a local engine-cache miss without Docker make `verify:release` say UNVERIFIED instead of red?
- Whether `/sprint` planning should run `npm run doctor` is a profile/plugin question for the user.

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
