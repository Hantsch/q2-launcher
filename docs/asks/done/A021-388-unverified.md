---
id: A021
kind: decide
status: closed
story: 388
sprint: S51
holds: story 388 stays draft
assumed: none
created: 2026-12-13
---

# Story 388: engine cache miss without Docker — UNVERIFIED or red

## Context

Once 387 proves the engine on CI, a local verify:release without Docker and without a cached engine could say UNVERIFIED instead of red.

## Task

1. **UNVERIFIED**: the missing prerequisite is named, the run is not red for something CI proves anyway.
2. **Stay red**: a missing Docker keeps verify:release red.

## Evidence

none

## Answer

1. UNVERIFIED
