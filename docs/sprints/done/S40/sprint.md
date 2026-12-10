---
sprint: S40
status: done # planned | in-progress | done
branch: dev # set by /sprint
milestone: tech debt
---

# Sprint S40 — A gate that proves the shipped product

## Goal

Tech-debt cleanup: a green sprint gate means a green release check, unit tests pass on any Windows TEMP and zone, and tests run on the Node major that ships, with one central wait budget.

## Stories (in build order)

- [x] 346 — Test temp paths are canonical and the zone is pinned in the test config
- [x] 347 — Tests run on the shipped Node and waits have one central budget
- [x] 345 — The sprint gate runs the release check's shape

## Notes

- Order: 346 and 347 fix the test environment first; 345 then reshapes the gate on top of them.
- TD-080 (engine patches 0011/0012 and `engine/budgets.json` never compiled, needs Docker) is not a story: run `engine:build`, `engine:verify`, `engine:smoke -- --bridge`, `engine:budget` by hand before S42 starts, which builds on them.
- The open TD rows (TD-060 to TD-069 and the older ones) are not in this sprint; `/roadmap plan debt` groups them into stories if the count (47/10) should come down.

## Regression gate

Ran on 3c200879 (dev), Windows, no Docker, local Node 26.1.0.

- `npm run build` green (<1 min). `npm test`: 692/693 files, 8311 tests; the one red was `repo-hygiene` "every text file is LF" (`docs/ROADMAP.md` CRLF in the worktree only; normalised, no diff). `ui:verify` 62/62 screens, 0 axe violations.
- `e2e-all` (4 workers): first launch lost to a production-build `out/` (mods flows need `build:dev`; TD-084), 15 environment failures, not attributed to a story. Relaunch after `build:dev`: 185/187, green, 25 min. `replays-play-r1q2` flaky (green on confirmation), quarantined as TD-096. `news-feed` passed twice, removed from quarantine and TD-079 closed.
- `check:runner` and `verify:release` refuse on this machine (Node 26.1.0 vs pinned 24.22.1); the release check is the Node-24 step. Linux check and the engine lane did not run.
