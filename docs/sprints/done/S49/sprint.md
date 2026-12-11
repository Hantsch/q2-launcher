---
sprint: S49
status: done # planned | in-progress | done
branch: dev # set by /sprint
milestone: Demo player and server browser feedback
---

# Sprint S49 — Feedback 2026-12-10: demo controls, comments, POV, servers

## Goal

The user feedback of 2026-12-10 is in: the demo player's controls and comments behave (play/pause, stop, silent pause, comments while paused, correctable comment time, cinema comments), MVD2 POV switches with a key, r1q2 installations play demos integrated, and the server browser joins by address, filters unknown mods and shows q2stats ratings.

## Stories (in build order)

- [x] 368 — The stop button sits next to play/pause, in red
- [x] 362 — The play/pause button shows what it will do
- [x] 361 — A paused demo is silent
- [x] 358 — Adding a comment to a paused demo keeps it paused
- [x] 360 — I correct a comment's time
- [x] 359 — I see, add and edit comments in cinema mode
- [x] 357 — I switch the POV of an MVD2 demo with a key or a button
- [x] 363 — A demo plays in integrated mode on an r1q2 installation
- [x] 356 — Moving demos to a picked folder starts in the installation
- [x] 364 — I join a server by typing its address
- [x] 365 — I set launch parameters per installation
- [x] 366 — I filter servers whose mod is unknown
- [x] 367 — I see players' q2stats ratings and open their stats

## Notes

- All 13 open drafts, planned without a clarify round: the open questions of 356, 357, 359, 360, 364, 365 and 367 were answered with defaults, recorded under each story's Decisions.
- Build order: player controls first (small, same files), then comments, POV and r1q2 playback, then the demo move dialog, then the server browser; 367 last, the largest and the only one that talks to a third party.
- Left out: 307 (blocked on an A/V test demo, TD-104) and 330 (MashedD master has no web target).
- The sprint ends with a release.

## Regression gate

- Ran on `fd5843e8`: `npm run build` 0.1 min green; `npm run check:runner` 1.3 min red; `npm run ui:verify` 2.2 min green (62/62 screens, axe 0 critical/serious, 1 moderate on `config-conflict-dialog@940x620`); `npm run ui:flows -- --parallel=4` 24 min, 211/212, `mods-remove` failed under load and passed on its confirmation run.
- `check:runner` red on three items: `ROADMAP.md` prettier (the planning row), the 1,500-line test cap on `replays/index.test.ts` (grown by 356) and `tests/engine/demos/test-demos.test.ts` expecting map `demo1` for every demo (the planning commit's fixtures). Fixed in `4abecb36`; `check:runner` green afterwards (752 files, 8931 tests).
- `mods-remove`: flow raced the mod removal's second stage (folder prune); fixed at its cause in `4abecb36` (3/3 solo runs). Not a regression of this sprint, nothing quarantined (`quarantine.json` stays `[]`).
- Linux advisory lane not run: Docker is not reachable from this WSL session.
