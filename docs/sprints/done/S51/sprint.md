---
sprint: S51
status: done # planned | in-progress | done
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

Gate: 8 of 10 min · inside budget · repair 3 min

- Ran on b4afe6c4 (after story 378).
- build: green · 0 min
- test (`npm run check:runner`): red · 5 min — format:check plus 5 test files
- e2e-core (`npm run ui:flows -- --tier=smoke --parallel=4`): green · 3 min
- Repair (one agent, 3 min, runner reruns 1–3):
  - format:check + repo-hygiene LF: fixed · story 382 · `replays-play-mvd2-integrated.mjs` had CRLF in the worktree (git normalises it, no commit)
  - flow-select: fixed in c2da3f6c · story 378 · new `PovControls.tsx` had no `areas.json` row
  - flow-wait-scan: fixed in b5daf1f3 · story 373 · `replays-hud-options.mjs` used literal 10 s waits instead of the flow wait budget constant
  - node-parity: fixed in db7c9724 · story 388 · the doctor preflight had replaced `refuseOnNodeMismatch` in `verify-release.mjs`
  - release wiring: fixed in 0654179d · story 387 · the job-list expectation updated to the new `test-engine` job (387 AC2/D3)
- No quarantine entries, no unexpected pass.
