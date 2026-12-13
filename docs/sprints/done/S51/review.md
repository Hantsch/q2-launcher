# Sprint S51 — Review

## Overview

Goal: finish the FB2 stories S50 left blocked on Docker and the shareware data, proven by the engine
lane, with the local gate on the pinned Node.

| Story                                                 | Status             | Commit                              |
| ----------------------------------------------------- | ------------------ | ----------------------------------- |
| 385 — unit suite green on the maintainer's machine    | done               | 4ab6beda                            |
| 386 — gate refuses a non-pinned Node                  | done               | 69659ee4 (+ db7c9724 via 388's fix) |
| 388 — missing host prerequisite named before a lane   | done               | 88ca63bf, gate fix db7c9724         |
| 387 — engine change proven on CI before it ships      | done               | 79094e2e, gate fix 0654179d         |
| 373 — crosshair in the integrated player              | done               | 24c79c8f, gate fix b5daf1f3         |
| 382 — recorded weapons list in the integrated player  | done               | 729be457                            |
| 377 — integrated sound clean and in time              | **blocked** → A025 | 35216925 (WIP)                      |
| 379 — watch-player picker lists only active players   | done               | 7bb5b2e0                            |
| 380 — next/previous visit every player                | done               | 407488fa                            |
| 378 — switch the MVD2 player in cinema and fullscreen | done               | b4afe6c4, gate fix c2da3f6c         |

The sprint ran in a separate worktree on `sprint/S51` (maintainer's choice, so a parallel showcase
session on `dev` was not disturbed), not directly on `dev` as the profile says.

## Implemented stories

- **385** — With real Node 24.22.1 the four S50 "environmental" tests pass; `check:runner` recorded
  green (762 files). No code change.
- **386** — `check:runner` and `verify:release` refuse any Node but the exact `.node-version` and any
  Electron-as-Node run; plain vitest warns. The refusal names nvm, fnm and volta.
- **388** — `npm run doctor` reports Node, Docker, shareware data and engine cache; `verify:release`
  preflights it and exits 3 (UNVERIFIED) on an engine-cache miss without Docker.
- **387** — `engine.yml` runs the engine lane on PRs that touch engine inputs, with an always-running
  `engine` rollup; `release.yml` gains `test-engine` before `release`; CLAUDE.md's lane table updated
  (A020).
- **373** — Engine patch 0018 proven on a fresh build; the player always applies the crosshair
  choice; engine-lane `crosshair` case compares on/off/styled against goldens and a reference run.
- **382** — Engine patch 0019 keeps a player's own status bar for its MVD follower; the
  `weapons-list` case samples past the mod's HUD update. Evidence: `evidence/382-*.png`.
- **379** — Engine patch 0020 (`MVD_IsActivePlayer`) limits the roster to active players; new
  recording `players-and-spectators.mvd2`.
- **380** — Next/previous follow the picker's order and visit every player; new recording
  `four-players.mvd2`; engine-lane cycle check. No engine patch was needed.
- **378** — `PovControls` in cinema and the fullscreen bar switch the MVD2 player; the cinema overlay
  refocuses its root when the picker closes, so Escape still leaves cinema.

## Findings & decisions

- 373: the plan's premise was wrong — the shipped engine already draws crosshair style 1, so the
  crosshair case compares against a reference run instead of "off equals the golden". `scr_chathud`
  has the same default mismatch → tech-debt line.
- 377: the real mixer's peak is not sample-deterministic between two rewound passes (13% peak spread,
  RMS within 0.02 dB) → A025.
- 377: `_q2l_set_volume` never reaches the mixer (`FROM_CODE` skips the cvar callback) → story draft
  [389](../../../requirements/389-the-volume-control-reaches-the-integrated-mixer.md).
- 388: `/release-check` (plugin-owned) treats any non-zero `release-verify` exit as a failed step,
  so `verify:release`'s exit 3 likely reads as NO there, not UNVERIFIED — plugin feedback, noted in
  `docs/friction.md`.
- 387: two build agents handed out the same card id (A023); the second was renumbered A024.
- 382 put its evidence under a new `docs/sprints/S50/` folder; moved to this sprint's `evidence/`.
- Unfixed review notes stay in each story's Done section (386: Electron warn path untested; 387:
  rollup env wiring and lane-ci CLI untested; 388: `probeEngine` has no try/catch, lock-path logic
  duplicated; 378: weak refusal-text assertion).
- Flaky once, green on retry, not quarantined: `replays-play-integrated` ("loading text never
  showed", 379's run; also seen in S50) and `replays-clip-record` (clip length, 380's run) →
  tech-debt line.
- The docs lane was red on links the card moves broke in the S50 review and on the spike result's
  patch count; both repaired in this review.

## Blocked / open

- **377** — D5's exact peak rule cannot hold on a non-deterministic mixer; D1–D5 are in the tree,
  verify/review/Done wait for the decision → A025. Not a merge blocker: the WIP adds only an opt-in
  engine-lane case.

## Regression gate

Gate: 8 of 10 min, inside budget, repair 3 min. build green (0 min), `check:runner` red (5 min),
e2e-core smoke tier green (3 min). The repair fixed all six failures, each attributed to the story
whose diff caused it: LF in a flow file (382, no commit needed), a missing `areas.json` row (378,
c2da3f6c), literal flow waits (373, b5daf1f3), the lost Node-pin call in `verify-release.mjs` (388,
db7c9724) and the release job list (387, 0654179d). Nothing open, nothing quarantined. The full flow
suites did not run in this sprint — they run in the release prep, before a release.

## Acceptance

Every criterion of the nine done stories is mapped to a named test or flow that ran green in its
build (details in each story's `## Done`):

- 385: `check:runner` run recorded on the pinned Node; manual residue AC1 (a fact of this host) → A023.
- 386: `node-parity.test.mjs` (exact pin, Electron refusal, refusal text, gate call order);
  `node-parity.docs.test.mjs` (no shim instructions left; docs lane only).
- 388: `doctor.test.mjs` (lines, exit codes, permission-model read-only run), `verify-release.test.mjs`
  (preflight order and UNVERIFIED exit).
- 387: `lane-ci.test.mjs`, `workflows.test.mjs` (engine.yml shape, timeouts, rollup), release wiring;
  local AC4 rehearsal (a broken patch turns `engine:build` red). Manual residue: the first dispatch run
  on GitHub, goldens on the runner, `engine` as a required check → A024.
- 373: engine lane `crosshair` case (dm2 + MVD2), flow `replays-hud-options`, store and fake-engine
  unit tests.
- 382: engine lane `weapons-list` case (dm2 22/31, mvd2 19/25 frames), bridge-patch text test.
- 379: engine lane `--only mvd2` roster sequence, flow `replays-play-mvd2-integrated`, player-api tests.
- 380: `pov-cycle.test.ts`, `PovMenu.test.tsx`, engine-lane cycle on two- and four-player recordings,
  flow `replays-play-mvd2-integrated`.
- 378: `CinemaOverlay.test.tsx`, `pov-cycle.test.ts`, flows `replays-play-mvd2-integrated` and
  `replays-integrated-cinema`.

No criterion was covered below the real surface. No `testplan.md` was written: the two manual
residues (A023, A024) are cards, nothing else needs a human walk-through.

## Tier record

| Story     | Ds        | hard Ds | review stages | cycles | agents | build min |
| --------- | --------- | ------- | ------------- | ------ | ------ | --------- |
| 385       | 1         | 0       | default       | 0      | 3      | 7         |
| 386       | 2         | 0       | default       | 1      | 5      | 4         |
| 388       | 3         | 0       | default       | 0      | 5      | 5         |
| 387       | 4         | 0       | default       | 1      | 6      | 10        |
| 373       | 3         | 0       | default       | 1      | 6      | 19        |
| 382       | 2         | 1       | default       | 1      | 6      | 48        |
| 377       | (blocked) | 0       | —             | —      | 2      | 10        |
| 379       | 4         | 1       | default       | 1      | 7      | 26        |
| 380       | 4         | 1       | default       | 1      | 7      | 18        |
| 378       | 3         | 0       | default       | 1      | 8      | 15        |
| **Total** | **26**    | **3**   | **0 hard**    | **7**  | **55** | **162**   |

No story used the second-stage (hard) review — a fourth sprint without it (S48–S51), which the
solution review named as the signal that the tier is dead weight.
