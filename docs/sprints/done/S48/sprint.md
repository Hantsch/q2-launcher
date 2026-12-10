---
sprint: S48
status: done # planned | in-progress | done
branch: dev # set by /sprint
milestone: tech debt
---

# Sprint S48 — The gate and the release check stop failing for host reasons

## Goal

From the [solution review 2026-12-09](../../../architecture/2026-12-09-solution-review.md): the release check reaches its real steps without Docker when the engine is unchanged, sprint docs are formatted before it, flows notice a release build, and no gate test or flow helper depends on elapsed time or a renamed copy.

## Stories (in build order)

- [x] 352 — Sprint docs are formatted before the release check
- [x] 354 — No gate test asserts elapsed time
- [x] 353 — Flows never run against a release build
- [x] 355 — Flows poll through one shared helper
- [x] 351 — The release check reuses an unchanged engine

## Notes

- All open drafts of the solution review 2026-12-09 (351–355), all `kind: debt`.
- Left out: 307 (blocked on an A/V test demo, TD-104) and 330 (MashedD master has no web target).
- 351 last: it is the largest and touches the release check itself.

## Regression gate

- Ran on `5d36de92`: `npm run build` 0.3 min green; `npm run ui:verify` 2.5 min, 62/62 screens, 0 axe violations; `npm run check:runner` 1.8 min red; `npm run ui:flows -- --parallel=4` 206/206 in 25 min (started on the same commit; the fixes below touched test files only).
- `check:runner` red twice, both attributed by the failing output to the stories that added the files: the test-kit guard (`no test file outside the kit makes its own temp dir`) on `build.test.mjs` (351), `build-mode.test.mjs` and `harness.test.mjs` (353), and `format:check` on `harness.test.mjs`'s own fix. Fixed in `a71c8e45`; the four test files, `format:check`, `lint` and `typecheck` re-run green.
- Quarantine entries written: none (`quarantine.json` is `[]`). No flaky, no pre-existing failures.
