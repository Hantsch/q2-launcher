---
id: A011
kind: decide
status: closed
story: 382
sprint: S50
holds: story 382 is blocked
assumed: none
created: 2026-12-13
---

# Story 382: the weapons list does not render, the fix needs Docker

## Context

The new engine-lane case `weapons-list` (`Q2L_SPIKE_Q2DIR=D:/q2chrix npm run test:engine -- --only weapons-list`) is red on the dm2 and the MVD2 demo: no weapon icon is drawn in the list slot. The fix (D2) is an engine change and needs `npm run engine:build`, which needs Docker, and the prebuilt engine in `resources/engine/` may predate the current patches.

## Task

1. **Install Docker, resume**: install Docker Desktop, rebuild the engine, confirm the red on a fresh build, then `/build 382` does D2; costs one install and a hard-tier engine change.
2. **Defer to next sprint**: keep the test case on `dev` and carry 382 into the next sprint together with 373.
3. **Drop the story**: remove the weapons list from scope; the opt-in test case stays as a probe.

## Evidence

docs/requirements/382-i-can-show-the-weapon-in-the-integrated-player.md

## Answer

1. Install Docker, resume
   Carries into S51.
