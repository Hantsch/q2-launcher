---
sprint: S48
status: in-progress # planned | in-progress | done
branch: dev # set by /sprint
milestone: tech debt
---

# Sprint S48 — The gate and the release check stop failing for host reasons

## Goal

From the [solution review 2026-12-09](../../architecture/2026-12-09-solution-review.md): the release check reaches its real steps without Docker when the engine is unchanged, sprint docs are formatted before it, flows notice a release build, and no gate test or flow helper depends on elapsed time or a renamed copy.

## Stories (in build order)

- [ ] 352 — Sprint docs are formatted before the release check
- [ ] 354 — No gate test asserts elapsed time
- [ ] 353 — Flows never run against a release build
- [ ] 355 — Flows poll through one shared helper
- [ ] 351 — The release check reuses an unchanged engine

## Notes

- All open drafts of the solution review 2026-12-09 (351–355), all `kind: debt`.
- Left out: 307 (blocked on an A/V test demo, TD-104) and 330 (MashedD master has no web target).
- 351 last: it is the largest and touches the release check itself.

## Regression gate

<!-- Filled by `/sprint` phase 2b. -->
