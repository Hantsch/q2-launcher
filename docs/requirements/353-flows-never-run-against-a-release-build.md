---
id: 353
title: Flows never run against a release build
status: draft # draft -> ready -> in-progress -> done
kind: debt # feature | debt — debt counts against the profile's tech-debt-limit
created: 2026-12-09
---

## Requirement

As the maintainer I need every flow-running command to notice when `out/` is a release build without the dev-only modules, so a gate is never red for the build mode it found on disk.

Today ([solution review 2026-12-09](../architecture/2026-12-09-solution-review.md)): in S47's gate 19 of 206 flows failed at `nav-mods` after `npm run build` replaced `out/` (TD-119). `ensureBuild` checks existence and mtime only (`scripts/lib/harness.mjs:99-120`); six commands share it (`ui:flow`, `ui:flows`, `ui:verify`, `ui:shot`, `ui:a11y`, `design:reference`), and four package scripts write a release `out/`.

## Acceptance Criteria

- [ ] **AC1** — After `npm run build`, `npm run ui:flow -- mods-install` rebuilds with `build:dev` (or refuses with a message naming the build mode) instead of failing at `nav-mods`; a harness unit test proves the build-mode check with a seeded release marker.
- [ ] **AC2** — The build mode of `out/` is recorded by the build itself (a marker file or a build-time constant), not inferred from file times.
- [ ] **AC3** — All six commands above go through that one check: a search for another `out/` existence check in `scripts/` returns nothing.
- [ ] **AC4** — TD-119 is removed from `docs/TECH-DEBT.md`.

## Open Questions

- Rebuild silently vs refuse with a message.
- Whether the packaged smoke's release build should write to a separate folder instead.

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
