---
id: A010
kind: decide
status: closed
story: 373
sprint: S50
holds: story 373 is blocked
assumed: none
created: 2026-12-13
---

# Story 373 needs Docker for the engine lane

## Context

The crosshair fix is an engine patch (0018), written and checked with `git apply --check`, but only the engine lane (`npm run engine:build`, `npm run test:engine`) proves AC1/AC2, and Docker is not installed on this machine. D2 and D3 build on that proof and were not started.

## Task

1. **Install Docker, resume**: install Docker Desktop, then `/build 373` finishes D1's acceptance, D2 and D3; costs one install and about an hour of build.
2. **Defer to next sprint**: keep the patch on `dev` as WIP and carry 373 into the next sprint; the crosshair stays missing in this release.
3. **Drop the patch**: revert patch 0018 and re-refine 373 later; nothing half-done stays on `dev`.

## Evidence

docs/requirements/373-the-crosshair-shows-in-the-integrated-player.md

## Answer

1. Install Docker, resume
   User installs Docker Desktop and Node 24.22.1 (2026-12-13); 373 carries into S51.
