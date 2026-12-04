---
id: 311
title: 'Spike: MVD2 demos in the WebAssembly build'
status: done # draft -> ready -> in-progress -> done
created: 2026-10-30
---

## Requirement

As the maintainer I want to know whether, and at what cost, MVD2 demos can play in integrated
mode, so that [[319]] starts on facts or is dropped on purpose.

Spike, timebox 1.5 days: delivers `spikes/311-mvd2-wasm/RESULT.md` with measurements and a
recommendation, no production code.

Context:

- [concept §6](../../concepts/integrated-demo-player.md) (checking the decisions against the code),
  risk R7 in [concept §11](../../concepts/integrated-demo-player.md), open question F6.
- Q2PRO does not play MVD2 in the client:
  - `read_first_message` detects `MVD_MAGIC` and issues `mvdplay --replace @@ "/name"`.
  - That starts a local MVD server (`sv_running == ss_broadcast`, built-in `mvd_ge`) and the
    client connects over loopback.
  - `deathmatch 1` → `NET_Config(NET_SERVER)` opens UDP sockets.
  - Pause and seek are `mvdpause` / `mvdseek`.
  - Sources (upstream mirror): `src/client/demo.c`, `src/server/mvd/client.c`,
    `src/server/init.c` (around l.438/469), `src/common/net/net.c`. Loopback itself is in memory;
    only opening real sockets is the problem.
- Test demo: `docs/fixtures/demos/PFAU_20221127-053327_q2dm1.mvd2` (needs `q2dm1`, i.e. retail
  data — manual only). Without an MVD2 on a shareware map, the spike records one itself with Q2PRO
  (`mvdrecord` on a local server, map `base1`).
- Constraints: harness `spikes/311-mvd2-wasm/harness.mjs` follows `npm run engine:smoke` ([[284]]):
  its own Electron test window, loads the spike build from `spikes/311-mvd2-wasm/build/`
  (gitignored), writes screenshot and JSON. Spike patches live in `spikes/311-mvd2-wasm/patches/`,
  not in `engine/patches/` — [[319]] adopts them. First check whether `NET_Config(NET_SERVER)`
  fails on Emscripten's socket emulation or only warns, then stub. Position comes from
  `MVD_GetDemoStatus` (already used by `CL_DemoPos_m`).
- Not in scope: production code, UI changes, changes to `engine/patches/`, live MVD streams (GTV).
- Depends on: [[294]].

Expected manual residue: watching the fixture MVD2 (`q2dm1`, retail) integrated; the go/no-go is
confirmed in the sprint review.

## Acceptance Criteria

- [x] **AC1** — A spike build with `mvd-client=true` and stubbed socket calls (`os_*`, or
      `NET_Config` in the web branch without real sockets) shows a picture of an MVD2 demo loaded
      with `demo`; the screenshot is `spikes/311-mvd2-wasm/results/frame.png`
      (`node spikes/311-mvd2-wasm/harness.mjs --demo <path.mvd2>` exits 0).
- [x] **AC2** — `RESULT.md` answers, with a measurement or log as proof, whether `mvdseek` works
      forwards and backwards.
- [x] **AC3** — `RESULT.md` answers, with proof, whether `mvdpause` works.
- [x] **AC4** — `RESULT.md` answers, with proof, whether the POV can be switched (`follow` /
      `chase` through `CL_ForwardToServer`).
- [x] **AC5** — `node spikes/311-mvd2-wasm/harness.mjs --determinism` writes `report.json` with two
      hash lists and `equal: true|false`, and `RESULT.md` states whether `step()` is
      deterministic for MVD2.
- [x] **AC6** — `RESULT.md` lists the engine patches needed (files, approximate lines), the
      changes to `q2l_state_t` (position from `MVD_GetDemoStatus`, pause from `mvdpause`) and an
      estimate for [[319]] in story points.
- [x] **AC7** — `RESULT.md` has a line starting with `Go` or `No-Go` for [[319]], with the reason
      (`grep -E "^(Go|No-Go)" spikes/311-mvd2-wasm/RESULT.md` matches). On no-go the reason goes
      into the concept's open point F6 and MVD2 stays in engine mode.
- [x] **AC8** — `git status --short engine/` shows no change.

## Open Questions

- ~~Which MVD2 does the automated run use?~~ Answered in Decisions (Sprint).
- ~~Where does the spike build come from without touching `engine/`?~~ Answered in Decisions (Sprint).
- ~~What makes the verdict Go?~~ Answered in Decisions (Sprint).

## Decisions (Sprint)

- **Own build script, not `npm run engine:build`:** `spikes/311-mvd2-wasm/build.mjs` runs the same
  pinned image with a spike copy of `build.sh` — `engine:build` writes into `resources/engine/`,
  which 312–315 use, and AC8 forbids changing `engine/docker/build.sh`.
- **Build output:** the container works in the shared `.engine-build/` (sources reset per build) but
  writes `/engine-build/out-311`, copied to `spikes/311-mvd2-wasm/build/` — never run concurrently
  with another engine build, as for every engine build.
- **Test demo:** the run uses the fixture `PFAU_20221127-053327_q2dm1.mvd2` with
  `Q2L_SPIKE_Q2DIR` (retail data was used on this machine by spike 284); only if no retail data is
  present does the spike record a `base1` MVD2 with a native Q2PRO and commit it under
  `spikes/311-mvd2-wasm/fixtures/` — the fixture has real players, which POV switching needs.
- **Go criterion:** Go when picture, seek both ways and pause work with patches confined to the
  web branch; a failing POV switch alone lowers the [[319]] estimate but is no No-Go — POV is an
  added capability, playback is the point.
- **Timebox:** if 1.5 days end before AC1 holds, `RESULT.md` records No-Go with the blocker as the
  reason — a spike that ends on facts is done.
- **Determinism method:** as spike 285 — one engine instance, two `q2l_capture_begin` runs with the
  same seed, a hash per stepped frame — so the result compares with the `.dm2` result.
- **AC8 is a build-time check, not a kept test:** a pinned test on `engine/` would go red the day
  [[319]] adopts the patches.

## Plan

1. D1 (hard): spike build (`build.mjs`, `build.sh` copy with `-Dmvd-client=true`, socket-stub
   patch in `patches/`) plus `harness.mjs --demo` that shows a picture → AC1.
2. D2: harness probe and `--determinism` modes measure seek, pause, POV and step hashes into
   `results/` → AC2–AC5.
3. D3: `RESULT.md` (answers with proof, patches, `q2l_state_t` changes, estimate, Go/No-Go), the
   concept's open point 6 on No-Go, and the docs test that pins the result → AC2–AC8.

## Deliverables

- **D1 — The spike build shows an MVD2 picture.** Files: `spikes/311-mvd2-wasm/build.mjs`,
  `spikes/311-mvd2-wasm/build.sh`, `spikes/311-mvd2-wasm/patches/*.patch`,
  `spikes/311-mvd2-wasm/harness.mjs`, `main.mjs`, `app/index.html`, `app/boot.js`,
  `spikes/311-mvd2-wasm/README.md`, `.gitignore` (add `spikes/311-mvd2-wasm/build/`).
  - `build.mjs` reuses `engineImageTag`, `fwd` from `scripts/engine/build.mjs` and `readUpstream`,
    `orderPatches` from `scripts/engine/lib.mjs`; it stages `engine/patches/*` followed by
    `spikes/311-mvd2-wasm/patches/*` into `spikes/311-mvd2-wasm/build/patches/`, mounts the spike
    `build.sh` over `/engine/build.sh`, and copies `q2pro.{js,wasm}` from `.engine-build/out-311`
    to `spikes/311-mvd2-wasm/build/`. The spike `build.sh` is `engine/docker/build.sh` with
    `OUT=/engine-build/out-311` and an explicit `-Dmvd-client=true`; nothing under `engine/` changes.
  - First check whether `NET_Config(NET_SERVER)` fails or only warns under Emscripten's socket
    emulation (log it into `results/`), then stub in the web branch (`os_*` or `NET_Config`)
    without real sockets; loopback stays in memory.
  - Harness mirrors `spikes/284-demo-frame-in-electron/harness.mjs` through
    `spikes/lib/engine-launch.mjs` (`resolveEngineInputs` with `engineDir` = the spike build dir,
    `launchElectron`) and `spikes/lib/engine-window.mjs`; `--demo <path.mvd2>` puts the demo into
    the engine FS, issues `demo <name>`, waits for frames and writes
    `spikes/311-mvd2-wasm/results/frame.png` plus `results/metrics.json`. It exits non-zero when
    the picture is uniform (black) or `q2l_state().demo_state` never reports playing.
  - Test: `node spikes/311-mvd2-wasm/harness.mjs --demo docs/fixtures/demos/PFAU_20221127-053327_q2dm1.mvd2` exits 0.
- **D2 — The harness measures seek, pause, POV and determinism.** Files:
  `spikes/311-mvd2-wasm/harness.mjs`, `app/boot.js`, `README.md`.
  - `--probe` (with `--demo`): through `q2l_console` and `q2l_state` (offsets per
    `engine/q2l_state_layout.json`), record `position_ms` before/after `mvdseek +30` and `mvdseek
-20`; `position_ms` over 30 steps while `mvdpause` is on and after it is off; `pov_client` /
    `pov_name` before/after `follow <other>` and `chase`. Writes `results/probe.json` (raw values +
    console lines) and never fails on a negative answer — it records it.
  - `--determinism`: the spike-285 method (one instance, two `q2l_capture_begin` runs, same seed,
    hash per stepped frame) on the MVD2; writes `results/report.json`
    `{ demo, frames, runs: [hashes[], hashes[]], equal }` with `equal` computed from the lists.
  - Test: both commands exit 0 and write their JSON.
- **D3 — The result and its pin.** Files: `spikes/311-mvd2-wasm/RESULT.md`,
  `docs/concepts/integrated-demo-player.md` (§17 point 6, only on No-Go),
  `scripts/engine/spike-result.docs.test.mjs` (new `describe` for the MVD2 spike, next to the 281 one).
  - `RESULT.md`: one section each for seek (both directions), pause, POV, determinism, each
    answering yes/no and citing its proof file in `results/`; the patches needed (files, approx.
    lines); the `q2l_state_t` changes (position from `MVD_GetDemoStatus`, pause from `mvdpause`);
    an estimate for [[319]] in story points; a line starting `Go` or `No-Go` with the reason.
  - On No-Go the reason goes into the concept's §17 point 6 and MVD2 stays in engine mode.
  - Docs test: the result has a `^(Go|No-Go)` line; every cited `results/` file exists;
    `report.json`'s `equal` matches its two hash lists and `RESULT.md` states the same verdict; the
    result names the patches, `q2l_state_t` and a point estimate.
  - Check before done (not a kept test): `git status --short engine/` is empty.

## Model Hints

- D1 → deliverable-hard: the socket stub must keep the local MVD server and the loopback client
  working while `NET_Config(NET_SERVER)` opens no sockets — a stub that silently skips the server
  path still yields a non-crashing run, so the picture and `demo_state` checks are the only guard.
- Review: → default

## Acceptance Tests

Spike: the engine runs are local (Docker + game data, the `engine` lane); the docs test runs in
`npm run check:docs`.

- AC1 → engine run `node spikes/311-mvd2-wasm/harness.mjs --demo docs/fixtures/demos/PFAU_20221127-053327_q2dm1.mvd2` (exit 0, non-uniform `results/frame.png`) (D1)
- AC2 → engine run `harness.mjs --demo … --probe` + docs `scripts/engine/spike-result.docs.test.mjs` › "every answer of the MVD2 spike cites a measurement that exists" (D2, D3)
- AC3 → same as AC2 (D2, D3)
- AC4 → same as AC2 (D2, D3)
- AC5 → engine run `harness.mjs --determinism` + docs `scripts/engine/spike-result.docs.test.mjs` › "the MVD2 determinism verdict matches its two hash lists" (D2, D3)
- AC6 → docs `scripts/engine/spike-result.docs.test.mjs` › "the MVD2 spike result names its patches, state changes and estimate" (D3)
- AC7 → docs `scripts/engine/spike-result.docs.test.mjs` › "the MVD2 spike result ends in Go or No-Go" (D3)
- AC8 → build-time check `git status --short engine/` empty (D3) — not kept as a test: it would
  fail once [[319]] adopts the patches.
- Manual residue: watching the fixture MVD2 play integrated and confirming the go/no-go — the
  verdict is the maintainer's, confirmed in the sprint review.

## Done

Spike result: Go for 319, estimate 5 story points. The spike build (`-Dmvd-client=true`, patches 0101 state + 0102 no-server-socket stub, web branch only) plays the q2dm1 MVD2 with a picture; `mvdseek` works both ways, `mvdpause` works, `follow 2` switches the POV (`chase` lands on an observer, `pov_name` stays stale: unverified), `step()` is NOT pixel-deterministic for MVD2 (`equal: false`; frame 0 differs in 202 of 45000 px, `position_ms` equal; cause unmeasured). Details and proof: `spikes/311-mvd2-wasm/RESULT.md`.

Change type: docs
Commit message: `311: spike MVD2 in the WebAssembly build - Go for 319 (seek, pause, POV work; determinism open)`
Decisions: retail data from `C:/Games/Q2Pro-full` (`Q2L_SPIKE_Q2DIR`); concept section 17 point 6 left untouched on Go (story edits it only on No-Go; maintainer confirms the verdict in the sprint review); determinism written up as measured, cause as hypothesis.
Verification (narrow gate: `test-story` = no test selected, docs lane run explicitly): prettier, `npm run lint`, `npm run typecheck` green; `vitest --config vitest.docs.config.ts scripts/engine/spike-result.docs.test.mjs` 8/8 green (AC2-AC7 tests named in Acceptance Tests); AC1-AC5 via engine runs (`harness.mjs --demo`, `--probe`, `--determinism`, all exit 0, results in `results/`); AC8 `git status --short engine/` empty. `npm run check:docs` red on a link in `docs/sprints/done/S42/sprint.md` (`../../concepts/integrated-demo-player.md`), outside this story's diff, so pre-existing. Review: default stage, 1 cycle, all findings fixed. Manual residue: watching the fixture MVD2 integrated and confirming Go - sprint review.
tiers: D 3 / hard 1 · review default · cycles 1 · agents 6
