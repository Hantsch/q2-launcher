---
sprint: S51
status: in-progress # planned | in-progress | done
branch: sprint/S51 # worktree run (maintainer, 2026-12-13): dev is checked out in the main folder; merged into dev at the end
milestone: FB2
---

# Sprint S51 — Finish FB2 on a real engine lane

## Goal

The five FB2 stories S50 left blocked on Docker and the shareware data are finished and proven by
the engine lane on this machine, and the local gate runs on the pinned Node, so a red test there is
a defect again. At the end, `npm run verify:release` is green on the sprint's final commit.

## Stories (in build order)

- [x] 385 — The unit suite runs green on the maintainer's machine
- [x] 386 — The gate refuses a runtime that is not the pinned Node
- [x] 388 — A missing host prerequisite is named before a lane starts
- [x] 387 — An engine change is proven on CI before it can ship
- [x] 373 — The crosshair shows in the integrated player
- [x] 382 — The recorded weapons list shows in the integrated player
- [ ] 377 — Integrated sound is clean and in time (blocked: D5 peak check red, mixer not sample-deterministic → A025)
- [x] 379 — The watch-player picker lists only active players
- [x] 380 — Next and previous player visit every player
- [x] 378 — I switch the MVD2 player in cinema and fullscreen

## Notes

- Scope chosen by the maintainer on 2026-12-13: the blocked S50 stories plus the debt stories
  385–388 from the S50 solution review. Docker Desktop and Node 24.22.1 are installed and the
  shareware data is cached (`%LOCALAPPDATA%\q2l-engine-test`); cards A010–A014 were answered
  "install, resume".
- Build order: the runtime and lane stories first, so every engine story after them is gated on
  the pinned Node and the engine lane. 373 before 382 (both engine patches); 379 before 380 before
  378 (dependency chain).
- 377's unrun D5 code was saved outside the repo during S50
  (`C:/Users/darkp/AppData/Local/Temp/claude/s/550046594319/scratchpad/377-d5-unrun.patch`); if the
  scratchpad was cleared, D5 is rebuilt from the story's plan.
- Deliberately not in scope: the tech-debt cleanup (83 against a limit of 10) — a later
  `/roadmap plan debt`. Ten stories is above the 3–6 guideline; six of them are partly built.

## Regression gate

<!-- Filled by `/sprint` phase 2b: the commands run, minutes taken, result, commit, and a verdict per failure. -->
