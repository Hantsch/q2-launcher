# S50 review — Feedback 2026-12-12

## Overview

Goal: turn the 2026-12-12 user feedback into shipped fixes: integrated-only demos, player polish, update prompt, server filter.

| Story                                            | Status                                                                 | Commit                                                                |
| ------------------------------------------------ | ---------------------------------------------------------------------- | --------------------------------------------------------------------- |
| 384 The server list has no gamemode filter       | done                                                                   | 301280f9 remove the gamemode filter, legacy quick filters ignore it   |
| 370 Update check on every start, asks me         | done                                                                   | 449c7357 update check on every start, ask before updating             |
| 371 Demos play only in the integrated player     | done                                                                   | 96f0a958 engine switch and playbackMode removed                       |
| 374 The integrated player frees the engine       | done                                                                   | 238e7b5c frees engine on Stop and leaving Demos (+ gate fix 70611f45) |
| 375 My last demo and position come back          | done                                                                   | 47222d27 reopens the last demo paused, also after restart             |
| 372 Installation packs and config in the player  | done                                                                   | 7b6cf8bc packs and filtered .cfg cvars applied                        |
| 373 The crosshair shows in the integrated player | blocked → [A010](../../../asks/done/A010-373-needs-docker.md)          | e2e43faa WIP (engine patch 0018)                                      |
| 382 The recorded weapons list shows              | blocked → [A011](../../../asks/done/A011-382-weapons-list-red.md)      | 1c9b02f0 WIP (engine-lane case, red)                                  |
| 377 Integrated sound is clean and in time        | blocked → [A012](../../../asks/done/A012-377-shareware-data.md)        | 65d76a35 WIP (D1–D4 built)                                            |
| 376 Cinema and fullscreen buttons                | done                                                                   | c4fcb04a no fullscreen button in cinema, fullscreen exits to Demos    |
| 379 Watch-player picker lists active players     | blocked → [A013](../../../asks/done/A013-379-engine-and-recording.md)  | 45abc755 (nothing built)                                              |
| 380 Next/previous player visit every player      | blocked → [A014](../../../asks/done/A014-380-four-player-recording.md) | — (not started)                                                       |
| 378 Switch the MVD2 player in cinema/fullscreen  | skipped (depends on 379, 380)                                          | —                                                                     |
| 381 Demo player shortcuts                        | done                                                                   | 3c66f405 configurable keys, tooltips, Settings list                   |

## Implemented stories

- **384** — the gamemode filter is gone from the server list; saved quick filters drop a gamemode criterion and keep the rest.
- **370** — the launcher checks for an update on every start and asks before updating; "not now" asks again next start.
- **371** — demos play only in the integrated player; the engine-mode switch, the stored playback mode and 24 engine-only flows are gone.
- **374** — Stop and leaving Demos drop the engine instance; every Play gets a fresh one.
- **375** — Demos reopens the last demo at its last position, paused, also after a restart; MVD2 restores the watched player.
- **372** — the integrated player loads the active installation's packs and its `.cfg` cvars through a filter.
- **376** — cinema has no fullscreen button; Exit fullscreen returns straight to the Demos view.
- **381** — 13 demo-player actions have configurable keys (player 1/2), shown in tooltips and editable in Settings.

## Findings & decisions

- **The machine could not run the engine lane's build half.** No Docker (`engine:build`), no cached shareware data (`engine:data` downloads and was not approved), local Node 22 against a Node 24 pin. Five stories blocked on it; all wait on the same two things (A010–A014).
- **371** dropped assertions with no integrated equivalent (missing-mod-folder refusal, `s_volume`/q2config checks, exact command counts); listed in its Done section. Its main-side dead code is TD-128.
- **372**: since 374 every Play is a fresh instance, so the session's discard-on-pack-change is reached only in unit tests.
- **374** coverage gap: leaving Demos with a finished demo on stage is covered by code reading only. **376** gap: the comments-popup Esc guard in fullscreen shares its path with the tested comment-field variant.
- **377**'s changelog line ("sound no longer clips…") had been written above `## Unreleased`, into no release; removed until 377 is finished.
- **Trail**: 374's build wrote some timestamps without seconds (typed, not shell-produced).
- **Profile**: `e2e-story`'s `--affected {files}` takes flow names, not file paths; every build ran flows by name. Story plans written before 371 named files 371 removed (`playback-mode-store.ts`).
- **Docs lane** was red from sprint changes and is repaired in the review commit: replays systems doc (shortcuts section folded into Map, handler names), spike result patch count (patch 0018), TD-128 source link, prettier on done stories.
- Design-scan hits on untouched lines (`ReplaysView.tsx` `w-[32rem]`, `CinemaOverlay.tsx`, `VolumeControl.tsx`) → roadmap tech-debt line.
- Gate environment failures → story draft [385](../../../requirements/done/385-the-unit-suite-runs-green-on-this-machine.md).

## Blocked / open

- 373 → A010, 382 → A011, 377 → A012, 379 → A013, 380 → A014; 378 waits on 379 and 380.
- Four unit tests are red only under Electron's Node on this machine (story 385, not in the sprint's diff). CI runs on Node 24.22.1; the PR run decides whether they are real. Do not push `dev` before the release check (or CI) has run them on a real Node 24.

## Regression gate

Gate: 6 of 10 min · inside budget · repair 1 min. Build green 0 min; `check:runner` red 3 min (run under Electron's Node 24.22.1 via a PATH shim); smoke flows green 3 min. The repo-hygiene fixed-sleep failure was story 374's `waitForTimeout(300)`, fixed in 70611f45. `architecture.test.ts`, `unlock/verify.test.ts`, `source-tarball.test.mjs` and `temp-dir.test.ts` stay open as environmental (Electron Node / BoringSSL / %TEMP%) → story 385. No quarantine entries. The full flow suites did not run in this sprint; they run in the release prep, before a release.

## Acceptance

Every acceptance criterion of the eight done stories is mapped to a named unit, component or flow test that ran and passed; the mapping is in each story's `## Acceptance Tests` and `## Done`. No manual residue, so no testplan.

- 384: AC1–AC3 — `ServerListFilterBar.test.tsx`, `servers/persisted.test.ts`, `quick-filters.test.ts`, flows `servers-filter-search`, `servers-lan-mode`, `servers-quick-filters`.
- 370: AC1–AC4 — update `service.test.ts` and the update-start flow.
- 371: AC1–AC4 — flow `replays-integrated-only`, `ReplaysView.test.tsx`, `ReplaysSettingsSection.test.tsx`, persisted-state migration tests.
- 374: AC1–AC3 — flows `replays-integrated-canvas`, `replays-play-integrated`, `integrated-player.test.ts`, `useEndSessionOnLeave.test.ts`.
- 375: AC1–AC4 — flows `replays-last-demo-return`, `replays-last-demo-restart`, `replays-play-mvd2-integrated`, `useLastDemoRestore.test.ts`.
- 372: AC1–AC3 — flow `replays-integrated-installation-data`, main and shared `integrated-config.test.ts`.
- 376: AC1–AC5 — `CinemaOverlay.test.tsx`, flow `replays-integrated-cinema`.
- 381: AC1–AC5 — `demo-shortcuts.test.ts`, `DemoTimeline.test.tsx`, `DemoShortcutsList.test.tsx`, flow `replays-demo-shortcuts`.

## Tier record

| Story     | Ds     | hard Ds | review stages  | cycles | agents | build min |
| --------- | ------ | ------- | -------------- | ------ | ------ | --------- |
| 384       | 2      | 0       | default        | 0      | 4      | 18        |
| 370       | 3      | 0       | default        | 1      | 7      | 24        |
| 371       | 7      | 0       | default        | 1      | 13     | 65        |
| 374       | 2      | 1       | default        | 1      | 5      | 22        |
| 375       | 4      | 1       | default        | 1      | 10     | 74        |
| 372       | 4      | 1       | default        | 1      | 9      | 29        |
| 373       | 1 of 3 | 1       | none (blocked) | 0      | 1      | 3         |
| 382       | 1 of 2 | 0       | none (blocked) | 0      | 1      | 5         |
| 377       | 4 of 5 | 1       | none (blocked) | 0      | 5      | 15        |
| 376       | 1      | 0       | default        | 1      | 4      | 10        |
| 379       | 0      | 0       | none (blocked) | 0      | 0      | 3         |
| 381       | 7      | 1       | default        | 1      | 12     | 51        |
| **Total** | **36** | **6**   |                | **8**  | **71** | **319**   |

No story used the hard review stage, so there is nothing to compare it against this sprint.
