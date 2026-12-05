---
id: 349
title: The quarantined and recently flaky flows are fixed at their cause
status: draft # draft -> ready -> in-progress -> done
kind: debt # feature | debt — debt counts against the profile's tech-debt-limit
created: 2026-12-05
---

## Requirement

As the maintainer I need the flows in the quarantine fixed rather than re-run until green, so a red gate means a defect. Builds on story 348's budget.

Today ([solution review 2026-12-05](../architecture/2026-12-05-solution-review.md)): `quarantine.json` holds `news-feed` (exact request-set window, `news-feed.mjs:281,290,364`) and `replays-demo-file-actions` (`waitForTimeout(200)` then assert, `:76,:118`); `replays-timeline-burst` asserts wall-clock time (`:78`, `clicksTook > 300`). The in-runner confirmation pass (`scripts/lib/flow-gate.mjs:245`) turned five flaky reds into exit 0 (TD-097, 098, 113, 118).

## Acceptance Criteria

- [ ] **AC1** — `scripts/flows/quarantine.json` is `[]`.
- [ ] **AC2** — `news-feed` asserts only the requests it caused, not the full request set of the window.
- [ ] **AC3** — `replays-demo-file-actions` waits on the reveal signal, not a sleep; `replays-timeline-burst` has no elapsed-time assertion.
- [ ] **AC4** — Each of the three flows passes 10 times under `npm run ui:flows -- <flow> --repeat=10`.

## Open Questions

<Leave empty. Filled during refine (`/refine <id>`) if the requirement is still
unclear. Must be resolved before status goes to `ready`. Inside a sprint these are put to the
user in the clarification round.>

- Whether a flow that passes only on the confirmation pass may still exit 0: the `test-gates` skill is silent, and its rule 9 allows a re-run only to classify.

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
