# Sprint S39 — Review

## Overview

Goal: in integrated mode every demo control reacts within one frame, with sound, through one player API that engine mode also runs behind; export of a demo range to MP4 (video only) from integrated mode.

| Story                                                                                                        | Status                   | Commit   |
| ------------------------------------------------------------------------------------------------------------ | ------------------------ | -------- |
| [329](../../../requirements/done/329-the-s38-integrated-player-findings-are-closed.md) S38 findings closed   | done                     | f173fbd3 |
| [294](../../../requirements/done/294-the-engine-exposes-commands-and-state-to-js.md) engine bridge           | done                     | b6133df6 |
| [292](../../../requirements/done/292-one-player-api-for-both-playback-modes.md) player API                   | done                     | 34c72df5 |
| [295](../../../requirements/done/295-engine-mode-playback-runs-behind-the-player-api.md) engine-mode adapter | done                     | 97920bbb |
| [296](../../../requirements/done/296-integrated-playback-runs-behind-the-player-api.md) integrated adapter   | done                     | 8c2bd3e8 |
| [293](../../../requirements/done/293-integrated-playback-has-sound.md) integrated sound                      | done                     | 4170acfc |
| [297](../../../requirements/done/297-the-timeline-steers-both-modes.md) timeline steers both modes           | done                     | 9da6d558 |
| [298](../../../requirements/done/298-the-engine-ships-optimized-within-budgets.md) optimized engine, budgets | done (engine lane unrun) | af4cbcda |
| [300](../../../requirements/done/300-the-engine-renders-frame-by-frame-in-step-mode.md) step mode            | done (engine lane unrun) | 83fd72f9 |
| [301](../../../requirements/done/301-exports-render-at-their-own-resolution.md) export resolution            | done (engine lane unrun) | 8c000884 |
| [299](../../../requirements/done/299-exports-stream-to-a-picked-file.md) export sink                         | done                     | 813e2bf8 |
| [302](../../../requirements/done/302-video-encoding-picks-the-best-encoder.md) encoder choice                | done                     | d46b2d7b |
| [303](../../../requirements/done/303-i-export-a-demo-range-as-video.md) export a range as video              | done                     | 8a8693f3 |

## Implemented stories

- **329:** exported loop control, Play after a lost GL context, identity-pinned game data, test gaps; eight TECH-DEBT rows removed. Mouse-look dropped (user).
- **294 / 296 / 292 / 295:** engine bridge (`q2l_*`, state struct), shared `DemoPlayer` contract, one adapter per mode.
- **293:** AudioWorklet sound for integrated playback, volume as gain, level persisted via `integrated.volumeRemember`.
- **297:** the timeline runs on the player API in both modes; step buttons; capability-driven strip.
- **298 / 300 / 301:** debug build switch and `engine:budget`; frame-by-frame capture (patch 0012), export-size buffer and HUD scale.
- **299 / 302 / 303:** streaming sink (`.part` + rename), H.264 encoder choice (mediabunny), export dialog with range, progress and cancel.

## Findings & decisions

- **No Docker on this machine:** the C in patches 0011/0012 was never compiled and `engine:build`/`verify`/`smoke`/`budget` never ran, so the engine-lane ACs of 294, 298, 300 and 301 are unticked and `engine/budgets.json` holds no measured values. Tracked as TD-080 — this is the sprint's main open risk; run those commands before relying on integrated mode or export on the real engine.
- User decisions: no mouse-look; export default 1080p60, HUD off; reference PC for budgets is this dev machine.
- Build order was changed in refine: 299 before 302 (302's flow needs 299's sink).
- Hard review found real flaws twice: 329 (swap after handle verification), 300 (lerp phase carried over between captures).
- Gate catches: 303 used a legacy `eslint-disable` directive and left CRLF worktree files; a stale dev build lost the first `e2e-all` launch (environment, not a result).
- Unfixed review findings: [TD-079 to TD-084](../../../TECH-DEBT.md). `news-feed` is quarantined as flaky.
- Systems doc: every story touching `modules/replays` updated `docs/systems/replays-module.md` (shortened to 110 lines to stay under the 150 cap).
- Changelog: the in-launcher playback entry now says "with sound"; "Export a demo or a part of it as MP4 video" added under Unreleased. Nothing added late.
- Progress-trail timestamps were monotonic and shell-produced.

## Blocked / open

No blocked stories. Open: the engine lane above (TD-080).

## Regression gate

See `sprint.md`: build, `npm test` (2 reds from 303, fixed in 07d03c10), `ui:verify` (62 screens, 0 critical axe) and `e2e-all` 186/187 (one flaky, quarantined). Nothing red remains.

## Acceptance

Criteria were proven by the tests named in each story's Done section. Not proven (manual residue / engine lane, see [testplan](testplan.md)): 294 AC1, AC3–AC14; 298 AC1, 2, 4, 5, 6; 300 AC1–3, AC9; 301 AC1, 2, 5 bands, 6, 7, 10 — all need a compiled engine. Criteria covered a level below the real surface: AC1–AC3 of 300 and 301's engine checks are pinned by patch-content tests only.

## Tier record

| Story     | Ds     | hard   | Review             | Cycles | Agents  | Build min |
| --------- | ------ | ------ | ------------------ | ------ | ------- | --------- |
| 329       | 7      | 1      | default+hard       | 2      | 13      | 58        |
| 294       | 3      | 1      | default            | 1      | 7       | 23        |
| 292       | 3      | 0      | default            | 1      | 7       | 24        |
| 295       | 1      | 0      | default            | 1      | 5       | 10        |
| 296       | 3      | 1      | default            | 1      | 7       | 19        |
| 293       | 5      | 1      | default            | 1      | 12      | 39        |
| 297       | 6      | 1      | default            | 1      | 12      | 65        |
| 298       | 5      | 1      | default            | 1      | 9       | 17        |
| 300       | 5      | 1      | default+hard       | 2      | 11      | 30        |
| 301       | 3      | 1      | default            | 1      | 6       | 13        |
| 299       | 4      | 1      | default            | 1      | 8       | 10        |
| 302       | 4      | 1      | default            | 0      | 8       | 20        |
| 303       | 6      | 1      | default            | 1      | 14      | 100       |
| **Total** | **55** | **11** | 2 with hard review |        | **119** | **428**   |

The two second-stage (hard) reviews each found something the default review had not (329, 300).
