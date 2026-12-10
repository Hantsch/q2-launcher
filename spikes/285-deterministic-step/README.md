# Spike 285 - the capture harness

Throwaway harness: in one Electron window (the launcher's security settings and production CSP,
copied from spike 284) it runs one loop-less engine instance (the host calls `q2l_frame` and
`q2l_step`; there is no main loop to pause) on the demo `tests/engine/demos/move-fire.dm2`. Nothing
in `src/` imports it, and it imports nothing from `src/`. The state it checks comes from
`q2l_state()` (offsets `frame_seq` 4, `demo_state` 8, `position_ms` 12, `seeking` 28), never from
the harness's own counters. It needs an engine built with the capture patch (`npm run engine:build`).

## Prerequisites

- `npm run engine:build` - the engine in `resources/engine/` (patches 0011 and 0012).
- Game data: `Q2L_SPIKE_Q2DIR=<dir with baseq2/pak*.pak>` (wins), else the shareware cache of
  `npm run engine:data`. The harness never downloads; it stops with a message when both are missing.

## Commands

```sh
npm run engine:data && node spikes/285-deterministic-step/harness.mjs --frames 120 --runs 2
node spikes/285-deterministic-step/harness.mjs --frames 120 --runs 2 --renderer=gpu
node spikes/285-deterministic-step/harness.mjs --frames 120 --renderer=gpu --minimised
```

| Flag                          | Default       | Meaning                                                                        |
| ----------------------------- | ------------- | ------------------------------------------------------------------------------ |
| `--frames N`                  | `120`         | steps (and hashed frames) per capture                                          |
| `--runs R`                    | `2`           | captures in the one engine instance (at least 2)                               |
| `--seed N`                    | `1`           | seed passed to `q2l_capture_begin` for the captures                            |
| `--renderer=swiftshader\|gpu` | `swiftshader` | swiftshader adds ANGLE `use-angle=swiftshader` and `enable-unsafe-swiftshader` |
| `--minimised`                 | off           | also times 120 steps minimised and 120 restored (measurement, no pass/fail)    |

Value flags take `--flag value` or `--flag=value`.

## What a run does

The engine starts with `cl_async 0`, `r_maxfps 30` and `cl_flares 1`, the opposite of what
`q2l_capture_begin` forces, so a begin that forced nothing fails the run. After every begin the page
types the forced cvars into `q2l_console` and reads the printed values (`cl_async 1`, `r_maxfps 0`,
`cl_flares 0`, `cl_paused 0`, `sv_paused 0`); after every end it checks that the start values and the
pause state are back.

Each capture first reaches the start: `q2l_play_demo` (first time only) and host frames until
`demo_state` is playing, then `q2l_seek(1, 2000)` and host frames until `seeking` is 0. Then
`q2l_capture_begin(seed, 0, 0)`, N steps of the 30 fps cadence
(`round((i+1)*1000/30) - round(i*1000/30)` ms), and after every step `gl.readPixels` in the step's
own task plus a SHA-256 of the RGBA buffer, then `q2l_capture_end`. Each step must render exactly one
frame (`q2l_frames_rendered` delta) and no frame may be a single colour.

Cadence check, every time: after a seek to the start, `q2l_set_paused(1)` (as the player does
before an export) and `q2l_capture_begin(1, 0, 0)`, 60 steps of the 60 fps cadence. The
`position_ms` and `frame_seq` deltas from `q2l_state()` and the `q2l_frames_rendered` delta are
printed and must be exactly 1000, 60 and 60. After `q2l_capture_end` the demo must be paused again
(`cl_paused 2`, `sv_paused 1`).

`--minimised`: after a seek and `q2l_capture_begin`, the main process minimises the window, the page
times 120 steps, the window is restored and focused, and 120 more are timed. Both times and the
ratio minimised/restored are printed. Each phase waits 1.5 s for the window manager to settle.

## Result

Prints `hashes equal: <equal>/<N>` (frame indices whose hash is identical in every run), the cadence
line, the minimised timings when asked, and the GL renderer string (it shows whether
`--renderer=gpu` really got a hardware context). Exit 0 unless the hashes are not all equal, the
cadence is not 1000 ms / 60 / 60 frames, a forced cvar or the pause is wrong after a begin or an
end, a step renders other than one frame, a frame is a single colour,
a CSP violation or page error occurs, or the 540 s hard timeout hits. The app always quits.
`RESULT.md` is the original step-determinism result and is kept as it was.
