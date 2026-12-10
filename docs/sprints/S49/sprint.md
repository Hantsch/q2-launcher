---
sprint: S49
status: in-progress # planned | in-progress | done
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
- [ ] 363 — A demo plays in integrated mode on an r1q2 installation
- [ ] 356 — Moving demos to a picked folder starts in the installation
- [ ] 364 — I join a server by typing its address
- [ ] 365 — I set launch parameters per installation
- [ ] 366 — I filter servers whose mod is unknown
- [ ] 367 — I see players' q2stats ratings and open their stats

## Notes

- All 13 open drafts, planned without a clarify round: the open questions of 356, 357, 359, 360, 364, 365 and 367 were answered with defaults, recorded under each story's Decisions.
- Build order: player controls first (small, same files), then comments, POV and r1q2 playback, then the demo move dialog, then the server browser; 367 last, the largest and the only one that talks to a third party.
- Left out: 307 (blocked on an A/V test demo, TD-104) and 330 (MashedD master has no web target).
- The sprint ends with a release.

## Regression gate

<!-- Filled by `/sprint` phase 2b: the commands run, minutes taken, result, commit, and a verdict per failure. -->
