# Sprint S49 — Review

## Overview

Goal: the user feedback of 2026-12-10 — demo controls, comments, POV, r1q2 integrated playback, and the server browser. All 13 stories are done, planned without a clarify round (open questions were answered with recorded defaults); the regression gate is green after two fixes.

| Story                                                                                                                                                            | Status | Commit     |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | ---------- |
| [368 — The stop button sits next to play/pause, in red](../../../requirements/done/368-the-stop-button-sits-next-to-play-pause-in-red.md)                        | done   | `8660566b` |
| [362 — The play/pause button shows what it will do](../../../requirements/done/362-the-play-pause-button-shows-what-it-will-do.md)                               | done   | `2bab55f8` |
| [361 — A paused demo is silent](../../../requirements/done/361-a-paused-demo-is-silent.md)                                                                       | done   | `74ea1ab6` |
| [358 — Adding a comment to a paused demo keeps it paused](../../../requirements/done/358-adding-a-comment-to-a-paused-demo-keeps-it-paused.md)                   | done   | `80ae915a` |
| [360 — I correct a comment's time](../../../requirements/done/360-i-correct-a-comments-time.md)                                                                  | done   | `a4bc2ada` |
| [359 — I see, add and edit comments in cinema mode](../../../requirements/done/359-i-see-add-and-edit-comments-in-cinema-mode.md)                                | done   | `6be1f68b` |
| [357 — I switch the POV of an MVD2 demo with a key or a button](../../../requirements/done/357-i-switch-the-pov-of-an-mvd2-demo-with-a-key-or-a-button.md)       | done   | `e07cacd5` |
| [363 — A demo plays in integrated mode on an r1q2 installation](../../../requirements/done/363-a-demo-plays-in-integrated-mode-on-an-r1q2-installation.md)       | done   | `a43d1966` |
| [356 — Moving demos to a picked folder starts in the installation](../../../requirements/done/356-moving-demos-to-a-picked-folder-starts-in-the-installation.md) | done   | `371d32e1` |
| [364 — I join a server by typing its address](../../../requirements/done/364-i-join-a-server-by-typing-its-address.md)                                           | done   | `f85a9e19` |
| [365 — I set launch parameters per installation](../../../requirements/done/365-i-set-launch-parameters-per-installation.md)                                     | done   | `d032ff91` |
| [366 — I filter servers whose mod is unknown](../../../requirements/done/366-i-filter-servers-whose-mod-is-unknown.md)                                           | done   | `5e843bf2` |
| [367 — I see players' q2stats ratings and open their stats](../../../requirements/done/367-i-see-players-q2stats-ratings-and-open-their-stats.md)                | done   | `fd5843e8` |

## Implemented stories

- 368, 362: Stop sits next to play/pause in red; play/pause shows Play when paused or finished (strip and cinema share one rule).
- 361, 358: a paused demo is silent (`stopsound` on the paused edge); Add comment sends the idempotent pause instead of a toggle.
- 360, 359: a comment's time is typed and corrected; cinema mode shows marks and adds, edits and deletes comments in a popup (new `sidecarChanged` event keeps both windows in step).
- 357, 363: `[` / `]` and buttons switch the MVD2 POV; integrated playback serves `baseq2` loose folders and every pack and refuses a missing map by name.
- 356: the move dialog's folder picker starts in the active installation's folder.
- 364, 365, 366, 367: join by typed address; launch parameters per installation (demos excluded); Unknown in the Mod filter; q2stats ratings in the player list with a setting to turn the lookup off.

## Findings & decisions

- **Open questions** of 356, 357, 359, 360, 364, 365 and 367 were answered with defaults, not by the user: see each story's Decisions. Worth a glance: 357 (launcher-only keys, integrated mode only), 365 (parameters not applied to demo playback), 367 (ratings per player with a 5-minute cache, setting default on).
- **361 narrowed:** a pure-R1Q2 session (no Q2PRO in the installation) has no control channel, so a paused demo there cannot be silenced; it stays manual residue and needs the roadmap item "R1Q2 demo pause/speed via a control channel". 362 reads AC4 the same way.
- **367:** the first review round failed on a real bug (q2stats answers `rank_player` wrapped in `{status, ranking}`, not bare); fixed and pinned by the stub and tests.
- **Environment:** a Bash call ends after about 180 s here, so the profile's `e2e-story-slices: 2` could not run in one call; build agents ran 8 slices (`--shard=k/8`). The profile is the user's to change.
- **Gate fixes** (not story regressions): the planning commit's demo fixtures broke `test-demos.test.ts`; 356 pushed `replays/index.test.ts` over the 1,500-line cap (split into `index.move-pick.test.ts`); `mods-remove` raced the mod removal's folder prune.
- **Unfixed review findings** are in [TECH-DEBT.md](../../../TECH-DEBT.md): TD-121 (native-fullscreen pause not silenced) to TD-126.
- **Module docs:** every story touching a module updated its `docs/systems/` doc except 363, which moved the pack lookup out of `mods/map-presence.ts` without touching `mods-module.md` (TD-127).

## Blocked / open

None. Open for the user: the manual residue below, and the 361 narrowing.

## Regression gate

Ran on `fd5843e8`: build green; `check:runner` red on three non-story items, fixed in `4abecb36`; `ui:verify` green (62/62, 0 critical/serious axe); `ui:flows --parallel=4` 211/212 in 24 min, `mods-remove` flaky and fixed at its cause. Nothing quarantined. The Linux advisory lane was not run (Docker not reachable from WSL). Detail: [sprint.md](sprint.md#regression-gate).

## Acceptance

Every criterion maps to a unit, component or flow test, listed in each story's `## Acceptance Tests`. Criteria covered below the real surface: 358 AC4's r1q2 half is argued, not tested; 359's zip-demo case (sidecar store answers `none`) is unit-tested, the flow asserts only the disabled button and its reason.

Manual residue ([testplan](testplan.md)): 356 the native folder dialog opening in the folder; 359 typing into the comment field over a real Q2PRO game; 361 hearing the sound stop on a real Q2PRO or r1q2 binary, and the pure-R1Q2 case; 362 a real engine in place of the stub; 363 the third-party repro demos on a real r1q2/Q2PRO.

## Tier record

| Story     | Ds  | hard Ds | review  | review cycles | agents | build min |
| --------- | --- | ------- | ------- | ------------- | ------ | --------- |
| 368       | 1   | 0       | default | 0             | 4      | 35        |
| 362       | 2   | 0       | default | 1             | 8      | 73        |
| 361       | 3   | 0       | default | 1             | 5      | 33        |
| 358       | 4   | 0       | default | 1             | 6      | 54        |
| 360       | 4   | 1       | default | 1             | 7      | 47        |
| 359       | 9   | 1       | default | 1             | 12     | 84        |
| 357       | 3   | 0       | default | 1             | 7      | 40        |
| 363       | 4   | 1       | default | 1             | 8      | 76        |
| 356       | 2   | 0       | default | 1             | 5      | 15        |
| 364       | 7   | 0       | default | 1             | 10     | 56        |
| 365       | 6   | 0       | default | 1             | 10     | 123       |
| 366       | 3   | 0       | default | 1             | 5      | 22        |
| 367       | 8   | 1       | default | 1             | 12     | 92        |
| **Total** | 56  | 4       | default | 12            | 99     | 750       |

No second-stage review ran; every story used the default review. Hard Ds: 4 of 56. The default review found real defects in 11 of 13 stories (367's was a wrong API shape), all fixed in one cycle.
