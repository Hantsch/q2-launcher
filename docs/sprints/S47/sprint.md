---
sprint: S47
status: in-progress # planned | in-progress | done
branch: dev # set by /sprint
milestone: design baseline C — flow lane (348, 349)
---

# Sprint S47 — The flow lane has one wait budget and no flaky flows

## Goal

From the [solution review 2026-12-05](../architecture/2026-12-05-solution-review.md): the flow lane gets one wait budget with a guard that keeps flow-local waits out, and the quarantined and flaky flows are fixed at their cause, so a red gate means a defect.

## Stories (in build order)

- [x] 348 — The flow lane has one wait budget and a guard that keeps local ones out
- [ ] 349 — The quarantined and recently flaky flows are fixed at their cause

## Notes

- Carry-over from S46: 348 is built but AC4 (narrow flow gate) was unobserved because flow calls were auto-backgrounded at 180 s; 349 was skipped because it needs 348's budget.
- 348 before 349.
- Left out: 307 (blocked on an A/V test demo, TD-104) and 330 (MashedD master has no web target).

## Regression gate

<!-- Filled by `/sprint` phase 2b. -->
