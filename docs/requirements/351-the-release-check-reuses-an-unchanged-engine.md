---
id: 351
title: The release check reuses an unchanged engine instead of needing Docker
status: draft # draft -> ready -> in-progress -> done
kind: debt # feature | debt — debt counts against the profile's tech-debt-limit
created: 2026-12-09
---

## Requirement

As the maintainer I need the sprint-end release check to reach its real steps (unit, UI, flows, packaged smoke, dry run) whenever the engine has not changed, so "the sprint ends releasable" is checked instead of stopped by a host prerequisite.

Today ([solution review 2026-12-09](../architecture/2026-12-09-solution-review.md)): S45, S46 and S47 ended `releasable: NO — engine:build: Docker Desktop not running` (`.git/ai-scrum/trail.md`); `engine:build` is a `gate: true` step (`scripts/lib/verify-release-plan.mjs:34`), so 20 of 23 steps never ran (`.verify-release/last-run.json`). Engine inputs unchanged since 2026-12-04; nothing is reused (`build.sh:53`, `scripts/lib/snapshot.mjs:47`). `release.yml:175`'s cache key omits `engine/patches/**` and `engine/cross/**` (TD-115).

## Acceptance Criteria

- [ ] **AC1** — `npm run engine:build` with Docker stopped and a cache entry whose key matches every engine input (engine/UPSTREAM, engine/patches/**, engine/docker/**, engine/cross/**, the build scripts) restores the artefact and exits 0; a unit test proves it with a faked docker that is never called.
- [ ] **AC2** — A change to any single one of those inputs changes the key: a unit test per input class.
- [ ] **AC3** — On a key miss with Docker unreachable, `engine:build` exits non-zero with a message naming Docker (a `docker info` preflight), and `verify:release` stays red; a unit test proves the miss is never a skip.
- [ ] **AC4** — The restored artefact passes `assert-artifacts` inside the `verify:release` snapshot.
- [ ] **AC5** — `release.yml`'s `.engine-build` cache key includes `engine/patches/**` and `engine/cross/**`; a workflow guard test fails without them.

## Open Questions

- Where the cache lives (outside the repo, per machine) and how it is pruned.
- Whether the key is derived from `SOURCE.txt`'s fields (`build.mjs:128-137`) or hashed directly from the files.
- Alternative left open: a `docker info` preflight alone, if engine inputs turn out to change in most sprints.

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
