---
id: 374
title: The integrated player frees the engine when I stop or leave
status: done # draft -> ready -> in-progress -> done
kind: feature
prototypes: none
created: 2026-12-12
---

## Requirement

When I stop a demo or switch to another tab, the integrated engine stops cleanly and gives its
memory, audio and CPU back, so that the launcher stays light while I do something else.

Context:

- User feedback, 2026-12-12.
- The engine runs as WebAssembly in the launcher document (`src/renderer/src/modules/replays/integrated/`,
  audio worklet `audio-worklet.ts`, session tokens in main `integrated-session.ts`).
- [[375]] restores the demo and position when I come back; this story only frees.

## Acceptance Criteria

- [x] **AC1** — After Stop, no engine frame runs and no audio plays; the audio context is closed or
      suspended.
- [x] **AC2** — After switching from Demos to another tab while a demo plays, the same holds.
- [x] **AC3** — Main's integrated data session of that play is closed (its file handles released).
- [x] **AC4** — Playing and stopping ten demos in a row leaves the renderer's memory within a fixed
      bound of the first play (no growth per play).
- [x] **AC5** — Playing again after a stop works without a restart.

## Open Questions

## Decisions (Sprint)

- Freeing means dropping the engine instance at the end of every integrated session (Stop, leaving
  Demos, a new Play replacing it); the next Play builds a fresh instance: the wasm heap and the
  MEMFS game data are only given back when nothing holds the instance, so story 290's "reuse the
  one instance" gives way.
- The game data is fetched again on every Play: it is the price of freeing MEMFS, and the reads are
  local through the existing `/engine-data/` port.
- Leaving Demos is the Demos view unmounting (any other tab, Settings included); cinema and
  fullscreen are layers of that same view and are not a leave: the shell renders one module view,
  so the module's own unmount is the signal without touching the shell.
- Leaving runs the same path as Stop (`requestStop` → player `dispose`), so a running clip is saved
  and a running export capture is ended exactly as on Stop: one stop path, no second set of rules.
- Only integrated sessions end on leave: an engine-window session lives outside the launcher
  document, and story 173's action-bar "Stop demo" relies on it surviving a tab switch.
- A finished demo whose last picture stays on the stage is a session too and is freed on leave the
  same way.
- AC3's "file handles released" is the token release: main serves every read from a per-request
  handle that closes with its stream, so a 404 on the old token proves it; main needs no change.
- AC4 is proven by counting what stays held after each of ten play/stop cycles (engine instance,
  audio output, frame request, data token), not by a heap reading: the project proves load by cost,
  heap numbers vary per machine, and the fixture engine's heap is too small to show growth.
- Flows see whether an instance is held through a fixture-only `globalThis.__q2lEngineLive` (0 or 1)
  that the loader sets under the `__q2lFakeEngine` gate, as it does for `__q2lEngineConsole`.

## Plan

1. **Discard at session end (D1).** `integrated-player.ts` `end()` drops the engine through
   `deps.discardEngine()` (loader `discard`: pause loop, disconnect, remove canvas) once the session
   was loaded, then awaits `deps.stop()` (audio close, token release) as today. The discard must
   never hit an instance a newer player already uses: `beginSession` disposes the old player and
   loads the new one in the same tick, and a dispose with an active capture ends the capture first
   (async). `EngineCanvas` already re-attaches after a discard on the next loading phase.
2. **End on leave (D2).** A replays-module hook, mounted by `ReplaysView`, calls `requestStop()` on
   unmount when the session is integrated. Cinema/fullscreen stay inside the view.
3. **Flows.** `replays-integrated-canvas.mjs`: "Play again reuses the one engine instance" becomes a
   fresh-instance step (D1); "leaving Demos and returning keeps painting on the same canvas" is
   replaced by the leave step in `replays-play-integrated.mjs` (D2), which has the fetch log for the
   token check and the audio stats.
4. **Docs.** `docs/systems/replays-module.md` (the `integrated/` bullet says the loader owns the
   canvas "for the session"; line "the canvas is never remounted") and one CHANGELOG line (D2).

Existing coverage kept: Stop already cancels the loop, closes the audio output and releases the
token (`replays-integrated-canvas.mjs`, `replays-play-integrated.mjs`).

## Deliverables

- **D1 — The player drops the engine when its session ends.** Files:
  `src/renderer/src/modules/replays/integrated/integrated-player.ts` (+ `.test.ts`),
  `src/renderer/src/modules/replays/integrated/engine-loader.ts` (+ `.test.ts`),
  `src/renderer/src/modules/replays/integrated/EngineCanvas.tsx` (doc comment only, unless a test
  shows the re-attach after discard needs a fix), `scripts/flows/replays-integrated-canvas.mjs`.
  - In `createIntegratedPlayer`'s `end()`: once a load handed this player an engine, call
    `deps.discardEngine()` so the loader keeps no instance; `deps.stop()` still runs and must
    tolerate a torn-down module (it already catches a throwing `disconnect`).
  - Invariant: a player only ever discards the instance it was given. When a new player's load
    starts while the previous player's end is still in flight (store `beginSession` disposes the
    old player then immediately loads the new one; a dispose with an active capture runs
    `capture.end()` before `end()`), the new player must get a fresh instance and never one the old
    end later discards — e.g. discard synchronously in `end()` before any await, and for the
    capture path drop the instance at dispose time from the loader's view, or give the loader a
    `discard(host)` that is a no-op when `host` is no longer current. Pick one and pin it with a test.
  - The loader sets `globalThis.__q2lEngineLive` (1 while it holds or is loading an instance, 0
    after a discard) only when `'__q2lFakeEngine' in globalThis`; production exposes nothing.
  - `engine-loader.test.ts`: the existing "a second load reuses the instantiated engine" stays
    (reuse within one session); add "a load after discard builds a fresh instance".
  - `integrated-player.test.ts` (fake deps counting `loadEngine`/`discardEngine`/`requestFrame`/
    `cancelFrame`/`stop`): "dispose drops the engine and stops its frame loop"; "ten plays and stops
    keep no engine, frame request or data session" (each cycle: load → loaded → dispose; after each,
    discards === loads, no pending frame, stop called); "a new load during the previous end never
    gets the instance that end discards" (dispose with an active capture, then a new player loads).
  - Flow `replays-integrated-canvas.mjs`: replace step "Play again reuses the one engine instance"
    with "Play again after Stop starts a fresh engine": after the Stop step assert
    `__q2lEngineLive === 0`; after Play, `instances` is one higher, `expectPainted`, `looping`.
  - Update the canvas flow's header comment where it describes instance reuse.
- **D2 — Leaving Demos ends an integrated session.** Files: new
  `src/renderer/src/modules/replays/useEndSessionOnLeave.ts` (+ `.test.ts`),
  `src/renderer/src/modules/replays/ReplaysView.tsx` (one call),
  `scripts/flows/replays-play-integrated.mjs`, `scripts/flows/replays-integrated-canvas.mjs`,
  `docs/systems/replays-module.md`, `CHANGELOG.md`.
  - The hook's effect cleanup reads `usePlaybackStore.getState()`; if `session?.kind ===
'integrated'` it calls `requestStop()` (fire and forget; it never throws). Engine-window
    sessions are left alone. Mounted once at the top of `ReplaysView` (not in `DemoStage`, which
    unmounts when the stage closes). Confirm cinema/fullscreen (`FullWindowLayer`) render inside
    `ReplaysView`'s tree so they never trigger it — `replays-integrated-cinema.mjs` must stay green.
  - Unit `useEndSessionOnLeave.test.ts`: "unmounting Demos stops a playing integrated session";
    "unmounting Demos leaves an engine-window session running".
  - Flow `replays-play-integrated.mjs`, new step after "Stop brings the placeholder back and
    releases the data": "leaving Demos while a demo plays frees the engine, its sound and its data"
    — play the ctf demo, wait for the canvas, note the token from `__q2lFetched`, click `nav-home`,
    then poll: `__q2lFakeEngine.frames` stops growing (two reads 300 ms apart equal),
    `__q2lAudio.state === 'closed'`, `__q2lEngineLive === 0`, the old token answers 404. Then
    `nav-replays`, select the demo again and Play: the canvas paints (this is AC5 after a leave),
    then `stop()`.
  - Flow `replays-integrated-canvas.mjs`: delete step "leaving Demos and returning keeps painting
    on the same canvas" (its premise is gone; the leave is now covered above).
  - `docs/systems/replays-module.md`: in the `integrated/` bullet the loader owns the canvas for
    one session, Stop or leaving Demos ends the session and drops the instance, the next Play builds
    a fresh one; in the integrated-mode limits line keep "never remounted" for cinema/fullscreen only.
  - `CHANGELOG.md` under `## Unreleased` / `### Changed`: "The demo player frees its memory, sound
    and CPU when you stop or leave Demos."

## Model Hints

- D1 → deliverable-hard: the discard races a new Play — `beginSession` disposes the old player and
  loads the new one in the same tick, and a dispose during an export capture ends asynchronously,
  so a naive discard after `await stop()` kills the instance the new session just attached (a dead
  canvas that every stop-then-play test still passes).
- Review: → default

## Acceptance Tests

- AC1 → e2e `scripts/flows/replays-integrated-canvas.mjs` › "Stop pauses the engine loop and
  disconnects" (existing) and `scripts/flows/replays-play-integrated.mjs` › "the engine plays sound
  through the web driver; Stop closes the audio output" (existing); unit
  `src/renderer/src/modules/replays/integrated/integrated-player.test.ts` › "dispose drops the
  engine and stops its frame loop" (D1).
- AC2 → e2e `scripts/flows/replays-play-integrated.mjs` › "leaving Demos while a demo plays frees
  the engine, its sound and its data" (D2); unit
  `src/renderer/src/modules/replays/useEndSessionOnLeave.test.ts` › "unmounting Demos stops a
  playing integrated session" (D2).
- AC3 → e2e `scripts/flows/replays-play-integrated.mjs` › "Stop brings the placeholder back and
  releases the data" (existing, Stop) and › "leaving Demos while a demo plays frees the engine, its
  sound and its data" (D2, leave) — the old token answers 404.
- AC4 → unit `src/renderer/src/modules/replays/integrated/integrated-player.test.ts` › "ten plays and
  stops keep no engine, frame request or data session" and › "a new load during the previous end
  never gets the instance that end discards" (D1); e2e `scripts/flows/replays-integrated-canvas.mjs`
  › "Play again after Stop starts a fresh engine" (`__q2lEngineLive === 0` after Stop, D1).
- AC5 → e2e `scripts/flows/replays-integrated-canvas.mjs` › "Play again after Stop starts a fresh
  engine" (D1) and the replay-after-return part of `scripts/flows/replays-play-integrated.mjs` ›
  "leaving Demos while a demo plays frees the engine, its sound and its data" (D2); unit
  `src/renderer/src/modules/replays/integrated/engine-loader.test.ts` › "a load after discard builds
  a fresh instance" (D1).

## Done

Integrated sessions now end with their engine: the player drops the loader's instance synchronously at the
start of `end()` (and at dispose time when a capture is ending), so a replacing Play builds a fresh one;
leaving Demos runs the Stop path through `useEndSessionOnLeave` for integrated sessions only.

Change type: perf

Commit message: `374: integrated player frees engine on Stop and on leaving Demos, fresh instance per Play`

Verification (narrow gate): build, typecheck, lint, prettier green; `vitest run src/renderer/src/modules/replays` 77 files / 809 tests green; flows run by name, all green: replays-integrated-{canvas,cinema,errors,export,export-dialog,only,r1q2,timeline}, replays-play-integrated, replays-play-mvd2-integrated. Review (clean agent, default tier): PASS, no findings.
AC → test (all ran and passed): AC1 canvas flow "Stop pauses the engine loop and disconnects", play-integrated sound/Stop step, unit "dispose drops the engine and stops its frame loop"; AC2 leave step in play-integrated + unit "unmounting Demos stops a playing integrated session"; AC3 Stop step + leave step (old token 404); AC4 unit "ten plays and stops keep no engine, frame request or data session", "a new load during the previous end never gets the instance that end discards", canvas flow "Play again after Stop starts a fresh engine"; AC5 that step, leave step replay, unit "a load after discard builds a fresh instance". No manual residue.

Decisions:

- Race closed by dropping the engine synchronously (`holdsEngine` flag, `dropEngine`); with an active capture, dispose drops it right after `capture.end()` starts (its engine calls run before the first await).
- Lost GPU context clears `holdsEngine` (the canvas already discarded that instance).
- `fake-engine.ts` publishes its state at creation: a fresh instance after an error showed a phantom error (flow `replays-integrated-errors` was red on bare HEAD for that reason; fixed here, 371's stale flow).
- `engine-capture.test.ts` loader mock gained `discard`. Design scan hit ReplaysView.tsx:857 (`[32rem]`) is an untouched line, not this story's.
- Gaps (not failures): the finished-demo-on-stage leave is covered by code reading only.

tiers: D 2 / hard 1 · review default · cycles 1 · agents 5

- Sprint gate regression: `page.waitForTimeout(300)` in `scripts/flows/replays-play-integrated.mjs` broke the repo-hygiene fixed-sleep rule; replaced by a frame-counter poll in 70611f45.
