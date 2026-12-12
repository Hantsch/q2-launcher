---
id: A002
kind: decide
status: closed
story: 371
sprint: S50
holds: story 371 stays draft
assumed: none
created: 2026-12-12
---

# Remove the engine-mode code or only the UI?

## Context

371: demos play only in the integrated player; the engine/integrated switch disappears.

## Task

1. **Remove UI and persisted choice, dead code where cheap**: no visible engine mode, small diff.
2. **Remove the whole engine-playback path**: less code to maintain, bigger and riskier story.

## Evidence

none

## Answer

1. Remove UI and persisted choice, dead code where cheap
