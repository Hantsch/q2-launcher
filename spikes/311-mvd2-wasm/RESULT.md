# Story 311 D3 - result: MVD2 in the WebAssembly build

Harness: `harness.mjs` (see `README.md`), demo `docs/fixtures/demos/PFAU_20221127-053327_q2dm1.mvd2`, SwiftShader, canvas
300x150. `mvd-client` is already on in the shipped build. An MVD demo is not `cls.demo`: `demo` hands it to the local MVD
server (`mvdplay`) and the client watches it as a loopback client.

## Picture

Yes. The spike build plays the fixture and renders a picture (`results/frame.png`, `results/metrics.json`: `timeToPlayingMs`
180, 901 distinct colours, `demo_state` 2 after patch 0101; without it an MVD demo reports `demo_state` none).

## Seek

Yes, both directions. `mvdseek` takes **seconds** and is relative with a sign (`Com_ParseTimespec`). `mvdseek +30` moved
`position_ms` 8300 to 38700 after 5 steps; `mvdseek -20` moved 40200 to 20600 (`results/probe.json`, `seek`). A seek takes
several steps to settle, not one.

## Pause

Yes. `mvdpause` toggles: `position_ms` stayed constant over 30 steps while paused and advanced 3000 ms in 30 steps after the
second `mvdpause` (`results/probe.json`, `pause`).

## POV

Partly. `follow 2` changed `pov_client` 0 to 2 (the probe tried `follow 1` and `follow 2`; only 2 changed it); `chase` with no argument went to client 20
`[MVDSPEC]`, an observer (`results/probe.json`, `pov`). `pov_name` stayed `lamb shanker` after `follow 2`.
Hypothesis, not verified: `q2l_bridge.c` reads `cl.clientinfo[pov].name` and the name is stale or the slot's configstring
is not the followed player's. A failing POV alone lowers the estimate and is no No-Go.

## Determinism

No. Two runs from the same seek target (`mvdseek 10`, same seed 1, same start state) differ in 120 of 120 sampled frames
(`results/report.json`: `equal` false; 113 of 120 hashes distinct within one run, which is expected for moving video).
Measured: `position_ms` is identical per frame in both runs (`positions` in `report.json`), so the server clock is not the
cause. Measured: frame 0 of the two runs differs in only 202 of 45000 pixels (0.45 percent), inside the box
(9,53)-(137,148) in GL coordinates (bottom left, `firstFrameDiff`). Hypothesis, not verified: a small effect there that the
seed does not control (an MVD server or overlay element not driven by `_q2l_capture_begin`, or a HUD/chase text). The
285 method on a `.dm2` in this harness was not rerun.

Consequence: a byte-hash golden test, as used for `.dm2` (story 285), cannot cover MVD2 until that source is found.
Hypothesis, not measured: the difference does not block the player's `step()` or capture, and a recorded MVD2 export
would not be bit-reproducible. The effect of this difference on export and playback is not measured. A tolerance
comparison or the masked region would be needed for tests.

Determinism verdict: not equal

## Engine patches for story 319

Both spike patches are confined to the web branch (`spikes/311-mvd2-wasm/patches/`):

- `0101-web-q2l-state-reports-mvd-demo-playback.patch`, 34 lines, `src/unix/q2l_bridge.c` (about 24 added lines under
  `USE_MVD_CLIENT`).
- `0102-web-no-server-sockets-loopback-only.patch`, 28 lines, the web `NET_Config` path (stub so no server socket is opened).
- Still needed, not written: a real bridge change for POV (`pov_name` from the followed slot) and exposing seek, pause and
  follow as bridge calls or console commands for the player (`mvdseek`, `mvdpause`, `follow` work as console commands today).

## q2l_state_t changes

No struct layout change was needed (the `_Static_assert` offsets stay). Fields now filled for MVD playback:
`position_ms` from `MVD_GetDemoStatus` (`framenum * 100`, demo frames of 100 ms), `frames_read`, `file_progress`, `paused`
from `mvdpause` (`mvd_paused`), `demo_state` playing or loading from `cls.state` and the loopback address. `pov_client` was
already right; `pov_name` is the open item above.

## NET_Config finding

With `NET_Config(NET_SERVER)` and real sockets, `socket()` works but setting non-blocking fails with EINVAL and
`NET_OpenServer` only warns "Couldn't open server UDP port" (`results/net-config-check.log`). The default build therefore
uses stub patch 0102: no server socket, loopback in memory. Playback does not depend on it.

Estimate for 319: 5 story points

Go. Picture, seek in both directions and pause work with patches confined to the web branch; POV is partial and
determinism fails, both noted above for 319 (hash goldens for MVD2 need a tolerance or a source fix).
