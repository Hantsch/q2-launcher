---
id: A014
kind: decide
status: closed
story: 380
sprint: S50
holds: story 380 is blocked
assumed: none
created: 2026-12-13
---

# Story 380 needs a four-player MVD2 recording on shareware data

## Context

The cycle fix is proven on a new `four-players.mvd2` recorded with native Q2PRO on shareware `demo1`, which is not cached here, and a real-engine failure would be fixed in an engine patch that needs Docker. It also builds on 379's roster, which is blocked (A013). Not started.

## Task

1. **Install Docker and allow the data download, resume**: install Docker Desktop and approve `npm run engine:data` (Quake II shareware data into `%LOCALAPPDATA%\q2l-engine-test`), then `/build 380`; costs one install, one download and a build of about an hour.
2. **Defer to next sprint**: carry 380 into the next sprint with 373, 377 and 382, which wait on the same two things.

## Evidence

docs/requirements/380-next-and-previous-player-visit-every-player.md

## Answer

1. Install Docker and allow the data download, resume
   Carries into S51.
