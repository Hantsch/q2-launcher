# Sprint S42 review — MP4 exports with synchronous sound

Goal: an exported MP4 carries gapless AAC sound in sync with the picture, the user chooses export options, and integrated playback goes fullscreen and cinema. Six of seven stories are done; the A/V sync check (307) is built but its real-run proof is blocked on a test demo.

## Overview

| Story                                                                                                                                  | Status  | Commit     |
| -------------------------------------------------------------------------------------------------------------------------------------- | ------- | ---------- |
| [304 Golden frames guard the engine's picture](../../../requirements/done/304-golden-frames-guard-the-engines-picture.md)              | done    | `dcd0271b` |
| [305 Audio is captured per step](../../../requirements/done/305-audio-is-captured-per-step.md)                                         | done    | `dd0237c8` |
| [306 Exports have AAC sound with a fallback chain](../../../requirements/done/306-exports-have-aac-sound-with-a-fallback-chain.md)     | done    | `b24487df` |
| [307 Exported sound is in sync](../../../requirements/307-exported-sound-is-in-sync.md)                                                | blocked | `b104274b` |
| [308 I choose export options](../../../requirements/done/308-i-choose-export-options.md)                                               | done    | `d589de80` |
| [309 Integrated playback goes fullscreen and cinema](../../../requirements/done/309-integrated-playback-goes-fullscreen-and-cinema.md) | done    | `67ebf416` |
| [310 I choose what the HUD shows](../../../requirements/done/310-i-choose-what-the-hud-shows.md)                                       | done    | `e0ce351c` |

TD-080 (engine lane never run) was paid first: `engine:build`, `engine:verify`, `engine:smoke -- --bridge`, spike 285, `engine:budget` (parity 20/20, pinned budgets) and `test:engine` are green (commits `44fbf20c`, `9dc84190`).

## Implemented stories

- **304 (test):** `npm run test:engine` renders the test demo and compares 58 golden frames; `verify:release` runs the engine steps.
- **305 (test):** engine patch 0013 captures the sound per step (300/300 steps exact, 240000 frames); the export controller stamps per-step audio.
- **306 (feat):** AAC tiers native, polyfill (compile-time gated out of release bundles) and none, with a Sound switch in the export dialog.
- **307 (test, blocked):** DM2 sound-event extraction, onset detector, `av-sync` judge and `--only=av-sync` lane check exist; AC7 (a 50 ms injected offset is caught) holds. Also fixed a real product bug: frame 0's audio was stamped at t=0 instead of its step start.
- **308 (feat):** export dialog options for HUD, sound, quality, speed and file name, persisted; engine case `export-options` with its own golden.
- **309 (feat):** integrated playback goes fullscreen and cinema (`window:setFullScreen`, kit `FullWindowLayer`).
- **310 (feat):** a HUD menu in both modes, mapped to an allowlisted cvar set, restored after the session.

## Findings & decisions

- **307 is blocked, not failed.** `move-fire.dm2` has only 2 isolated required shots, the check needs 8. Resolving it needs a recorded A/V test demo with at least 8 isolated POV shots (see [TD-104](../../../TECH-DEBT.md)). `av-sync` runs only via `--only=av-sync`, so a red check blocks nothing. The story file stays open in `requirements/`.
- The `+25 ms` outlier is the sample `battle1.wav` itself (20 to 25 ms attack), not AAC pre-echo; the principled fix (expected onset from the pak sample) is part of TD-104.
- `app.env` strips `Q2L_*`, so the forced AAC tier is read via `app.harness.read` (306). The AAC polyfill package sits in `devDependencies` because Vite bundles it.
- 308: a "No on-screen display" label replaced "HUD off" because of the i18n duplicate-value rule. Sound saved as off when no AAC encoder exists is deliberate.
- Unfixed review points are in the story Done sections and in [TD-105](../../../TECH-DEBT.md) (duplicate `TAKE_FRAMES`, session re-check after `setWindowFullscreen`'s await, fake-engine overlap, no visible "HUD" text on the menu trigger).
- `ui:flows --affected` reuses an existing `out/` without checking its build mode; a release build makes the story flows fail, so run `npm run build:dev` first. A 10 minute tool-call ceiling also left several verify steps hanging on `npm run typecheck` on this machine; direct `tsc` is fine.
- Gate attribution rule: the engine smoke and the timing budget are load sensitive; they failed once under concurrent runs and were green in isolation.

## Blocked / open

- 307 AC3 (real export passes the sync check) needs the maintainer to record the A/V test demo. Nothing else is blocking; no regression is red.

## Regression gate

Run on `e0ce351c` (plus later doc fixes only), Windows, via cmd.exe:

| Command                            | Result                                                                                     |
| ---------------------------------- | ------------------------------------------------------------------------------------------ |
| `npm run check:runner`             | green (~1.5 min)                                                                           |
| `npm run ui:verify`                | green (~2 min)                                                                             |
| `npm run ui:flows -- --parallel=4` | 192/195 passed, 22 min; no regression                                                      |
| `npm run check:docs`               | red at first (replays-module handler list, spike 281 patch size); fixed, green             |
| engine lane                        | green after 305 (parity, budgets, 58 golden frames); `test:engine` default green after 308 |

The three flow "failures" were quarantine accounting: `switch-bind-keeps-unsaved-edits` and `replays-timeline-burst` passed twice and were removed from `scripts/flows/quarantine.json`; `replays-play-r1q2` passed once and failed on re-run (flaky, stays quarantined).

## Acceptance

Per story, each criterion's test is named in the story's `## Acceptance Tests` and ran green in its narrow gate (304, 305, 306, 308, 309, 310: all criteria). 307: all criteria except AC3 (real export passes the sync check) are proven (AC7 by `--inject-audio-offset=50`); AC3 is red on the real demo.

Manual residue:

- 305: listen to `.engine-test/capture-1280x720.wav` for gaps, clicks and audible shots.
- 306: export a demo with sound on a real Linux desktop (a `build:dev` build) and listen in VLC.
- 308: compare the quality presets visually; listen to a 0.5x export.
- 309: real engine in cinema and fullscreen on a 1440p and a 4K monitor (DPR 1.5, 2).
- 310: with the real Q2PRO in both modes, status bar and crosshair visibly go and `config.cfg` is unchanged afterwards.

## Tier record

| Story | Ds  | Hard Ds | Review stages  | Review cycles | Agents |
| ----- | --- | ------- | -------------- | ------------- | ------ |
| 304   | 5   | 0       | default        | 1             | n/a    |
| 305   | 5   | 1       | default        | 1             | 8      |
| 306   | 8   | 1       | default        | 1             | 14     |
| 307   | 5   | 1       | none (blocked) | 0             | n/a    |
| 308   | 6   | 1       | default        | 1             | 11     |
| 309   | 7   | 1       | default        | 1             | 11     |
| 310   | 7   | 1       | default        | 1             | 14     |

The planned hard review for 307 did not run because the story is blocked. No default review missed anything a hard one found this sprint.
