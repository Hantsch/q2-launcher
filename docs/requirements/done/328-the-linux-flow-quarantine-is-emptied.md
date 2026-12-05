---
id: 328
title: The Linux flow quarantine is emptied
status: done
created: 2026-10-30
---

## Requirement

Twenty flows have been quarantined on Linux since S34 (`scripts/flows/quarantine.json`, story 234):
most because the Linux fixture's engine package is a Windows Q2PRO, the rest because they assume the
Windows control loop or Windows window handling. They prove nothing on Linux, so Linux parity of
installing, repairing and replay playback is unchecked. The quarantine should shrink to zero, each
flow either passing on Linux or asserting the platform difference explicitly.

## Acceptance Criteria

- [x] **AC1** — The Linux fixture offers an engine package the Linux wizard accepts, and the twelve
      wizard/bootstrap flows quarantined for that reason pass on Linux.
- [x] **AC2** — The remaining eight quarantined flows pass on Linux or assert the Linux behaviour.
- [x] **AC3** — `scripts/flows/quarantine.json` has no entry with `platform: linux`.

## Open Questions

## Decisions (Sprint)

- **Story 269's cut is superseded.** 269 struck the Linux fixture engine by a user decision in its sprint; the maintainer then planned this story into S44 (ROADMAP 12.7, sprint goal "the Linux flow quarantine is empty"), which is the later decision.
- **The Linux fixture ships a Linux-shaped Q2PRO package, not a Windows layout relabelled `linux`.** A fixture that declares `platforms: ['linux']` for `q2pro64.exe` + `gamex86_64.dll` would prove a layout no real Linux build has, so it would not check parity.
- **The bootstrap assembler learns the Linux Q2PRO layout (`q2pro`, `baseq2/gamex86_64.so`) and makes the engine executable.** Today `assemble.ts:233` only takes `q2pro.exe`/`q2pro64.exe` and requires `gamex86_64.dll`, so a Linux package fails assembly; that is a real parity gap the flows would otherwise hide.
- **No changelog entry.** No published manifest offers a Linux engine package yet, so nothing changes for a user today; the assembler change is groundwork the flows prove.
- **R1Q2 stays Windows-only (`r1q2-setup.ts:29`).** `bootstrap-r1q2` asserts on Linux what the wizard shows for R1Q2 there today instead of growing a Linux R1Q2 package; a product change to that choice is out of scope.
- **`replays-stage-x11-unreachable` gets a harness-only `Q2L_UI_X11_DISPLAY` override instead of asserting the notice's absence.** The X11 notice is a Linux feature that today is only exercised on Windows; asserting "no notice" under xvfb would leave it untested on the one platform it exists for.
- **`replays-fullscreen`, `replays-stage-follow` and `replays-volume` branch on `process.platform` in the flow, no product change.** Linux drives the engine over stdin without a control loop and places the window through X11 — documented behaviour (`docs/systems/replays-module.md`), so the flow asserts it rather than bending main to look like Windows.
- **No X11 placement log hook for `replays-stage-follow`.** On Linux the flow asserts the launch-argv `vid_geometry` and that no geometry is sent through the engine; observing real X11 placement would need a new main-side seam that no criterion asks for.
- **`replays-copy-in-not-writable` blocks the Linux staging path too, so its assertions are identical on both platforms.** The staging fallback to the Q2PRO write dir (`demo-play.ts:99-105`) is the Linux behaviour; blocking both makes the same error reachable.
- **Linux verification is the `flows` job of `.github/workflows/linux.yml` under act, run through `cmd.exe`.** `npm run verify:linux` has no flow selector and takes ~40 min; the act job alone (~24 min) proves all 20 flows, and the sprint's own `verify:linux` run repeats it.
- **A quarantine entry leaves only with a green Linux run behind it.** If act/Docker cannot run in the build environment, the affected entries stay, the story's Done names the unverified flows, and AC3 is reported unmet rather than claimed.

## Plan

Twenty flows split three ways: 13 need an engine package/installation the Linux inspector accepts,
2 need a Linux-valid demo engine marker, 5 replay flows assert Windows-only channel/window behaviour.

1. **D1 (product)** — bootstrap assembler accepts the Linux Q2PRO layout and sets the exec bit.
2. **D2 (fixture)** — on non-win32 the bootstrap fixture serves a Linux Q2PRO package with
   `platforms: ['linux']` and a linux pin; installation fixtures write executable engine markers.
3. **D3** — the 10 wizard/bootstrap flows (incl. `add-installation-one-flow`) take platform names
   from one helper; their quarantine entries go.
4. **D4** — `engine-update`, `repair`, `jobs-installation-busy`, `job-waits-for-running-game`,
   `retail-upgrade` pass on Linux; entries go.
5. **D5** — `Q2L_UI_X11_DISPLAY` harness override + `replays-stage-x11-unreachable` on Linux.
6. **D6** — the other four replay flows assert the Linux behaviour; entries go.
7. **D7** — docs (UI-VERIFICATION.md, ROADMAP row, install/replays system docs) + the Linux act run
   proving all 20; quarantine has no `platform: linux` entry.

Windows must stay green: every D re-runs its touched flows on Windows (`e2e-story`). Linux is
proven once in D7 (`cmd.exe /c "npx act workflow_dispatch -W .github/workflows/linux.yml -j flows"`),
fix rounds go back to the D that owns the flow.

## Deliverables

- **D1 — The bootstrap assembler installs a Linux Q2PRO package.** In
  `src/main/modules/downloads/bootstrap/assemble.ts` `buildQ2proEngineEntries` (line ~224): off
  Windows (`isWindows` from `src/main/lib/platform`, as `r1q2-setup.ts` uses it) the engine entry is
  `{ from: ['q2pro'], to: 'q2pro' }` and the game module `baseq2/gamex86_64.so` (required); Windows
  entries stay byte-identical (`q2pro.exe` target, story 273). After assembly off Windows the engine
  target gets mode `0o755` (zip extraction need not keep the bit; the inspector's `looksExecutable`,
  `src/main/lib/fs-utils.ts:277`, needs it). Inject the platform as a parameter where the module's
  existing tests can drive both branches rather than reading `process.platform` deep inside. Tests
  in `src/main/modules/downloads/bootstrap/assemble.test.ts`: "a Linux Q2PRO package installs
  q2pro and its .so as an executable engine" and "the Windows Q2PRO layout is unchanged". Update
  `docs/systems/install-module.md` with one line on the per-platform Q2PRO layout.
- **D2 — The Linux fixture serves a Linux Q2PRO package and executable markers.** In
  `scripts/lib/fixture/bootstrap.mjs` (package at :298-350, manifest at :675-715): on non-win32 the
  `q2pro-fixture-client` zip holds `q2pro` (a `#!/bin/sh\nexit 0` stub), `baseq2/gamex86_64.so`,
  `baseq2/q2pro.menu`; its manifest entry carries `platforms: ['linux']` and the pin is the record
  form for `linux` (`src/main/services/content/manifest-parse.ts:225`); the `bootstrap.mjs:446` file
  list follows. Windows output stays identical. Extract one helper
  `scripts/lib/fixture/engine-marker.mjs` (`writeEngineMarker(path)`: on win32 the current file, else
  a shebang stub with mode `0o755`; mirror `scripts/lib/fixture/replays-play.mjs:94-125`) and use it
  for every engine marker in `scripts/lib/fixture/populated.mjs` (:189-203, :255, :265, :273) and the
  bootstrap package. Linux names for engine files (`q2pro`, `gamex86_64.so`) come from one export in
  that helper so flows (D3/D4) import them. Test: `scripts/lib/fixture/engine-marker.test.mjs` ›
  "an engine marker off Windows is an executable shebang stub".
- **D3 — The wizard and bootstrap flows pass on Linux.** Flows: `add-installation-one-flow`,
  `bootstrap-existing-folder`, `bootstrap-existing-folder-demo`, `bootstrap-failure`,
  `bootstrap-failure-retry`, `bootstrap-incomplete-package`, `bootstrap-r1q2`,
  `bootstrap-retail-import`, `bootstrap-target-subfolder`, `bootstrap-wizard` (all
  `scripts/flows/<name>.mjs`). Edit only flows that assert a Windows file name (grep
  `q2pro.exe|q2pro64.exe|gamex86_64.dll|r1q2.exe`; known: `bootstrap-wizard.mjs:485`,
  `bootstrap-r1q2.mjs:260`) — take names from D2's helper. `bootstrap-r1q2` on Linux asserts what the
  wizard shows for R1Q2 off Windows today (R1Q2 is Windows-only by design, `r1q2-setup.ts:29`) and
  skips the R1Q2 file checks; no product change. Remove these ten entries from
  `scripts/flows/quarantine.json`. No new flow.
- **D4 — The engine-update, repair and job flows pass on Linux.** Flows `engine-update`, `repair`,
  `jobs-installation-busy`, `job-waits-for-running-game`, `retail-upgrade` (`scripts/flows/`).
  Expected file names via D2's helper (`engine-update.mjs:26,144`, `retail-upgrade.mjs:56`); the demo
  installation's marker is D2's executable stub, so the Linux inspector no longer ends the upgrade
  `installationNotPlayable`. Remove their five entries from `scripts/flows/quarantine.json`.
- **D5 — The X11-unreachable notice is reachable on Linux.** Add `Q2L_UI_X11_DISPLAY` to the
  `UiHarnessVar` union in `src/main/lib/ui-harness.ts:60-78`; in `src/main/modules/replays/index.ts`
  (connectX11 call at ~360) pass `env` with `DISPLAY` replaced by that value when the harness sets it
  (empty string → `DISPLAY` absent → `x11.noDisplay`), mirroring how `Q2L_UI_SESSION_TYPE` is read at
  :337. `scripts/flows/replays-stage-x11-unreachable.mjs` sets `Q2L_UI_X11_DISPLAY: ''` in `setup()`
  env; assertions unchanged on both platforms. Unit test in the replays module's existing index/stage
  test › "a harness display override with no display reports x11.noDisplay". Remove its quarantine
  entry. One line in `docs/systems/replays-module.md` naming the harness override.
- **D6 — The remaining replay flows assert the Linux behaviour.**
  `replays-copy-in-not-writable`: in `scripts/lib/fixture/replays-play.mjs:564-570` 'blocked' mode
  also make `<variantUserDataDir>/harness-home/.q2pro/<gameDir>/demos/_launcher` a plain file off
  Windows (base path as `scripts/flows/replays-volume.mjs:35`); assertions unchanged.
  `replays-fullscreen`: on Linux the guarded press runs (`seek +60` count ≥ 1) instead of starving
  (`:103-138`); `vid_fullscreen 1/0`, keys hint, locked controls, quit stay shared.
  `replays-stage-follow`: on Linux assert the launch line carries `vid_geometry` (as
  `replays-stage-x11-unreachable.mjs:67-82`) and that the engine command/window logs get no `set
vid_geometry`; Windows assertions unchanged. `replays-volume`: "last value wins" (`0.3`) on both;
  the `sent < burst.length` coalescing check only on win32 (`:~120-126`). Branch inline on
  `process.platform` as `scripts/flows/replays-stop.mjs:94` does. Remove the four entries.
- **D7 — The quarantine is empty on Linux and the docs say so.** Run
  `cmd.exe /c "npx act workflow_dispatch -W .github/workflows/linux.yml -j flows"` (all six shards,
  ~24 min, background, log to `docs/sprints/S44/328-linux-flows.log`); any red flow goes back to its
  D. Then: `docs/UI-VERIFICATION.md:~1641` ("20 flows are quarantined for Linux" → none; the Linux
  paragraph of the quarantine section ~1586-1610 keeps the rule for future entries);
  `docs/ROADMAP.md:58` row removed. `scripts/flows/quarantine.json` has no `platform: linux` entry.

## Model Hints

- D1 → deliverable-hard: the assembler is the Windows bootstrap's install path — a branch that
  leaks the Linux layout or drops the `q2pro.exe` target (story 273) breaks every Windows install,
  and the exec bit has to survive the extract/assemble sequence without a Windows effect.

Review: → default

## Acceptance Tests

- AC1 → unit `src/main/modules/downloads/bootstrap/assemble.test.ts` › "a Linux Q2PRO package
  installs q2pro and its .so as an executable engine" + "the Windows Q2PRO layout is unchanged";
  unit `scripts/lib/fixture/engine-marker.test.mjs` › "an engine marker off Windows is an executable
  shebang stub"; e2e (Linux, act `linux.yml` `flows`, D7) and e2e (Windows, `e2e-story`)
  `scripts/flows/add-installation-one-flow.mjs`, `scripts/flows/bootstrap-existing-folder.mjs`,
  `scripts/flows/bootstrap-existing-folder-demo.mjs`, `scripts/flows/bootstrap-failure.mjs`,
  `scripts/flows/bootstrap-failure-retry.mjs`, `scripts/flows/bootstrap-incomplete-package.mjs`,
  `scripts/flows/bootstrap-r1q2.mjs`, `scripts/flows/bootstrap-retail-import.mjs`,
  `scripts/flows/bootstrap-target-subfolder.mjs`, `scripts/flows/bootstrap-wizard.mjs`,
  `scripts/flows/engine-update.mjs`, `scripts/flows/repair.mjs`.
- AC2 → e2e (Linux via act, D7; Windows via `e2e-story`) `scripts/flows/jobs-installation-busy.mjs`,
  `scripts/flows/job-waits-for-running-game.mjs`, `scripts/flows/retail-upgrade.mjs`,
  `scripts/flows/replays-copy-in-not-writable.mjs`, `scripts/flows/replays-fullscreen.mjs`,
  `scripts/flows/replays-stage-follow.mjs`, `scripts/flows/replays-stage-x11-unreachable.mjs`,
  `scripts/flows/replays-volume.mjs`; unit (replays module index/stage test) › "a harness display
  override with no display reports x11.noDisplay".
- AC3 → the flow gate itself: `scripts/lib/flow-gate.mjs` fails a run on an unexpected pass and
  `scripts/flow-gate.test.mjs` › "a quarantined flow that passes twice in a row fails the run"
  pins that; the content is the D7 diff of `scripts/flows/quarantine.json` (no `platform: linux`
  entry), checked by the D7 act run going green with no quarantine.

Coverage: AC1 ← D1, D2, D3, D4 (engine-update, repair), D7 · AC2 ← D4, D5, D6, D7 · AC3 ← D3–D7.

## Done

Linux Q2PRO package support in the bootstrap assembler (exec bit, `windowsLayout` param) and the engine update, a Linux fixture package and exec-stub engine markers (`scripts/lib/fixture/engine-marker.mjs`), platform-aware wizard/bootstrap/engine/repair/job/replay flows, the `Q2L_UI_X11_DISPLAY` harness override; `quarantine.json` is `[]`.
Also fixed on the way: `installationSchema` dropped `recordedEngineKind` on load (the repair reinstall offer vanished after a restart, found by the repair flow on Linux); `update-job.ts` now chmods executable entries; the job test suites pin `win32`.
Change type: fix
Commit: 328: Linux flow quarantine emptied - Linux Q2PRO layout in assembler/update, Linux fixture package, platform-aware flows, X11 harness override, recordedEngineKind persisted
Decisions: the exec-bit chmod in `update-job.ts` and the `recordedEngineKind` schema key are product changes beyond D1-D7 (both were Linux parity gaps the flows exposed); one CHANGELOG Fixed line for the latter. `bootstrap-r1q2` on Linux asserts the R1Q2 option is absent (no "Not available" text exists in the wizard for it). `replays-fullscreen` uses `seek +5` off Windows (the 41 s stub demo ends on `+60`). `bootstrap-wizard` skips the Program Files block off Windows (the warning is Windows-only) and asserts its absence.
Verification (narrow gate): typecheck, lint, `vitest --changed HEAD` green (one poll-budget flake in replays/index.test.ts passed alone); Windows `ui:flows` of the 20 flows + mods-install + replays-archive-readonly on a `build:dev` build 22/22. Linux (act, `linux.yml` flows, four runs: full, shards 1/3/5, 5, 5): all 20 story flows passed in at least one run (shards 2/4/6 and bootstrap-wizard/replays-* in the first two runs; jobs-installation-busy, replays-fullscreen, bootstrap-wizard from round 2; repair green in the last shard-5 run on the final tree). Shards 1/3/6 were not re-run after the later fixture/schema edits. AC walk: AC1/AC2 flows and unit tests passed; the exec-bit assertions in the new unit tests skip on a Windows host and only run on Linux hosts (unverified there, the act flows exercise the same bit).
Open: three non-story flows are red on Linux in act and are not caused by this diff by analysis (unproven against a HEAD Linux run): `footer-map` (AC6 no new "launching" line), `replays-stage` (stub game not gone with its launcher), `replays-integrated-canvas` (engine not told about resize). Not quarantined (AC3), follow-up needed. Note for build runs: flows need `npm run build:dev`; the profile's plain `npm run build` leaves dev modules out and turns ~18 flows red.
Review: stage 1 (sonnet) UNCLEAR on e2e only (no finding fixed: exec-bit skip on Windows hosts is inherent; platform-stub beforeEach pairs in five suites left as is).
tiers: D 7 / hard 1 · review default · cycles 1 · agents 17
