---
id: 352
title: Sprint docs are formatted before the release check sees them
status: draft # draft -> ready -> in-progress -> done
kind: debt # feature | debt — debt counts against the profile's tech-debt-limit
created: 2026-12-09
---

## Requirement

As the maintainer I need what a sprint writes after its regression gate (review, roadmap, tech debt) to be formatted before it is committed, so the release check never needs a fix commit for formatting.

Today ([solution review 2026-12-09](../architecture/2026-12-09-solution-review.md)): `3bdff629`, `08a4426b`, `486d8d52` are `fix from release check` commits that only reformat docs written in phase 3; `format:check` runs in the gate before those docs exist, `core.hooksPath` is unset, `docs/` is not in `.prettierignore`.

## Acceptance Criteria

- [ ] **AC1** — `npm run check:docs` (run in phase 3 before the review commit) fails on a Markdown file under `docs/` that `prettier --check` rejects; a test with a seeded unformatted file proves it.
- [ ] **AC2** — `docs/ROADMAP.md` and `docs/TECH-DEBT.md` are formatted by the same check.
- [ ] **AC3** — `git log --format=%s` over the next sprint shows no `fix from release check` commit that touches only `docs/`.

## Open Questions

- `check:docs` running `prettier --check` vs `--write` vs a pre-commit hook (`.githooks/`, opt-in per clone).
- `.claude/commands/sprint.md` is plugin-managed and not edited here.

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
