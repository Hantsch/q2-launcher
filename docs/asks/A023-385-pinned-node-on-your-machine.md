---
id: A023
kind: look
status: open
story: 385
sprint: S51
holds: nothing
assumed: none
created: 2026-12-13
---

# Does the unit suite run green on your machine?

## Context

Story 385 AC1 is a fact about one host: which Node is installed there. The build ran the gate on Node 24.22.1 on the sprint machine and recorded it; only you can confirm it on yours.

## Task

1. Run `node --version` in a plain terminal and check it prints v24.22.1.
2. Run `npm run check:runner` without any PATH shim.

Expect: all five steps pass, including the four files named in story 385.

## Evidence

none

## Answer
