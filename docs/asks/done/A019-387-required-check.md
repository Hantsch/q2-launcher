---
id: A019
kind: decide
status: closed
story: 387
sprint: S51
holds: story 387 stays draft
assumed: none
created: 2026-12-13
---

# Story 387: how the engine lane becomes a required check

## Context

Story 387 runs the engine lane on CI for engine changes. A required check that only runs for engine PRs needs either a rollup job or a ruleset exception on GitHub.

## Task

1. **Rollup job**: one always-running job that passes when the engine lane is skipped; no GitHub settings change.
2. **Ruleset exception**: configure the ruleset on GitHub; the maintainer changes repository settings by hand.

## Evidence

none

## Answer

1. Rollup job
