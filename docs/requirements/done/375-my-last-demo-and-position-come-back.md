---
id: 375
title: My last demo and its position come back
status: done # draft -> ready -> in-progress -> done
kind: feature
prototypes: none
created: 2026-12-12
---

## Requirement

When I leave the Demos tab and come back, and when I restart the launcher, the demo I watched last
is loaded again at the point where I paused or stopped it, so that I can continue where I was.

Context:

- User feedback, 2026-12-12.
- Depends on [[374]]: the engine is freed when I leave, so coming back reloads the demo and seeks.

## Acceptance Criteria

- [x] **AC1** — Leaving Demos while a demo plays or is paused, then returning, shows the same demo
      selected and loaded at the same position (± 1 s), paused.
- [x] **AC2** — After a launcher restart, the Demos tab opens with the last demo loaded at its last
      position, paused.
- [x] **AC3** — A demo that was played to the end comes back at its start.
- [x] **AC4** — If the last demo no longer exists, Demos opens as without a last demo and shows no
      error.
- [x] **AC5** — For an MVD2 demo the watched player is restored too.

## Open Questions

- ~~After coming back: paused (default) or continue playing if it was playing?~~ answered → Decisions (Sprint) → A004

## Decisions (Sprint)

- **(User)** Restored demo paused or playing: always paused, after a tab switch and after a restart.
- The last demo lives in main's `state.json` (`replays.lastDemo`), not in a renderer-only store: one source serves both the tab return (AC1) and the restart (AC2).
- Remembered: `{ demoId, installationId, positionMs, povClientNum | null }`; `demoId` is the stable path hash, so no path crosses IPC.
- The renderer reports the position on every whole-second change while playing, on pause, on seek and when the session ends (Stop, tab leave via [[374]]); main's state writer already debounces disk writes (250 ms), so a quit while playing still lands within ± 1 s.
- A demo that reaches `finished` is remembered at 0 ms, and the session end that follows must not overwrite that 0 (AC3).
- Restore runs when the Demos view mounts, once the list and the last demo are loaded and no session is active; it never runs after a Stop inside the same visit, so Stop stays Stop.
- Restore only when the demo is in the currently loaded list (current scope); otherwise Demos behaves as without a last demo, with no scope switch and no message (AC4) — a silent scope change would surprise more than it helps.
- A missing demo is ignored, not cleared from `state.json`: a demo folder that is temporarily unreachable comes back when it reappears.
- Restore starts the engine paused through a new `startPaused` flag on the player's `load` command, not play-then-pause, so no frame or audio runs before the user presses Play.
- The MVD2 watched player is restored by `setPov(clientNum)` after the first `players` event, only when that client is among the players; otherwise the engine's default stays.
- Restart is proven in two halves: the tab-return flow asserts the write in `state.json` while still playing, a restart flow seeds `state.json` and asserts the read side; the harness has no in-flow relaunch and building one is out of scope.
- AC4 is a startup condition, not a user action, so it is proven by a renderer test of the restore hook rather than a third flow.

## Plan

Depends on [[374]] (leaving Demos ends the integrated session); built after it.

1. **Persist** (shared contract + main): `replays.lastDemo` in `ReplaysState`, parsed forgivingly
   (bad shape → `null`), read/remember IPC channels mirroring `demoVolume`/`setPlaybackMode`.
2. **Player API**: `load` gains `startPaused?: boolean`; the integrated player sets paused before
   the first frame. The playback store's `beginSession` passes it through.
3. **Remember** (renderer): a `last-demo-store` (load/remember, like `playback-mode-store`); the
   playback store reports position on whole-second change, pause, seek, `finished` (→ 0) and
   session end; POV changes are reported too.
4. **Restore** (renderer): `useLastDemoRestore` in `ReplaysView` selects the row and calls
   `play(..., startAtS, { paused: true })`, then `setPov` after the first `players` event.
5. **Proof + docs**: one tab-return flow, one restart flow (seeded `state.json`), the MVD2 flow
   extended; `docs/systems/replays-module.md` and `CHANGELOG.md`.

Order: D1 → D2 → D3 → D4. No new UI control; nothing visible changes except that the demo is back.

## Deliverables

- **D1 — `lastDemo` persisted in main.** Add to `ReplaysState` in
  `src/main/modules/replays/persisted.ts` a nullable `lastDemo: { demoId: string (16-hex demo id),
installationId: string, positionMs: number ≥ 0 int, povClientNum: number int ≥ 0 | null } | null`,
  default `null`, parsed forgivingly in `parseReplaysState` (any bad shape → `null`, the rest of the
  section survives) and a `rememberLastDemo(value)` updater beside `rememberDemoVolume` (mirror it;
  skip the write when the value is equal). Contract in `src/shared/modules/replays.ts`: two invoke
  channels `readLastDemo` (→ value | null) and `rememberLastDemo` (zod payload from the primitives
  in `src/shared/schemas.ts`; ids validated, no paths), wired in the same places as
  `setPlaybackMode` (names, schemas, maps). Handlers in `src/main/modules/replays/index.ts` next to
  the `setPlaybackMode` handler. Tests: `src/main/modules/replays/persisted.test.ts` ›
  "a malformed last demo reads as none and keeps the rest of the section" and › "the last demo
  round-trips through state"; `src/main/modules/replays/index.test.ts` › "remembering the last demo
  rejects a payload that is not a demo id".
- **D2 — the integrated player can load paused.** In `src/shared/replays/player-api.ts` the `load`
  command (line ~67) gains optional `startPaused: boolean`. In
  `src/renderer/src/modules/replays/integrated/integrated-player.ts` a load with `startPaused`
  calls `_q2l_set_paused(1)` before the first frame runs and before audio starts (next to the
  `_q2l_seek(1, ms)` after load, ~line 249); `integrated/fake-engine.ts` honours it so flows see
  `paused` from the first report. `playback-store.ts` `beginSession(..., { startAtS, startPaused })`
  passes it into the `load` command (~line 485); `useDemoPlay.ts` `play(ack?, startAtS?, opts?)`
  forwards `{ paused }`. Tests: `integrated/integrated-player.test.ts` › "a paused load runs no
  frame before play"; `playback-store.test.ts` › "a paused begin loads the demo paused at its start
  position".
- **D3 — the last demo is remembered.** New `src/renderer/src/modules/replays/last-demo-store.ts`
  (zustand `{ loaded, value, load(), remember(v) }`, mirror `playback-mode-store.ts`; wrappers
  `readLastDemo`/`rememberLastDemo` in `client.ts` beside `setPlaybackMode`). In `playback-store.ts`
  an integrated session reports `{ demoId, installationId, positionMs, povClientNum }` (a) when the
  position's whole second changes, (b) on pause and on a seek, (c) on a `pov` event, (d) when the
  session ends (`endSession`: Stop, tab leave), with the last known `positionMs`. On
  `applyState('finished')` (~line 749) it reports `positionMs: 0` and marks the session so the
  following `endSession` does not overwrite that 0. Engine-mode sessions report nothing. Tests:
  `playback-store.test.ts` › "a playing demo reports its position once per second", › "pausing and
  stopping report the exact position", › "a demo played to the end is remembered at its start",
  › "a watched-player change is remembered"; `last-demo-store.test.ts` › "remember is sent to main
  and kept locally".
- **D4 — the last demo comes back.** New hook
  `src/renderer/src/modules/replays/useLastDemoRestore.ts`, called from `ReplaysView.tsx`: once on
  mount, when the demo list (`demos`) and `last-demo-store` are loaded and no session is active, it
  finds the row by `demoId` (and matching `installationId`); found → set
  `useDemoEditorStore.selectedId` and call `play(undefined, positionMs / 1000, { paused: true })`;
  if `povClientNum !== null`, send `setPov(povClientNum)` after the session's first `players` event
  and only when that client is listed. Not found → nothing (no message, no error, no write). It
  runs at most once per mount, so a Stop inside the same visit does not re-trigger it, and a play
  the user starts before it fires wins. Tests: `useLastDemoRestore.test.ts` › "a last demo that no
  longer exists opens Demos without a demo and without an error", › "the watched player is set
  after the players are known", › "a stop in the same visit does not reload the demo". Flows (fake
  engine, `scripts/lib/fake-engine.mjs`; mirror `scripts/flows/replays-integrated-timeline.mjs` for
  seek + `data-position-ms`, `scripts/flows/home-dashboard-arrange.mjs` for
  `waitForStateJson`): new `scripts/flows/replays-last-demo-return.mjs` and
  `scripts/flows/replays-last-demo-restart.mjs` (its `setup({ variant })` writes `replays.lastDemo`
  into `state.json` under `variantUserDataDir(variant)` before launch); extend
  `scripts/flows/replays-play-mvd2-integrated.mjs`. Update `docs/systems/replays-module.md` (last
  demo: what is stored, when written, when restored) and one `### Added` line in `CHANGELOG.md`
  ("Demos reopen your last demo where you left it, paused.").

## Model Hints

- D4 → deliverable-hard — the restore joins three asynchronous sources (list load, stored value,
  the first `players` event) with [[374]]'s session end on unmount; a wrong order restores twice,
  overrides a play the user just started, or loops after Stop.

Review: → default

## Acceptance Tests

- AC1 → e2e `scripts/flows/replays-last-demo-return.mjs` › "leaving Demos and coming back shows the
  same demo at the same position, paused" (plays, seeks to ~50 %, asserts `state.json`'s
  `replays.lastDemo` while still playing, goes to Home and back; row selected, `data-position-ms`
  within 1000 ms, paused); D3/D2 unit tests above.
- AC2 → e2e `scripts/flows/replays-last-demo-restart.mjs` › "after a restart Demos opens with the
  last demo at its last position, paused" (seeded `state.json`); the write half is AC1's flow
  assertion on `state.json` plus `persisted.test.ts` › "the last demo round-trips through state".
- AC3 → e2e `scripts/flows/replays-last-demo-return.mjs` › "a demo played to the end comes back at
  its start" (short `setFakeDemoLength`); unit `playback-store.test.ts` › "a demo played to the end
  is remembered at its start".
- AC4 → test `src/renderer/src/modules/replays/useLastDemoRestore.test.ts` › "a last demo that no
  longer exists opens Demos without a demo and without an error"; `persisted.test.ts` › "a malformed
  last demo reads as none and keeps the rest of the section".
- AC5 → e2e `scripts/flows/replays-play-mvd2-integrated.mjs` › "the watched player comes back with
  the demo" (sets POV 1, leaves, returns, asserts `q2l_set_pov` 1 after the reload); unit
  `useLastDemoRestore.test.ts` › "the watched player is set after the players are known".

## Done

Change type: feat

Demos reopens the last watched demo at its last position, paused, after a tab return and after a restart. The last demo lives in `state.json` (`replays.lastDemo`); the playback store reports it, `useLastDemoRestore` restores it once per mount via a paused load; MVD2 restores the watched player.

Commit message: `375: Demos reopens the last demo at its last position, paused (also after restart, MVD2 player restored)`

Verification (narrow gate): build, typecheck, lint green; `vitest --changed HEAD` via Electron's node 83 files / 1243 tests green; flows (each on a fresh seed) replays-last-demo-return, -restart, replays-play-mvd2-integrated, replays-integrated-timeline, replays-play-integrated, replays-export-options, replays-zip-entries, replays-row-quick-rating green. Review 1 (default): PASS, 2 findings fixed (late events no longer overwrite the finished 0; leaving right after a restore keeps the saved position), re-verified.
AC -> test: AC1 flow return; AC2 flow restart + persisted round-trip; AC3 flow return + playback-store unit; AC4 useLastDemoRestore.test + persisted malformed; AC5 mvd2 flow + useLastDemoRestore.test; all passed. No manual residue.

Decisions:

- Restore waits for the post-scan list read (`listComplete` in ReplaysView) before deciding a demo is missing, else a restart restored nothing.
- The integrated player sends a pause event on a paused load and a position event after the start seek (paused clock never reports it otherwise); `startAtMs` is rounded to an int.
- Flows `replays-play-integrated` and `replays-export-options` adapted: Demos now reopens the last demo paused, so they navigate to Demos and Stop/wait for the canvas; their asserted checks are unchanged.
- Single-flow runs need `npm run ui:seed` first (a stale fixture kept `lastDemo`/filters); `ui:flows` reseeds itself.
- dm2 stores povClientNum 0; the refused `setPov` is ignored. design-scan hit `w-[32rem]` at ReplaysView.tsx is untouched pre-existing code.

tiers: D 4 / hard 1 · review default · cycles 1 · agents 10
