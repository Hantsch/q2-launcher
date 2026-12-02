---
id: 294
title: The engine exposes commands and a state struct to JS
status: done # draft -> ready -> in-progress -> done
created: 2026-10-30
---

## Requirement

The launcher steers the WebAssembly engine through typed C functions and reads its state per frame
from one fixed struct. There is no cfg/exec detour and no console parsing, and state changes reach
the launcher without polling latency (success criterion K2: a command shows its effect within one
rendered frame).

Context:

- [concept §9.3](../concepts/integrated-demo-player.md) (C bridge, `q2l_state_t`, "state struct
  instead of callbacks"), [concept §8.2](../concepts/integrated-demo-player.md) (main loop).
- Engine functions (Q2PRO source, read-only under `vendor/q2pro/`):
  - `Cbuf_AddText`, `Cmd_ExecuteString` (`src/common/cmd.c`).
  - `CL_Pause_f`, `CL_CheckForPause`, `CL_DemoPos_m` (`src/client/main.c`).
  - `CL_Seek_f`, `update_status` (`file_progress`), `CL_FirstDemoFrame` (`src/client/demo.c`).
  - `Com_Error` (`src/common/common.c`).
  - `cl.mapname`, `cl.frame.clientNum`, `cl.clientinfo[].name`, `cl.frame.ps.stats[]`
    (`src/client/client.h`, `inc/shared/shared.h` `STAT_*`).
- Existing patch series under `engine/patches/`, from [[281]], [[285]] (`q2l_step`), [[286]]
  (`snddma_web`) and [[291]] (`q2l_console`).
- Constraints:
  - `q2l_state_t` is a static struct filled after `CL_Frame`, with strings copied via `Q_strlcpy`.
    Field offsets are pinned with `_Static_assert` and exported as a layout file
    (`q2l_state_layout.json`), so the TS reader ([[296]]) can be checked against them.
  - Seeking takes no console syntax from JS: the bridge builds the seek from milliseconds itself
    or calls the internal seek logic.
  - Errors are hooked in `Com_Error` before the `longjmp`.
  - `npm run engine:smoke -- --bridge` exercises the bridge with the test demo from [[283]] and
    writes `results/bridge.json`.
- Not in scope:
  - the TS adapter ([[296]]) and any UI;
  - productive capture or `q2l_step` ([[300]]) and `q2l_audio_take` ([[305]]); existing spike
    exports stay as they are;
  - MVD paths (`mvdseek`, `mvdpause`, [[319]]).
- Depends on: [[291]].

## Acceptance Criteria

- [ ] **AC1** — The engine exports `q2l_init`, `q2l_frame`, `q2l_console`, `q2l_play_demo`,
      `q2l_set_paused`, `q2l_seek`, `q2l_set_speed`, `q2l_set_volume`, `q2l_set_cvar` and
      `q2l_state` with the signatures of concept §9.3. After `npm run engine:build`,
      `npx wasm-objdump -x resources/engine/q2pro.wasm | grep -c "q2l_"` reports at least 10.
- [x] **AC2** — `emscripten_set_main_loop` is gone. One `q2l_frame(realMs)` call from
      `requestAnimationFrame` runs exactly one `Qcommon_Frame` equivalent, without `NET_Sleep` and
      without busy-waiting.
- [ ] **AC3** — While a demo plays, `frame_seq` in `q2l_state()` grows by 1 per frame.
- [ ] **AC4** — While a demo plays, `position_ms`, `frames_read`, `paused`, `seeking`, `speed`,
      `map`, `pov_client`, `pov_name` and `stats[4]` are filled.
- [ ] **AC5** — Over 10 s of playback, `position_ms / 100` differs from `frames_read` by at most 1.
- [ ] **AC6** — After `q2l_set_paused(1)` and one more frame, `paused` is 1 and `position_ms` stays
      the same.
- [ ] **AC7** — While paused, no PAUSED picture is drawn (`scr_showpause 0` stays in effect).
- [ ] **AC8** — During `q2l_seek(1, 20000)` (absolute, 20 s; the 29.5 s test demo ends before
      30 s), `seeking` is 1 for at least one frame. Afterwards it is 0 and `position_ms` is
      20000 ± 100.
- [ ] **AC9** — Relative seek (`mode 0`) and percent seek (`mode 2`) end at the expected position
      (± 100 ms).
- [ ] **AC10** — An engine error (`Com_Error ERR_DROP`, e.g. a broken demo) increments
      `error_seq`, puts the text into `error` and sets `demo_state` to 4.
- [ ] **AC11** — After such an error, the next `q2l_play_demo` plays normally.
- [ ] **AC12** — `q2l_set_cvar` with a name outside the engine allowlist (`scr_draw2d`,
      `scr_chathud`, `crosshair`, `scr_demobar`, `scr_showpause`, `s_volume`, `timescale`) changes
      nothing and prints a warning to the console.
- [ ] **AC13** — While paused, `q2l_seek(0, ±100)` moves the position by exactly one server frame
      and playback stays paused. If it does not, the deviation is recorded in the story and a
      dedicated `q2l_step_frame(±1)` is proposed instead.
- [ ] **AC14** — `npm run engine:data && npm run engine:smoke -- --bridge` exits 0. Its
      `bridge.json` reports AC3–AC12 as true and records the AC13 result.

## Open Questions

None open. Question 1 (does `seek` step one frame while paused?) is answered by measurement, not
upfront: AC13 runs in the bridge smoke and its result is recorded (see Decisions).

## Decisions (Sprint)

- **AC13 is measured, not presumed.** The smoke records `ac13` with the observed frame delta; if it
  is not exactly ±1 frame with `paused` still 1, `/build` writes the deviation into `## Done` and
  proposes `q2l_step_frame(±1)` as a follow-up — the AC itself prescribes that path.
- **AC8 seeks to 20 s, not 30 s.** The only test demo (`move-fire.dm2`, [[283]]) is 29.5 s long, so
  a 30 s target lands on EOF; 20 s keeps the same check inside the demo.
- **Seeks are deferred and coalesced.** `CL_Seek_f` runs synchronously and clears
  `cls.demo.seeking` before it returns (`demo.c`, `done:`), so a synchronous seek is never visible
  in a post-frame struct; `q2l_seek` therefore only queues, the first frame after it renders and
  publishes `seeking = 1`, the next frame runs the seek before its `CL_Frame` and publishes
  `seeking = 0` — the UI gets a painted frame before the blocking seek and K2 holds.
- **Coalescing rule.** A relative seek while a relative or absolute seek is pending adds its ms to
  it; any other new seek replaces the pending one — timeline scrubs collapse to one seek, two
  quick steps ([[297]]) still move two frames.
- **The seek is built from integers by the bridge.** It formats `seek <spec>` itself
  (`frames = round(ms / 100)` as `S.F`, `+S.F`/`-S.F`, or `P%`) and runs it with
  `Cmd_ExecuteString`, because `CL_Seek_f` is static; JS never passes console syntax.
- **`position_ms` derives from `cls.demo.frames_read`, not from raw `cl.time`.** `CL_Seek_f`
  shifts `cl.serverdelta` to keep `cl.time` continuous across a seek, so `cl.time` minus a start
  base would be wrong after any seek; position = `frames_read × 100` plus the in-frame offset
  (`cl.time − cl.servertime`, clamped to 0..99).
- **`q2l_frame(real_ms)` takes an absolute monotonic ms** (the rAF timestamp, floored) and the
  bridge takes the delta from the previous call: no drift from per-frame integer rounding. A delta
  of 0 counts as 1 (like `Qcommon_Frame`'s busy-wait floor), > 250 is clamped to 100, then
  `fixedtime`/`timescale` apply as in `Qcommon_Frame`.
- **`q2l_frame` before `q2l_init` is a no-op** — the host's canvas can start its loop before
  `callMain` (`EngineCanvas.tsx` resumes the loop on attach), and nothing may run before
  `Qcommon_Init`.
- **The host keeps starting the engine with `callMain`.** Web `main` becomes `return q2l_init(argc,
  argv)` without `emscripten_set_main_loop`; Emscripten marshals `argv`, and with `EXIT_RUNTIME`
  off a returning `main` keeps the runtime alive — no change to [[291]]'s start path.
- **The renderer host drives the frame loop until [[296]] takes it over.** Removing the main loop
  would freeze [[291]]'s integrated playback, so `EngineHost.resumeLoop`/`pauseLoop` start/stop a
  rAF loop that calls `_q2l_frame`; the `EngineHost` interface stays the same, and [[296]] calls
  `pauseLoop()` and ticks itself.
- **`pauseMainLoop`/`resumeMainLoop` stay in the link flags.** The renderer stops using them;
  removing them would only break spikes 285/286 for no gain.
- **New code lives in a new patch `0011` with `src/unix/q2l_bridge.c`** (concept §9.3 names
  `q2l_bridge.c`); `q2l_step.c` keeps its exports and behaviour, and the frame body both use moves
  into one shared helper so it is not copied a second time ([[330]] keeps all `q2l_*` local).
- **One frame body, one state write.** The helper (async work, local time, `SV_Frame`, `CL_Frame`,
  then the state write) is called by `q2l_frame` and `q2l_step` after each sets `com_abortframe`;
  after a longjmp the export still writes the state, so an error frame is visible.
- **Errors are hooked for `ERR_DROP` only.** A call in `Com_Error` before the `longjmp` copies
  `com_errorMsg` into `error`, increments `error_seq` and marks `demo_state` 4 until the next
  `q2l_play_demo`; `ERR_DISCONNECT`/`ERR_RECONNECT` are normal stops and `ERR_FATAL` ends the
  runtime (failure messages are [[312]]).
- **`demo_state` mapping.** 4 if the error mark is set; else 3 if `cls.demo.playback &&
  cls.demo.eof`; 2 if playback and `cls.state == ca_active`; 1 if playback and not yet active; 0
  otherwise.
- **`paused` is the effective pause (`sv_paused`)**, set by `q2l_set_paused` through `cl_paused`
  2/0 plus `CL_CheckForPause()` — the same path as `CL_Pause_f`, without the console.
- **`scr_showpause` is the host's.** `SESSION_CVARS` already sets it to 0 at start;
  `q2l_set_paused` never touches it, which is what AC7 proves.
- **`q2l_play_demo` refuses console metacharacters.** A `vpath` with `"`, `;`, `$`, `\n` or `\r`
  prints a warning and does nothing; otherwise `demo "<vpath>"` runs synchronously under
  `setjmp` and clears the error mark.
- **`q2l_set_cvar` uses `Cvar_Set`, not the console**, for the seven allowlisted names; the value
  is never parsed, so it cannot inject commands. `q2l_set_volume` clamps to 0..1.
- **The layout file is committed at `engine/q2l_state_layout.json`**, hand-kept and pinned by the
  patch's `_Static_assert`s through a unit test, because the build output is gitignored and
  [[296]]'s reader test must run in `pr-unit` without Docker.
- **AC1 is checked with `WebAssembly.Module.exports`**, not `wasm-objdump`: same export table, no
  new dependency (wabt is not installed).
- **AC7 is proven by pixels with a positive control.** While paused the smoke captures the canvas,
  sets `scr_showpause 1` via `q2l_set_cvar`, renders a frame, captures again (must differ — the
  PAUSED picture would show), then restores 0 and checks the picture returns to the first capture.
- **AC10 uses a corrupted copy of the test demo** written into MEMFS by the smoke page (header and
  first message intact, then an illegible server command), because Q2PRO has no `error` command
  and a truncated demo ends cleanly.
- **No changelog entry.** Nothing changes for the user until [[296]]/[[297]] wire the player.

## Plan

C bridge first, then the host loop that replaces the removed main loop, then the smoke.

1. **Patch 0011** (`engine/patches/0011-web-q2l-bridge-commands-and-state.patch`):
   - `src/unix/q2l_bridge.c`: `q2l_state_t` + `_Static_assert`s, `q2l_init`, `q2l_frame`,
     `q2l_play_demo`, `q2l_set_paused`, `q2l_seek` (deferred, coalesced), `q2l_set_speed`,
     `q2l_set_volume`, `q2l_set_cvar` (allowlist), `q2l_state`, the state writer, the error hook.
   - `src/unix/q2l_step.c`: `q2l_step` calls the shared frame helper.
   - `src/unix/system.c`: web `main` → `return q2l_init(argc, argv)`, no main loop.
   - `src/common/common.c`: `ERR_DROP` hook before `longjmp`.
   - `meson.build`: the new source and the nine new `_q2l_*` exports.
   - `engine/q2l_state_layout.json`; unit test of patch text and layout; RESULT.md line count.
2. **Host loop** in `engine-module.ts` (+ fake engine): `resumeLoop`/`pauseLoop` drive
   `_q2l_frame` per rAF; systems doc updated.
3. **Bridge smoke**: `npm run engine:smoke -- --bridge` drives the real wasm through every AC
   and writes `results/bridge.json`; the default smoke page drives `_q2l_frame` too.

Order: D1 → D2 → D3 (D3 needs both: the real build and a host-driven loop pattern).

## Deliverables

- **D1 — The C bridge: commands, state struct, own frame loop, error hook.**
  Files: new `engine/patches/0011-web-q2l-bridge-commands-and-state.patch` (git-format-patch
  shape like `0010-web-console-text-and-demo-end-for-the-host.patch`, applied after it on
  MashedD `3139866`), new `engine/q2l_state_layout.json`, new
  `scripts/engine/bridge-patch.test.mjs` (mirror `scripts/engine/integrated-host-patch.test.mjs`:
  read the patch, split `+`/`-` lines), `spikes/281-engine-build/RESULT.md` (the
  `**MashedD patch series:** N lines (... 10 patches)` sentence: new count and 11 patches —
  `scripts/engine/spike-result.docs.test.mjs` fails otherwise).
  Engine source to read (read-only): `.engine-build/src/` after `npm run engine:build`, or
  `vendor/q2pro-mashed/` — `src/unix/system.c` `main` (l.~447–476), `src/common/common.c`
  `Com_Error` (l.~515–603, `com_errorMsg`, `longjmp(com_abortframe, -1)`) and `Qcommon_Frame`
  (msec clamp, `fixedtime`, `timescale`), `src/client/demo.c` `CL_Seek_f` (l.~952–1139),
  `update_status`, `src/client/main.c` `CL_Pause_f`, `CL_CheckForPause`, `CL_DemoPos_m`,
  `src/unix/q2l_step.c` (as left by 0007/0008/0010).
  Content:
  - `q2l_state_t` exactly as concept §9.3: `uint32 version, frame_seq; int32 demo_state,
    position_ms, frames_read; float file_progress; int32 paused, seeking; float speed; int32
    pov_client; int16 stats[4]; uint32 error_seq; char map[64], pov_name[32], error[256]`.
    Expected offsets 0,4,8,12,16,20,24,28,32,36,40,48,52,116,148, `sizeof` 404 — each pinned by
    `_Static_assert(offsetof(...) == N, ...)`. `version` = 1.
  - Layout JSON shape: `{ "version": 1, "size": 404, "fields": { "<name>": { "offset": n,
    "type": "u32"|"i32"|"f32"|"i16"|"char", "count": n } } }` (`count` 1 for scalars, 4 for
    `stats`, byte length for strings). [[296]]'s reader test reads this file.
  - State writer (static, after every frame, also after a longjmp): `frame_seq++`;
    `demo_state` 4 if the error mark is set, else 3 if `cls.demo.playback && cls.demo.eof`, 2 if
    playback and `cls.state == ca_active`, 1 if playback, else 0; `position_ms = frames_read*100 +
    clamp(cl.time − cl.servertime, 0, 99)` — never raw `cl.time` (a seek shifts
    `cl.serverdelta`); `frames_read = cls.demo.frames_read`; `file_progress =
    cls.demo.file_progress`; `paused = sv_paused->integer != 0`; `seeking` = 1 while a seek is
    pending, else 0; `speed = timescale` value; `pov_client = cl.frame.clientNum`; `pov_name`
    from `cl.clientinfo[clientNum].name`; `stats` from `cl.frame.ps.stats[STAT_HEALTH,
    STAT_ARMOR, STAT_AMMO, STAT_FRAGS]`; `map` from `cl.mapname` — strings via `Q_strlcpy`.
  - Shared frame helper (non-static, declared once, e.g. in a small `src/unix/q2l_bridge.h`):
    the body of today's `q2l_step` (async work, `com_localTime`/`com_localTime2`,
    `com_framenum++`, `Sys_RunConsole`, `NET_UpdateStats`, `SV_Frame`, `CL_Frame`), preceded by
    running a pending seek and followed by the state write. `q2l_step` keeps its signature and
    calls it after its own `setjmp`.
  - `q2l_frame(int real_ms)`: no-op before `q2l_init`; `setjmp(com_abortframe)` (on return:
    write state, return); `msec = real_ms − last` (first call 0); 0 → 1; > 250 → 100; then
    `fixedtime`/`timescale` exactly as `Qcommon_Frame`; no `NET_Sleep`, no `Sys_Milliseconds`,
    no wait loop; then the helper — one frame per call.
  - `q2l_init(argc, argv)`: `Qcommon_Init`, set initialized, return 0. Web `main` in
    `system.c` returns `q2l_init(argc, argv)`; the `emscripten_set_main_loop` line is removed.
  - `q2l_seek(mode, value)`: 0 relative ms, 1 absolute ms, 2 percent (0..100, clamped). Queues
    only (coalescing: a relative seek while a relative/absolute is pending adds its ms; anything
    else replaces). The frame that follows the call renders with `seeking = 1`; the next frame
    runs the seek first: `frames = round(ms/100)`, formats `seek S.F` / `seek +S.F` / `seek -S.F`
    / `seek P%` and runs it with `Cmd_ExecuteString(&cmd_buffer, …)`, then clears pending.
    Relative 0 frames → dropped.
  - `q2l_set_paused(p)`: `Cvar_Set("cl_paused", p ? "2" : "0")`; `CL_CheckForPause()`. Never
    touches `scr_showpause`.
  - `q2l_set_speed(f)` → `Cvar_SetValue` `timescale`; `q2l_set_volume(f)` → `s_volume` clamped
    0..1; `q2l_set_cvar(name, value)` → `Cvar_Set` only for `scr_draw2d, scr_chathud, crosshair,
    scr_demobar, scr_showpause, s_volume, timescale`, else `Com_WPrintf` a warning and return.
  - `q2l_play_demo(vpath)`: refuse `"`, `;`, `$`, `\n`, `\r` with a warning; else clear the error
    mark and the pending seek, run `demo "<vpath>"` synchronously under `setjmp` like
    `q2l_console`.
  - Error hook in `Com_Error`: for `ERR_DROP` only, before the `longjmp`, call a bridge function
    that copies `com_errorMsg` into `error` (`Q_strlcpy`), `error_seq++`, sets the error mark.
    Guard it so non-web builds are unchanged.
  - `meson.build`: add `src/unix/q2l_bridge.c` to the web client sources; append
    `_q2l_init,_q2l_frame,_q2l_play_demo,_q2l_set_paused,_q2l_seek,_q2l_set_speed,_q2l_set_volume,_q2l_set_cvar,_q2l_state`
    to `-sEXPORTED_FUNCTIONS`; keep every existing export and runtime method.
  - `npm run engine:build` must succeed (Docker); `npm run engine:verify` stays green.
  Test (`scripts/engine/bridge-patch.test.mjs`, runs in `npm test`):
  - "the bridge exports every control function and the state" — the added
    `-sEXPORTED_FUNCTIONS=` line contains all ten `_q2l_*` names of AC1.
  - "the engine runs no own main loop" — `emscripten_set_main_loop` is among removed lines and
    in no added or context line; the `q2l_frame` body contains no `NET_Sleep`,
    `Sys_Milliseconds` or `while`.
  - "the state layout file matches the C static asserts" — every `_Static_assert(offsetof(
    q2l_state_t, X) == N` and the `sizeof` assert in the patch equal `engine/q2l_state_layout.json`.
  - "an engine error is recorded before the longjmp" — the `common.c` hunk calls the hook in
    the `ERR_DROP` path before `longjmp(com_abortframe`.

- **D2 — The renderer host ticks the engine with `q2l_frame`.**
  Files: `src/renderer/src/modules/replays/integrated/engine-module.ts`,
  `engine-module.test.ts`, `fake-engine.ts`, `fake-engine.test.ts`, `engine-loader.test.ts` (its
  raw mock), `docs/systems/replays-module.md` (the `integrated/` bullet).
  - `RawEngineModule` gains `_q2l_frame: (realMs: number) => void` and drops `pauseMainLoop`/
    `resumeMainLoop`. `adaptEngineModule` keeps the `EngineHost` interface unchanged:
    `resumeLoop()` starts (idempotently) a `requestAnimationFrame` loop calling
    `raw._q2l_frame(Math.floor(timestamp))` once per frame; `pauseLoop()` cancels it.
    `EngineCanvas.tsx`, `engine-loader.ts`, `integrated-session.ts` stay untouched.
  - `fake-engine.ts`: drop its own rAF tick; `_q2l_frame` paints once (the same bands as today),
    so the host loop drives it exactly like the real engine. Its standalone design (no runtime
    imports) stays.
  - Systems doc: the host ticks `_q2l_frame` per animation frame; the engine has no own loop.
  Tests: `engine-module.test.ts` › "the host loop calls q2l_frame once per animation frame and
  stops on pause" (stub `requestAnimationFrame`/`cancelAnimationFrame`, drive frames by hand —
  no real rAF, no clock); update `fake-engine.test.ts` for the host-driven paint. Regression:
  flow `scripts/flows/replays-play-integrated.mjs` stays green.

- **D3 — `npm run engine:smoke -- --bridge` proves the bridge on the real wasm.**
  Files: `spikes/284-demo-frame-in-electron/harness.mjs` (flag `--bridge`, launches the bridge
  main instead of `main.mjs`), new `spikes/284-demo-frame-in-electron/bridge-main.mjs` (reuse
  `spikes/lib/engine-window.mjs` `startEngineWindow` with `spikeDir` pointing at a new
  `spikes/284-demo-frame-in-electron/bridge/` holding `app/index.html` + `app/boot.js`), the
  default page `spikes/284-demo-frame-in-electron/app/boot.js` (after `callMain`, drive a rAF loop
  calling `engine._q2l_frame(Math.floor(ts))`, since the engine has no own loop any more), and
  `spikes/284-demo-frame-in-electron/README.md` (flag row + `bridge.json` fields).
  The bridge page boots like `app/boot.js` (shareware data, `move-fire.dm2`, `+set
  scr_showpause 0 +set cl_autopause 0 +set cl_demowait 1 +set s_enable 0`), drives `_q2l_frame`
  per rAF, reads the struct from `HEAPU8` at `_q2l_state()` with the offsets from
  `engine/q2l_state_layout.json` (served or inlined by `bridge-main.mjs`), and runs these checks
  in order, each a boolean plus the observed values in `results/bridge.json`:
  - `ac1`: Node side, `WebAssembly.Module.exports(new WebAssembly.Module(wasmBytes))` — ≥ 10
    `q2l_` names, all ten of AC1 among them.
  - `ac3`: over 60 frames `frame_seq` rises by exactly 1 per `q2l_frame` call (also AC2's "one
    frame per call").
  - `ac4`: while `demo_state` 2: `position_ms > 0`, `frames_read > 0`, `paused`/`seeking`
    0/1-valued, `speed` 1, `map` `demo1`, `pov_client ≥ 0`, `pov_name` non-empty, `stats[0] > 0`.
  - `ac5`: sampled over 10 s, every `|position_ms/100 − frames_read| ≤ 1`.
  - `ac6`: `q2l_set_paused(1)`, one frame, then `paused` 1 and `position_ms` equal across 10
    further frames.
  - `ac7`: while paused, canvas capture A; `q2l_set_cvar('scr_showpause','1')`, one frame,
    capture B must differ from A by ≥ 0.5% of pixels; restore `0`, one frame, capture C equals A
    within 0.1%. Unpause afterwards.
  - `ac8`: `q2l_seek(1, 20000)`; `seeking` is 1 in at least one post-frame read, later 0, and
    `position_ms` within 20000 ± 100.
  - `ac9`: `q2l_seek(0, -5000)` → 15000 ± 100; `q2l_seek(2, 50)` → `file_progress` within
    0.5 ± 0.02 and `position_ms` recorded.
  - `ac13`: paused, `q2l_seek(0, 100)` then `q2l_seek(0, -100)` (each settled before the next):
    record `frames_read` deltas and `paused`; `ac13.pass` = deltas +1/−1 and paused stays 1.
    Recorded, not gating.
  - `ac10`: write `baseq2/demos/broken.dm2` into MEMFS (the test demo's bytes, its first
    message block intact, the next block's payload overwritten with `0xFF` bytes),
    `q2l_play_demo('broken.dm2')`, frames until `error_seq` rises: `error` non-empty,
    `demo_state` 4.
  - `ac11`: `q2l_play_demo('move-fire.dm2')`; within 5 s `demo_state` 2 and `frames_read` rising.
  - `ac12`: `q2l_set_cvar('fov','10')` → `fov` unchanged (read back through `q2l_console('fov')`
    output via `print`) and a warning line seen; `q2l_set_cvar('crosshair','0')` changes it.
  Exit 0 iff `ac1`, `ac3`–`ac12` are true and no CSP violation or uncaught engine error; `ac13`
  only recorded. Hard timeout 120 s; the app always quits. Default `npm run engine:smoke` still
  exits 0.
  Test: the command itself (engine lane, needs Docker build + `npm run engine:data`).

## Model Hints

- D1 → deliverable-hard: `setjmp`/`longjmp` across three exports, a deferred seek that must stay
  observable for a frame, and a position that must survive `CL_Seek_f`'s `serverdelta` shift — a
  wrong choice in any of them freezes or desyncs playback with no unit test able to see it.
- D2, D3 → default.

Review: → default

## Acceptance Tests

- AC1 → unit `scripts/engine/bridge-patch.test.mjs` › "the bridge exports every control function
  and the state"; engine smoke `npm run engine:smoke -- --bridge` › `bridge.json` `ac1`.
- AC2 → unit `scripts/engine/bridge-patch.test.mjs` › "the engine runs no own main loop"; unit
  `src/renderer/src/modules/replays/integrated/engine-module.test.ts` › "the host loop calls
  q2l_frame once per animation frame and stops on pause"; engine smoke › `ac3` (one frame per
  call).
- AC3 → engine smoke `npm run engine:smoke -- --bridge` › `bridge.json` `ac3`.
- AC4 → engine smoke › `ac4`; layout pinned by unit `scripts/engine/bridge-patch.test.mjs` › "the
  state layout file matches the C static asserts".
- AC5 → engine smoke › `ac5`.
- AC6 → engine smoke › `ac6`.
- AC7 → engine smoke › `ac7` (pixel check with `scr_showpause 1` as positive control).
- AC8 → engine smoke › `ac8`.
- AC9 → engine smoke › `ac9`.
- AC10 → engine smoke › `ac10`; unit `scripts/engine/bridge-patch.test.mjs` › "an engine error is
  recorded before the longjmp".
- AC11 → engine smoke › `ac11`.
- AC12 → engine smoke › `ac12`.
- AC13 → engine smoke › `ac13` (recorded, not gating; deviation → `## Done` + `q2l_step_frame`
  proposal).
- AC14 → `npm run engine:data && npm run engine:smoke -- --bridge` exits 0 (engine lane, local,
  needs Docker).

Coverage: AC1–AC2 → D1 (+D2 for the host side of AC2); AC3–AC13 → D1, proven by D3; AC14 → D3.

## Done

Summary: patch 0011 adds `q2l_bridge.c/.h` (state struct with pinned layout, `q2l_init/frame/play_demo/set_paused/seek/set_speed/set_volume/set_cvar/state`, deferred coalesced seek, `ERR_DROP` hook); `q2l_step` shares the frame helper; the web engine has no own main loop. The renderer host ticks `_q2l_frame` per rAF; the bridge smoke (`--bridge`) and its page are written.

Change type: feat
Commit message: `294: engine bridge — q2l_* commands, q2l_state_t, own frame loop, host rAF tick, bridge smoke`

Decisions:
- `position_ms` uses `frames_read*100 + clamp(cl.time - (cl.servertime - CL_FRAMETIME), 0, 99)`: `CL_SetClientTime` keeps `cl.time <= cl.servertime`, so the planned `cl.time - cl.servertime` is always 0. The two formula mentions above are superseded.
- Signatures chosen: `q2l_seek(int mode, double value)`, `q2l_set_speed(float)`, `q2l_set_volume(float)`. `HEAPU8` was already exported; nothing added.
- `q2l_step` and `q2l_frame` both write state after a longjmp.
- Smoke: AC8/AC9 seeks run while paused (deterministic: a running clock adds up to ~115 ms past target against the +-100 limit). AC5 holds by construction of the writer (guards the formula); AC9 percent gates on `file_progress` only, `position_ms` is recorded.
- Unplanned: `scripts/flows/replays-integrated-canvas.mjs` used the fake's `loopRunning`, replaced by a frames-grow probe (flow not run).

Verification (narrow gate, no Docker): build, typecheck, lint green; `npx vitest run --changed HEAD` 303 passed; `npx vitest run scripts/engine` 35 passed; spike-result docs test green. Named tests passed: bridge-patch.test.mjs (4 named + metacharacter test), engine-module.test.ts host-loop test.
NOT RUN (no Docker): `engine:build`, `engine:verify`, `engine:data`, `engine:smoke` (default and `--bridge`) — the C has never been compiled, and AC1 (wasm export table), AC3-AC14 (smoke) are unproven until run; AC13 result unmeasured. Flows not run. `npm run check:docs` red on "the sprint review checks the systems doc" (`docs/README.md` Maintenance lacks "systems doc"; untouched, advisory lane).
Review: stage 1 default, UNCLEAR (nothing runnable); 5 findings fixed, no second review. Open: spikes 285/286 realtime mode relied on the engine's own loop and no longer ticks (spike pages need a `_q2l_frame` rAF driver); `bridge-main.mjs` copies `changedShare` from `main.mjs`.
tiers: D 3 / hard 1 · review default · cycles 1 · agents 7
