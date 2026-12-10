---
sprint: S46
status: done # planned | in-progress | done
branch: dev # set by /sprint
milestone: design baseline C — interaction polish
---

# Sprint S46 — Dialogs, controls and rows are calm and safe; the flow lane stops flaking

## Goal

From the 2026-12-02 design review baseline: destructive confirms focus Cancel, choice dialogs use the choice card, the segmented control stops competing with the primary action, and cvar and bind rows are calm. From the [solution review 2026-12-05](../../../architecture/2026-12-05-solution-review.md): the flow lane gets one wait budget, a machine lock and no quarantined flows.

## Stories (in build order)

- [x] 338 — Destructive confirms focus Cancel
- [ ] 348 — The flow lane has one wait budget and a guard that keeps local ones out (blocked: AC4 narrow flow gate not observable — flow calls auto-backgrounded at 180 s)
- [ ] 349 — The quarantined and recently flaky flows are fixed at their cause (skipped: depends on blocked 348)
- [x] 350 — One full flow run per machine at a time
- [x] 342 — Choice dialogs use the choice card
- [x] 339 — The segmented control stops competing with the primary action
- [x] 340 — Cvar and bind rows are calm

## Notes

- Depends on S41 (small kit sizes 335, tokens 344).
- Source: [design review 2026-12-02](../../../design/reviews/2026-12-02-baseline.md), [solution review 2026-12-05](../../../architecture/2026-12-05-solution-review.md).
- 338 first: a safety fix (focus on the destructive default).
- 348 before 349 (349 needs the budget); 348–350 come before the design stories 342, 339 and 340 so their gates run on the repaired flow lane.
- Left out: 307 (blocked on an A/V test demo, TD-104) and 330 (MashedD master has no web target).

## Regression gate

- Ran on `8a58cbb1`: `npm run check:runner` (build, audit, typecheck, lint, unit tests, format) 3 min — format red on two story docs (340, 342), fixed in `8a58cbb1`; `npm run ui:flows -- --parallel=4` 203/206 in 27 min (28 min wall incl. confirmation).
- `custom-action-row`: red after the confirmation pass, story 340 (controls action rows moved into the row menu) — flow updated, fixed in `fadffcf5`, green alone (the fix agent's narrow re-run is the confirmation; no second full run).
- Two other flows red in the first pass cleared on confirmation; the in-runner confirmation pass still hides them (story 349, not built).
- Unexpected pass twice: `news-feed`, `replays-demo-file-actions` — left in `quarantine.json`; story 349 removes them.
- Quarantine entries written: none.
