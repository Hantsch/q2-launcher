---
id: A013
kind: decide
status: closed
story: 379
sprint: S50
holds: story 379 is blocked
assumed: none
created: 2026-12-13
---

# Story 379 needs an engine rebuild and a new MVD2 recording

## Context

The roster fix is a new engine patch (0019, `MVD_IsActivePlayer`) that only `npm run engine:build` can build, and Docker is not installed. Its proof needs a new MVD2 recording on shareware `demo1`, which is not cached here. Nothing was built.

## Task

1. **Install Docker and allow the data download, resume**: install Docker Desktop and approve `npm run engine:data` (Quake II shareware data into `%LOCALAPPDATA%\q2l-engine-test`), then `/build 379`; costs one install, one download and a build of about an hour.
2. **Defer to next sprint**: carry 379 into the next sprint with 373, 377 and 382, which wait on the same two things.

## Evidence

docs/requirements/379-the-watch-player-picker-lists-only-active-players.md

## Answer

1. Install Docker and allow the data download, resume
   Carries into S51.
