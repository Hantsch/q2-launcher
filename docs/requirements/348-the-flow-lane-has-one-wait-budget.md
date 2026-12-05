---
id: 348
title: The flow lane has one wait budget and a guard that keeps local ones out
status: draft # draft -> ready -> in-progress -> done
kind: debt # feature | debt — debt counts against the profile's tech-debt-limit
created: 2026-12-05
---

## Requirement

As the maintainer I need the e2e flows to wait on one central, generous budget, so a flow run under four parallel Electron instances fails only for a defect (class: load).

Today ([solution review 2026-12-05](../architecture/2026-12-05-solution-review.md)): 162 of 204 flows set their own wait under 10 s (146 declare `const TIMEOUT_MS = 8_000`); `grep setDefaultTimeout scripts src` finds nothing, so explicit timeouts win everywhere. 55 flows hand-roll `Date.now()+literal` polls and 81 use `sleep(` or `waitForTimeout`; the sleep ratchet matches only `waitForTimeout` (`repo-hygiene.test.mjs:270`). The unit lane got its budget in story 347 (`src/test-support/wait-budget.ts:9`); the flow lane did not. Five flows went flaky across S40–S45.

## Acceptance Criteria

- [ ] **AC1** — `scripts/lib` exports one `FLOW_WAIT_BUDGET_MS` (at least 10 s) and `withApp` sets it as the page default.
- [ ] **AC2** — A scan test fails on a flow-local wait literal below the budget, on `sleep(` or `waitForTimeout` directly before an assertion, and on `Date.now() -` compared with a number; it starts as a shrink-only allowlist and a seeded violation turns it red.
- [ ] **AC3** — `grep -lE "const TIMEOUT_MS *= *8_?000" scripts/flows` returns nothing.
- [ ] **AC4** — `npm run ui:flows -- --parallel=4` is green with no new quarantine entry.

## Open Questions

<Leave empty. Filled during refine (`/refine <id>`) if the requirement is still
unclear. Must be resolved before status goes to `ready`. Inside a sprint these are put to the
user in the clarification round.>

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
