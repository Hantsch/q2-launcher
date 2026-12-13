---
id: A012
kind: decide
status: closed
story: 377
sprint: S50
holds: story 377 is blocked
assumed: none
created: 2026-12-13
---

# Story 377 needs the shareware data for the engine audio check

## Context

D1-D4 (limiter, seek flush, latency) are built and green in unit tests and the `replays-play-integrated` flow. D5, the engine-lane check on the real mixer, needs `maps/demo1.bsp` from the Quake II shareware data, which is not cached here; `npm run engine:data` downloads it. The unrun D5 code is saved at `C:/Users/darkp/AppData/Local/Temp/claude/s/550046594319/scratchpad/377-d5-unrun.patch`.

## Task

1. **Allow the download, resume**: approve `npm run engine:data` (downloads the shareware data into `%LOCALAPPDATA%\q2l-engine-test`), then `/build 377` redoes D5, verify, review and Done.
2. **Defer to next sprint**: keep D1-D4 on `dev` and carry D5 into the next sprint.

## Evidence

docs/requirements/377-integrated-sound-is-clean-and-in-time.md

## Answer

1. Allow the download, resume
   engine:data approved 2026-12-13; D5 carries into S51.
