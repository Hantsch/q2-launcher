---
id: A016
kind: do
status: open
story: none
sprint: S50
holds: nothing
assumed: six core journeys named; e2e-core stays the smoke tier; the gate is not slow
created: 2026-12-13
---

# Solution review 2026-12-13: apply it

## Context

Assumed: the six core journeys (alternative: name others); `e2e-core` stays the 16-flow smoke tier (alternative: the six core flows only). Open: no merge of `dev` into `main` while engine patch 0018 is unproven (alternative: revert 0018 first, A010); install Docker locally vs. prove engine changes on CI (387, a lane-policy change); a tech-debt cleanup sprint (86 against a limit of 10).

## Task

1. Read `docs/architecture/2026-12-13-solution-review.md`.
2. Run `/ai-scrum:setup`, which offers the review's profile diff (`core-journeys`, `ui-acceptance-required: core`).
3. Run `/test-review all` (measure: yes), starting with the runtime-class test files on a real Node 24.
   Expect: the roadmap's `/solution-architect` advice line is gone after the next `/roadmap check`.

## Evidence

docs/architecture/2026-12-13-solution-review.md

## Answer
