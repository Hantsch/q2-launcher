# Spike 311 - MVD2 demos in the WebAssembly build

Throwaway (story 311): can the integrated Q2PRO WebAssembly engine play an MVD2 demo? Q2PRO plays
MVD2 not in the client but through a local MVD server: `demo <name>.mvd2` turns into
`mvdplay --replace @@ "/demos/<name>"`, the built-in MVD game starts (`sv.state == ss_broadcast`)
and the client connects to it over the in-memory loopback. Nothing here is imported by `src/`, and
nothing writes `resources/engine/` or changes `engine/`.

## What the spike adds on top of `engine/patches/`

- `patches/0101-web-q2l-state-reports-mvd-demo-playback.patch` - `q2l_state().demo_state` reports
  `playing` for an MVD demo only when `MVD_GetDemoStatus` sees the local MVD server reading a demo
  **and** the client is `ca_active` on a loopback address; `frames_read`, `position_ms` (frames x
  100), `file_progress` and `paused` come from the same call. Without it an MVD demo reads `none`,
  because `cls.demo` is not used.
- `patches/0102-web-no-server-sockets-loopback-only.patch` - in the web build `NET_Config(NET_SERVER)`
  opens no server socket and prints `q2l: NET_Config(NET_SERVER) stubbed, loopback only`. The cvar
  `q2l_net_server 1` opens them anyway, to observe the socket emulation. The client sockets
  (`NET_CLIENT`) are unchanged.
- `build.sh` - `engine/docker/build.sh` with `OUT=/engine-build/out-311` and an explicit
  `-Dmvd-client=true` (the option defaults to true, so the shipped build already compiles the MVD
  client).

## Prerequisites

- Docker (the build runs in the pinned engine image, as `npm run engine:build`).
- Game data: a retail install in `Q2L_SPIKE_Q2DIR` (needs `baseq2/pak0.pak`; the MVD2 fixture is
  recorded on q2dm1, so the shareware cache from `npm run engine:data` is not enough).
- Run from Windows (`node` via `cmd.exe` from WSL), like `npm run engine:smoke`.

## Commands

```
node spikes/311-mvd2-wasm/build.mjs [--opt=O0|O1|O2]
set Q2L_SPIKE_Q2DIR=C:/Games/Q2Pro-full
node spikes/311-mvd2-wasm/harness.mjs --demo docs/fixtures/demos/PFAU_20221127-053327_q2dm1.mvd2
```

`build.mjs` stages `engine/patches/*` and `patches/*` into `build/patches/` (one order, checked by
`orderPatches`), runs the container with the spike `build.sh` and copies `q2pro.{js,wasm}` from
`.engine-build/out-311/` to `build/` (git-ignored).

Harness flags:

| Flag                 | Effect                                                                |
| -------------------- | --------------------------------------------------------------------- |
| `--demo <path.mvd2>` | required; relative to the repo root                                   |
| `--seconds <n>`      | how long to play after `demo_state` first reads `playing` (default 8) |
| `--net-server`       | sets `q2l_net_server 1`: the server sockets are opened, not stubbed   |

Exit 0 when all hold: `demo_state` reads `playing` within 20 s; the final frame is not uniform
(luma spread >= 8 and >= 64 distinct colours); `frames_read` advanced while playing; the console
shows the `q2l: NET_Config(NET_SERVER)` line (only `SV_InitGame` reaches it, so the local server was
started); no CSP violation or engine error. Exit 1 when a check fails, 2 on a usage or setup error.

Measuring modes (instead of the plain check; each writes its JSON and exits 0 whether the answer is
positive or negative, 1 only on a crash or timeout):

| Flag                                    | Effect                                                                                                                                                                                                              |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--probe`                               | stepped (`q2l_step`, 100 ms): `position_ms` around `mvdseek +30` / `-20` (seconds), over 30 steps with `mvdpause` on and off, `pov_client`/`pov_name` around `follow <id>` and `chase`; writes `results/probe.json` |
| `--determinism [--frames N] [--seed N]` | one engine, two `q2l_capture_begin` runs (SwiftShader) from `mvdseek 10`, a SHA-256 per stepped frame (default 120 frames, seed 1); writes `results/report.json` with `equal`                                       |

Results in `results/`: `frame.png`, `metrics.json` (picture stats, first/last `q2l_state`, the
console's MVD/loopback lines, failures), `console.log` (all engine output) and
`net-config-check.log` (the `--net-server` observation).

## Extending

`app/boot.js` exposes `window.q2l` - `engine`, `console(text)` (returns the printed lines) and
`state()` (decodes `q2l_state` through `engine/q2l_state_layout.json`). A further mode is one entry
in `MODES` in `harness.mjs` and a handler of the same name in `MODES` in `main.mjs`; the page reads
the mode from `data/config.json`.
