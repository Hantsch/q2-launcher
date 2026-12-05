---
id: 350
title: One full flow run per machine at a time
status: draft # draft -> ready -> in-progress -> done
kind: debt # feature | debt — debt counts against the profile's tech-debt-limit
created: 2026-12-05
---

## Requirement

As the maintainer I need a second heavy run to wait for the first, so an overlapping run cannot turn a green gate red.

Today ([solution review 2026-12-05](../architecture/2026-12-05-solution-review.md)): `scripts/flows-all.mjs` has no lock (no `lock` hit). Gate durations were 28, 22, 30 and 29 min in S41, S42, S44, S45 but 82 min in S43; S45's review records `verify:linux` started during the gate. `test-gates` (Load) requires one full run per machine with a lock that frees itself.

## Acceptance Criteria

- [ ] **AC1** — A full `npm run ui:flows` and `npm run verify:release` take one machine-wide lock; a second run waits and says so.
- [ ] **AC2** — A lock whose holder died frees itself (heartbeat, not pid); a unit test seeds a stale lock and sees it taken.
- [ ] **AC3** — Two overlapping full runs serialise: a test starts two and sees the second wait.

## Open Questions

<Leave empty. Filled during refine (`/refine <id>`) if the requirement is still
unclear. Must be resolved before status goes to `ready`. Inside a sprint these are put to the
user in the clarification round.>

- Whether `verify:linux` takes the same lock.

## Decisions (Sprint)

<Leave empty. Filled by `/sprint`'s clarification round and by `/refine <id>` when it runs
inside a sprint: one line per decision the user made, with the answer and why. Empty outside
a sprint.>

## Plan

<Leave empty. Filled by `/refine <id>`: a short, precise overview — max. ~50 lines.
Concrete steps, affected files, order. No essay.>

## Deliverables

<Leave empty. Filled by `/refine <id>`: small pieces, each with its own acceptance
(scrum-like) and the files it touches.>

- [ ] D1 — <smallest useful, individually acceptable result; names the files it touches>

## Model Hints

<Agent tier per deliverable. Default is the cheap tier; "Review: → default".>

## Acceptance Tests

<Leave empty. Filled by `/refine <id>`: one line per acceptance criterion, naming the automated test that proves it.>

## Done

<Leave empty. Filled by `/build <id>` after implementation.>
