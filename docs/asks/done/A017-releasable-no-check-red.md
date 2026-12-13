---
id: A017
kind: do
status: closed
story: none
sprint: S50
holds: nothing
assumed: none
created: 2026-12-13
---

# releasable: NO — npm run check: 4 tests red under Electron's Node

## Context

`npm run verify:release` on the merge of 4e67d1ea into origin/main fe72802d: `npm ci` green, `npm run check` red in `architecture.test.ts`, `unlock/verify.test.ts`, `source-tarball.test.mjs` and `temp-dir.test.ts` — all only under Electron's Node 24, which the check ran on because this machine has Node 22.14 (story 385). `engine:build` and the 21 steps after it did not run; `engine:build` needs Docker.

## Task

1. Install Node 24.22.1 (`nvm install 24.22.1` and `nvm use 24.22.1`, or the installer from nodejs.org).
2. Install Docker Desktop and start it.
3. Run `npm run verify:release` in `C:\dev\Hantsch\q2-launcher`.
   Expect: `verify:release` ends with every host step `passed`, or a red step that is a real failure for the next sprint.

## Evidence

none

## Answer

superseded: phase 4 of S51 ran again
