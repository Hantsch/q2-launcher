---
id: A018
kind: decide
status: closed
story: 386
sprint: S51
holds: story 386 stays draft
assumed: none
created: 2026-12-13
---

# Story 386: where the exact Node pin is enforced

## Context

Story 386 makes the local gate refuse a runtime that is not the pinned Node. Open is whether every gate refuses, or only the gates while plain vitest warns.

## Task

1. **Gates exact, vitest warns**: check:runner and verify:release refuse anything but 24.22.1, plain vitest only warns; keeps quick local runs usable.
2. **Exact everywhere**: every entry point refuses; strictest, but a plain vitest run on another Node stops.

## Evidence

none

## Answer

1. Gates exact, vitest warns
