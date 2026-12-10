# Sprint S43 review — Broken inputs end in a clear message

Goal: engine and export failures end in a clear message, exports fall back to ffmpeg behind a developer flag, the user records a live clip and sees map, POV and HUD values, and the MVD2 spike gives a go/no-go. Five of six stories are done; 330 is blocked.

## Overview

| Story                                                                                                                                        | Status  | Commit      |
| -------------------------------------------------------------------------------------------------------------------------------------------- | ------- | ----------- |
| [311 Spike: MVD2 in the WebAssembly build](../../../requirements/done/311-spike-mvd2-in-the-webassembly-build.md)                            | done    | `2b1d853b`  |
| [312 Engine and export failures end in a clear message](../../../requirements/done/312-engine-and-export-failures-end-in-a-clear-message.md) | done    | `b81dcb5e`  |
| [313 Exports fall back to ffmpeg](../../../requirements/done/313-exports-fall-back-to-ffmpeg.md)                                             | done    | `c8c25def`  |
| [314 I record a live clip](../../../requirements/done/314-i-record-a-live-clip.md)                                                           | done    | `12f31c39`  |
| [315 I see map, POV and HUD values](../../../requirements/done/315-i-see-map-pov-and-hud-values.md)                                          | done    | `c3d24002`  |
| [330 Generic engine patches go back to MashedD](../../../requirements/330-generic-engine-patches-go-back-to-mashedd.md)                      | blocked | refine only |

Gate fixes: `93695d85`.

## Implemented stories

- **311 (spike):** MVD2 builds for the web (patches 0101 and 0102, web branch only) and plays with seek, pause and `follow 2`. Verdict: Go for 319, 5 points.
- **312 (fix):** an error mapper gives broken demos, missing pak0, out-of-memory and GPU resets a localized message; a lost GPU offers Retry at the last position and ends an export cleanly.
- **313 (chore):** with `Q2L_EXPORT_FFMPEG=1` (dev builds) the export falls back to WebCodecs VP9 + PCM into a spawned ffmpeg; `fetch:ffmpeg` vendors the pinned build, a release guard keeps ffmpeg out of packages.
- **314 (feat):** a Clip button records integrated playback live (MP4, WebM fallback), with one save.
- **315 (feat):** the timeline shows map, POV and a throttled HUD line; the players panel marks the watched player.

## Findings & decisions

- **330 is blocked.** MashedD's master was rebuilt on upstream q2pro and has no web target, so the story's precondition is false; the archive branch cannot take PRs. Resume: re-refine once MashedD master has a web build. See the story's Decisions.
- **311:** the Go rests on seek, pause and `follow 2`; `chase` POV is unverified, and `step()` is not pixel-deterministic for MVD2 (cause unmeasured). It feeds story 319 in S44 and is [TD-110](../../../TECH-DEBT.md).
- **313:** ffmpeg stays unbundled (legal L5/L6 are user-owned); the feature is flag-only, so it has no changelog entry, and so none for 311.
- Story 307's A/V demo ([TD-104](../../../TECH-DEBT.md)) is unrelated to this sprint and still open.
- Process findings: flows and `ui:verify` need `npm run build:dev` first, a stale release-mode `out/` hides the Mods and Assets modules (hit again, see TD-084). Mid-sprint, a 315 build agent ran `git stash` around its verify and the 314 trail lines briefly looked reverted; nothing was lost.
- Unfixed review findings are now tech-debt rows: [TD-106 (312)](../../../TECH-DEBT.md), TD-107 (313), TD-108 (314), TD-109 (315), TD-110 (311). `replays-play-r1q2` passed twice and left the quarantine (TD-096 notes it).
- Module doc check: every story that touched `src/main/modules/replays/` or `src/renderer/src/modules/replays/` (312-315) also touched `docs/systems/replays-module.md`; no miss.
- Changelog sweep: 312, 314 and 315 have entries under `## Unreleased`; 311 (spike) and 313 (dev flag) have none by design. Nothing added late.

## Blocked / open

- 330: blocked as above. Question for the user: nothing to decide now; re-refine when MashedD master has a web build.
- No regression is red.

## Regression gate

Run on `93695d85`; `npm run verify:linux` (advisory) was not run.

| Command                            | Result                                                                            |
| ---------------------------------- | --------------------------------------------------------------------------------- |
| short suites on `c3d24002`         | red in 3 places, fixed in `93695d85`, re-verified green                           |
| `npm run build`                    | green (~1 min)                                                                    |
| `npm run check:runner`             | green (~1 min)                                                                    |
| `npm run ui:verify`                | green after `build:dev`: 120 shots, 0 critical/serious, 1 moderate (pre-existing) |
| `npm run ui:flows -- --parallel=4` | 198/199 passed, 82 min, exit 0                                                    |

The three short-suite reds: flow-select `areas.json` row for `live-hud-throttle.ts` (315), a fixed sleep in `replays-clip-record.mjs` (314), prettier on two docs; plus broken concept links in `done/` docs and S42's `sprint.md`, all fixed in `93695d85`. The `ui:verify` unreachable shots came from a release-mode `out/`. `replays-play-r1q2` passed twice and was removed from `scripts/flows/quarantine.json`.

## Acceptance

- **311:** AC1-AC5 via harness runs (`--demo`, `--probe`, `--determinism`), AC2-AC7 by `spike-result.docs.test.mjs` 8/8, AC8 by an empty `git status --short engine/`.
- **312:** AC1-AC12 by unit tests, flows `replays-integrated-errors` and `replays-export-context-loss`, engine case `corrupt-demo`.
- **313:** AC1 RESULT.md; AC2/AC3 engine case `export-ffmpeg`; AC4 flow `replays-export-ffmpeg-unavailable` + `encoder-choice.test.ts`; AC5-AC7 `export-ffmpeg.test.ts` (AC6 "no process left" proven at unit level); AC8 `encoder-choice.test.ts`; AC9 `fetch-ffmpeg.test.mjs`; AC10 `release-guard-ffmpeg.test.ts`; AC11 `replays-module.md`.
- **314:** AC1-AC4 flow `replays-clip-record`; AC3/AC5 `clip-recorder.test.ts` and `export-sink.test.ts`; AC6, AC7, AC9 `clip-recorder.test.ts`; AC8 `replays-integrated-timeline`.
- **315:** AC1 `LivePlayerInfo.test.tsx` + flow; AC2 same; AC3 `live-hud-throttle.test.ts`; AC4 engine-mode test + flow; AC5 `DemoPlayersPanel.test.tsx`; AC7 `ui:verify`.
- **330:** not built.

Manual residue (all in [testplan.md](testplan.md)): 311 watch the fixture MVD2 and confirm Go; 312 GPU reset or sleep/resume recovery via Retry on real hardware; 313 ffmpeg MP4 in the Windows player and VLC; 314 smoothness and A/V sync of a live clip; 330 sending the contribution once MashedD has a web target. No criterion was covered below the real surface.

## Tier record

| Story | Ds  | Hard Ds | Review stages | Review cycles | Agents | Build min |
| ----- | --- | ------- | ------------- | ------------- | ------ | --------- |
| 311   | 3   | 1       | default       | 1             | 6      | 14        |
| 312   | 9   | 1       | default       | 0             | 14     | 35        |
| 313   | 9   | 1       | default       | 1             | 12     | 43        |
| 314   | 4   | 1       | default       | 1             | 9      | 19        |
| 315   | 4   | 0       | default       | 1             | 8      | 21        |
| 330   | -   | -       | refine only   | -             | -      | -         |
| Total | 29  | 4       |               | 4             | 49     | 132       |

Refine took 8 min, the short suites 16 min, `e2e-all` 82 min. No second-stage (hard) review ran as a separate stage; the default reviews found all the findings recorded here.
