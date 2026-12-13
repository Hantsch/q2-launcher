---
id: A024
kind: do
status: open
story: 387
sprint: S51
holds: nothing
assumed: none
created: 2026-12-13
---

# Prove engine.yml red on a broken patch

## Context

AC4 of story 387 needs an `engine.yml` dispatch run with a seeded broken engine patch; it needs the workflow on GitHub and a sprint never pushes. Locally `npm run engine:build` already exits 1 naming a non-applying patch.

## Task

1. After pushing, add a non-applying `engine/patches/0099-broken.patch` on a throwaway branch and dispatch `engine.yml` there.
2. Note the first runner durations and whether the golden frames reproduce; link the run in story 387's Done section.
3. Optionally list the check `engine` as required on `main`.

Expect: the run is red at the build job and the rollup `engine` fails.

## Evidence

none

## Answer
