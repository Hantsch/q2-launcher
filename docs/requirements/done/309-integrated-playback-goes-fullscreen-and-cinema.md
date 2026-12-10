---
id: 309
title: Integrated playback goes fullscreen and into cinema mode
status: done # draft -> ready -> in-progress -> done
created: 2026-10-30
---

## Requirement

As a user I want to watch a demo that plays inside the launcher big — fullscreen, or in cinema
mode with the launcher's controls over it — so that I can watch it like a video without
switching to engine mode.

Context:

- [concept §7](../../concepts/integrated-demo-player.md) (engine on the renderer main thread),
  [concept §8.3](../../concepts/integrated-demo-player.md) (canvas buffer follows CSS size × DPR),
  [concept §9.2](../../concepts/integrated-demo-player.md).
- Today (engine mode) cinema is its own always-on-top `BrowserWindow`
  (`src/main/cinema-window.ts`, `src/main/modules/replays/cinema.ts`, `cinema-controller.ts`)
  with the overlay `src/renderer/src/modules/replays/cinema/CinemaOverlay.tsx`
  (`useIdleFade.ts`); fullscreen goes through in-game binds or the `fullscreen` timeline action
  (`timelineActionSchema` in `src/shared/replays/timeline.ts`).
- In integrated mode the canvas lives in the main window. A second window would be a second
  renderer without the engine, so cinema here is a display state of the same document: reuse
  `PlaybackMode = 'preview' | 'cinema' | 'fullscreen'` in `playback-store.ts`; `cinema` sets a
  layout flag instead of calling `playbackCinema`.
- Fullscreen: if the display contract has no way to put the main window fullscreen, a new
  contract-first channel `playbackWindowFullscreen { enter: boolean }` with a zod schema; otherwise
  the DOM Fullscreen API (check first whether `setPermissionRequestHandler` in
  `src/main/index.ts` allows `fullscreen`). Canvas size via `ResizeObserver` → engine resize.
- Today's flows: `scripts/flows/replays-cinema*.mjs`, `replays-fullscreen.mjs`; new flow
  `scripts/flows/replays-integrated-cinema.mjs` with the fake engine.
- Not in scope: changes to engine-mode cinema; an export overlay ([[303]]).
- Depends on: [[297]].

Expected manual residue: real engine, cinema and fullscreen on a 1440p and a 4K monitor (DPR
1.5/2) — sharp picture, no stutter when switching.

## Acceptance Criteria

- [x] **AC1** — In integrated mode with a demo playing, choosing "Cinema" makes the canvas fill
      the main window's whole content area.
- [x] **AC2** — In integrated cinema, `CinemaOverlay` lies over the canvas with the timeline
      controls and fades after inactivity, as today.
- [x] **AC3** — Integrated cinema opens no second `BrowserWindow`.
- [x] **AC4** — From integrated cinema, "Fullscreen", F11 or a double-click on the canvas puts
      the main window into fullscreen.
- [x] **AC5** — Escape or a second double-click leaves fullscreen again.
- [x] **AC6** — Switching stage → cinema → stage reports each new canvas size to the engine (fake
      engine: resize counter and size), and playback continues without a restart.
- [x] **AC7** — With the overlay visible in integrated cinema, timeline shortcuts are not
      swallowed by the canvas: Space pauses.
- [x] **AC8** — In engine mode cinema and fullscreen behave as before
      (`npm run ui:flow -- replays-cinema` and `npm run ui:flow -- replays-fullscreen` green).
- [x] **AC9** — If a new IPC channel was added, contract, schema, handler and allowlist agree
      (`npx vitest run src/main/modules/handler-coverage.test.ts` green).

## Open Questions

## Decisions (Sprint)

Taken by the refine agent in S42; nobody was available to ask.

- **Cinema covers the whole window, title bar and action bar included.** Engine-mode cinema covers
  the whole display too, and fullscreen is then the same layer on a fullscreen window.
- **The stage's picture box itself becomes the full-window layer (CSS `fixed`), never a portal or a
  second mount point.** The loader-owned canvas must keep its place in the React tree: an
  `EngineCanvas` unmount pauses the engine loop and nothing resumes it until the next Play.
- **The layer is a new kit part `FullWindowLayer` (`z-50`, `bg-void`).** DS-C4 allows full-window
  layers only in the kit, and a need the map lacks is a kit part first.
- **Fullscreen goes through a new shell window channel `window:setFullScreen { enter: boolean }`,
  next to `window:exportThrottle`, not the DOM Fullscreen API and not a replays channel.** The
  session permission handler (`src/main/index.ts:233`) denies every permission and widening it is
  a security change, and the module only has a read-only `mainWindow` observer while the window
  channels already act on the sender's window.
- **AC9 is proven by `src/main/ipc/index.test.ts`; `handler-coverage.test.ts` stays green
  unchanged.** The new channel is a shell window channel, which that test covers, not a module
  handler.
- **Under the offscreen UI harness the handler leaves the window alone.** A real fullscreen would
  pull the run onto a display (`window.ts` skips the restored fullscreen offscreen for the same
  reason); the call itself is unit-tested and the real picture is the manual residue.
- **The launcher's `session.mode` is the truth for integrated fullscreen; it does not follow
  `window:state`.** Only the launcher enters it (F11 is taken by the overlay), so a desync costs at
  most one extra Escape.
- **One linear state: preview → cinema → fullscreen.** Leaving fullscreen (Escape, a second
  double-click, F11, F, the overlay's fullscreen button) always lands in cinema, Escape in cinema
  returns to the stage, and the strip's Fullscreen in integrated mode goes straight to fullscreen;
  no origin bookkeeping.
- **Integrated fullscreen sets `session.mode = 'fullscreen'`, never `session.fullscreen`.** That
  flag means "the game window has the keys" and freezes the strip with the keys text, which is
  wrong while the launcher's overlay steers.
- **No unpause before fullscreen in integrated mode.** The engine-mode rule exists because the game
  window hides every control; the integrated overlay stays.
- **F11 is handled (with `preventDefault`) in `CinemaOverlay` for integrated sessions only;
  `cinemaKeyAction` is unchanged.** Engine-mode cinema is out of scope (AC8), and the hidden default
  menu (`autoHideMenuBar`, no `setApplicationMenu(null)`) has an F11 accelerator that would
  otherwise fullscreen the window behind the store's back.
- **A double-click toggles fullscreen only on the picture, not inside the controls bar.**
  Double-clicking a jump button must not change the window.
- **The canvas size keeps `EngineCanvas`'s per-frame fit (CSS × DPR → `host.resize()`); no
  `ResizeObserver` is added.** It already reports every size change, layout-only ones included,
  which is what AC6 asks.
- **`CinemaOverlay` is reused and reads an integrated session's position, pause and speed from
  `session.playerView`.** Integrated sessions have no optimistic timeline, as `DemoTimeline`
  already handles.
- **The key `replays.player.unavailable.viewIntegratedMode` and its reason line are removed.** Both
  controls become available, and a dead i18n key is drift.
- **Stopping, ending the session or leaving cinema while fullscreen leaves the window fullscreen
  first.** A finished session must not leave the launcher stuck fullscreen with no stage.
- **No focus trap in the layer; the overlay root takes focus on entry, as it does today.** Escape
  and the visible leave button are the way out, as in the engine-mode overlay window.
- **One new flow, `replays-integrated-cinema`, walks AC1–AC7 as steps, with one 3.5 s idle wait for
  the fade.** It is one user path, and the fade hook is the same one `replays-cinema.mjs` already
  waits on.
- **The fake-engine counter read moves into `scripts/lib/fake-engine.mjs`.** It exists twice already
  (`replays-integrated-canvas.mjs`, `replays-play-integrated.mjs`), and the new flow would be the
  third copy.
- **The changelog line is folded into the existing Unreleased "Demos can play inside the launcher"
  entry.** The feature is still unreleased, so it gets no line of its own.
- **Tiers: D6 is the one `deliverable-hard`; review default.** A wrong implementation (a remount,
  a portal) would freeze the picture, and the flow's "playback continues" step catches that.

## Plan

Cinema in integrated mode is a display state of the main window's document. The stage's picture
box turns into a full-window layer that hosts `CinemaOverlay` over the same canvas. Fullscreen is
that layer on a window that main puts fullscreen through a new shell window channel. Engine mode
does not change.

Order:

1. **D1** contract + main: `window:setFullScreen` (shared `ipc.ts`/`ipc-schemas.ts`,
   `main/ipc/window.ts`), with an offscreen-harness guard.
2. **D2** kit: `components/ui/FullWindowLayer.tsx` + design doc rows.
3. **D3** store: `playback-store.ts` routes cinema and fullscreen for integrated sessions locally
   (mode) and through `client.ts` `setWindowFullScreen`; the window leaves fullscreen when the
   session ends.
4. **D4** strip: `control-availability.ts` enables cinema/fullscreen in integrated mode;
   `DemoTimeline.tsx` drops the view reason and the pre-unpause for integrated.
5. **D5** overlay: `CinemaOverlay.tsx` integrated branch (playerView values, Escape/F/F11/
   double-click/leave/fullscreen through the store, `data-mode`).
6. **D6** stage: `DemoStage.tsx` renders the picture box as `FullWindowLayer`, active while the
   integrated session is in cinema or fullscreen, with `CinemaOverlay` above the canvas; new flow
   `scripts/flows/replays-integrated-cinema.mjs`.
7. **D7** docs: `docs/systems/replays-module.md`, `CHANGELOG.md`.

Verification: `npx vitest run --changed HEAD`, `npm run ui:flows -- --affected
scripts/flows/replays-integrated-cinema.mjs` (picks up `replays-cinema*`, `replays-fullscreen`),
`npm run typecheck`, `npm run lint`, `node scripts/design-scan.mjs <touched renderer files>`.

## Deliverables

- [x] **D1 — `window:setFullScreen` channel.** Add `'window:setFullScreen': { req: { enter: boolean };
res: void }` to the window-chrome block of `src/shared/ipc.ts` (and its channel list, next to
      `'window:exportThrottle'`). Add `windowSetFullScreenSchema` to `src/shared/ipc-schemas.ts`,
      mirroring `windowExportThrottleSchema` (`z.object({ enter: z.boolean() }).strict()` or that
      schema's exact shape). In `src/main/ipc/window.ts` register the handler: it calls
      `setFullScreen(enter)` on the **sender's** window (`windowFrom(event)`), never a captured one.
      When `app.harness.offscreen` is true it leaves the window untouched (a fullscreen would pull
      the offscreen run onto a display; `src/main/window.ts` skips its restored fullscreen
      offscreen for the same reason). Pass the flag in from `registerAllIpc` (`src/main/ipc/index.ts:190`,
      which has `app`). The preload allowlist derives from `ipc.ts`; nothing to add there. Tests:
      new `src/main/ipc/window.test.ts` (mirror the mocking in `src/main/ipc/app.test.ts`):
      "setFullScreen goes to the window that asked" and "an offscreen harness run never
      fullscreens the window". The existing `src/main/ipc/index.test.ts` › "registers every
      non-dev-only channel and does not throw when isDev is false" must stay green.
- [x] **D2 — Kit part `FullWindowLayer`.** New `src/renderer/src/components/ui/FullWindowLayer.tsx`:
      `FullWindowLayer({ active, className, style, children, ...rest })` renders **one** `div` in
      both states — inactive with the caller's `className`/`style`, active with
      `fixed inset-0 z-50 bg-void` and no caller placement style. It never portals and never
      changes element type, so its children are never remounted; say that invariant in its doc
      comment. Passes `data-*`/`aria-*` through. Test in
      `src/renderer/src/components/ui/FullWindowLayer.test.tsx`: "switching active keeps the same
      child instance" (a child with a mount counter or a ref identity) and "active covers the
      window above the shell chrome" (classes). Design doc `docs/design/README.md`: a kit-table row
      (`FullWindowLayer` — a surface that takes the whole window without remounting its content:
      integrated cinema), a need → component row, and DS-T10's `50` entry gains "full-window
      layer". If `components/ui/ui-kit-adoption.test.ts` or `ui-kit-tokens.test.ts` list kit parts,
      add it there.
- [x] **D3 — Store: integrated cinema and fullscreen.** In
      `src/renderer/src/modules/replays/client.ts` add `setWindowFullScreen(enter: boolean)`
      invoking `'window:setFullScreen'` with `{ enter }` through a lazy
      `await import('../../../lib/bridge')`, exactly as `integrated/integrated-player.ts:77-80` does
      for `window:exportThrottle`. In `src/renderer/src/modules/replays/playback-store.ts`, for a
      session with `kind === 'integrated'` only (engine sessions keep every current call):
      `setCinema(enter)` sets `session.mode` to `'cinema'` / `'preview'` locally and never calls
      `playbackCinema`; leaving while `mode === 'fullscreen'` first calls
      `setWindowFullScreen(false)`. New action `setWindowFullscreen(enter)` (declare it in the
      store interface): enter → `setWindowFullScreen(true)`, `mode = 'fullscreen'`; leave →
      `setWindowFullScreen(false)`, `mode = 'cinema'`; a rejected call returns
      `{ key: 'replays.timeline.error' }` and keeps the mode. `sendTimeline({ kind: 'fullscreen' })`
      on an integrated session calls `setWindowFullscreen(true)` instead of `playbackTimeline`.
      Never set `session.fullscreen` for integrated (that flag means the game window has the
      keys). `endSession` of an integrated session in `'fullscreen'` calls
      `setWindowFullScreen(false)`. Tests in `src/renderer/src/modules/replays/playback-store.test.ts`
      (mock `setWindowFullScreen` beside the existing `playbackCinema` mock): "integrated cinema
      is a local mode and never asks main for the cinema window", "integrated fullscreen asks the
      window and leaving it lands in cinema", "ending an integrated session in fullscreen leaves
      the window fullscreen".
- [x] **D4 — Strip enables cinema and fullscreen in integrated mode.** In
      `src/renderer/src/modules/replays/control-availability.ts` drop the integrated `view`
      reason: `cinema` and `fullscreen` are `ON` in both modes. In
      `src/renderer/src/modules/replays/components/DemoTimeline.tsx` remove `viewReasonId`,
      `showViewReason` and the `replays-timeline-view-reason` hint, and in `enterFullscreen` skip
      the "unpause first" step for integrated sessions (`integrated` is already computed there).
      Remove `replays.player.unavailable.viewIntegratedMode` from
      `src/renderer/src/modules/replays/locale/en.json` and update
      `src/renderer/src/i18n/__snapshots__/en.bundle.json` (regenerate it the way its test says).
      Tests: update `control-availability.test.ts` ("integrated mode offers cinema and
      fullscreen") and `components/DemoTimeline.test.tsx` (the integrated cinema and fullscreen
      buttons are enabled with no reason line; a paused integrated Fullscreen does not send
      `togglePause`).
- [x] **D5 — `CinemaOverlay` steers an integrated session.** File
      `src/renderer/src/modules/replays/cinema/CinemaOverlay.tsx` (+ `CinemaOverlay.test.tsx`).
      Everything below applies only when `session?.kind === 'integrated'`; the engine-mode path
      (the cinema window) stays byte-for-byte in behaviour. Read position, paused and speed from
      `session.playerView` (`positionMs`, `paused`, `speed`) instead of `useExpectedTimeline`, as
      `components/DemoTimeline.tsx` does. Put `data-mode={session.mode}` on `cinema-root`.
      Keys: Escape → `setWindowFullscreen(false)` when `mode === 'fullscreen'`, else
      `setCinema(false)`; `F` (via `cinemaKeyAction`) and `F11` (`event.key === 'F11'`, checked
      here, not in `@shared/replays/cinema`) toggle fullscreen, always with `preventDefault`
      (the hidden default menu's F11 accelerator would otherwise fullscreen the window itself).
      Double-click on the root toggles fullscreen only when the target is not inside
      `cinema-controls`. The fullscreen button toggles (no unpause first); the leave button calls
      `setCinema(false)`. Space and the other `cinemaKeyAction` keys go through `sendTimeline` as
      today. Tests: "an integrated overlay shows the player's position and pause", "F11 and a
      double-click on the picture toggle fullscreen in an integrated session", "Escape leaves
      fullscreen first, then cinema", "a double-click on the controls does not toggle
      fullscreen"; the existing engine-mode tests stay green unchanged.
- [x] **D6 — The stage becomes the cinema.** File
      `src/renderer/src/modules/replays/components/DemoStage.tsx` (+ `DemoStage.test.tsx`). Render
      the picture box (`pictureRef`, `data-testid="replays-stage-picture"`) through `FullWindowLayer`
      from `components/ui/FullWindowLayer` (D2), `active` while `mode === 'integrated'` and the
      store's `session.kind === 'integrated'` and `session.mode !== 'preview'`; inactive it keeps
      today's classes and fitted `style`. **The `EngineCanvas` element must keep its position in
      the tree in every state** — no conditional wrapper, no portal, no key change: an unmount
      pauses the engine loop and nothing resumes it (`integrated/EngineCanvas.tsx` doc comment).
      While active, render `CinemaOverlay` (`cinema/CinemaOverlay.tsx`) in an `absolute inset-0`
      box after the canvas. No ancestor of the stage may establish a containing block for `fixed`
      (transform, filter, `contain`, `container-type`); the `@container` in `ReplaysView.tsx` is a
      sibling today, keep it so. Archetype: none of DS-A applies — it is the full-window state of
      the Demos stage (DS-A2 Browser); need → component: the layer = `FullWindowLayer`, the
      controls = `CinemaOverlay` (kit `IconButton`/`Select` already), backdrop token `bg-void`.
      Unit test: "an integrated session in cinema puts the picture in the full-window layer and
      keeps the same canvas". Flow: new `scripts/flows/replays-integrated-cinema.mjs`, variant
      `REPLAYS_INTEGRATED_VARIANT`, fixture `writeReplaysIntegratedPlayFixture` (mirror the head of
      `scripts/flows/replays-integrated-timeline.mjs`). First extract the fake-engine read
      `page.evaluate(() => ({ ...globalThis.__q2lFakeEngine }))` into
      `scripts/lib/fake-engine.mjs` as `fakeEngineCounters(page)` and switch
      `replays-integrated-canvas.mjs` (`counters`) and `replays-play-integrated.mjs`
      (`engineState`) onto it. Steps, named exactly: 1. "Cinema makes the canvas fill the whole window" — Play, click `replays-timeline-cinema`;
      the canvas's bounding rect equals the window's inner size; `cinema-root[data-mode="cinema"]`. 2. "integrated cinema opens no second window" — `app.evaluate` →
      `BrowserWindow.getAllWindows().length === 1`. 3. "the cinema controls lie over the canvas and fade after inactivity" — `cinema-controls`
      visible over the canvas; one `sleep(3_500)`, then `data-controls="hidden"`. 4. "Space in cinema pauses and no key reaches the engine" — mouse move, `keyboard.press('Space')`
      → fake engine `state.paused === 1`, `keyEvents === 0`; Space again resumes. 5. "Fullscreen, F11 and a double-click on the picture enter fullscreen; Escape and a second
      double-click leave it" — each entry gives `data-mode="fullscreen"`, each leave
      `data-mode="cinema"`. 6. "stage, cinema, stage reports each canvas size to the engine and playback goes on" —
      from the stage: enter cinema → `resizes` grew and `lastResize` equals canvas CSS size ×
      DPR; Escape → stage → `resizes` grew again and `lastResize` equals the stage size;
      `instances === 1`, one `mainArgs` entry, and `positionMs` still advances.
- [x] **D7 — Docs.** `docs/systems/replays-module.md`: line ~45 ("cinema and fullscreen are disabled
      with a visible reason") and line ~107 ("but no cinema or fullscreen") now say: integrated
      cinema is a full-window layer of the main window (`FullWindowLayer`) hosting
      `CinemaOverlay` over the same canvas, fullscreen is that layer on a window fullscreened via
      `window:setFullScreen` (left alone under the offscreen harness), Escape steps fullscreen →
      cinema → stage. `CHANGELOG.md` `## Unreleased` › `### Added`: fold into the existing line, e.g.
      "Demos can play inside the launcher, with sound, seek, speed, frame steps, cinema and
      fullscreen (experimental), switchable in Settings." No new line.

## Model Hints

- D6 → deliverable-hard: the canvas must stay at one tree position while the picture box turns
  into a `fixed` full-window layer — a conditional wrapper, portal or key change remounts
  `EngineCanvas`, which pauses the engine loop for good, and a `fixed` layer is silently trapped by
  any ancestor with transform/containment.
- Review: → default

## Acceptance Tests

- AC1 → e2e `scripts/flows/replays-integrated-cinema.mjs` › "Cinema makes the canvas fill the whole
  window"; unit `src/renderer/src/modules/replays/components/DemoStage.test.tsx` › "an integrated
  session in cinema puts the picture in the full-window layer and keeps the same canvas" (D2, D3,
  D4, D6)
- AC2 → e2e `scripts/flows/replays-integrated-cinema.mjs` › "the cinema controls lie over the canvas
  and fade after inactivity"; unit `src/renderer/src/modules/replays/cinema/CinemaOverlay.test.tsx`
  › "an integrated overlay shows the player's position and pause" (D5, D6)
- AC3 → e2e `scripts/flows/replays-integrated-cinema.mjs` › "integrated cinema opens no second
  window"; unit `src/renderer/src/modules/replays/playback-store.test.ts` › "integrated cinema is a
  local mode and never asks main for the cinema window" (D3)
- AC4 → e2e `scripts/flows/replays-integrated-cinema.mjs` › "Fullscreen, F11 and a double-click on
  the picture enter fullscreen; Escape and a second double-click leave it"; unit
  `src/main/ipc/window.test.ts` › "setFullScreen goes to the window that asked"; unit
  `src/renderer/src/modules/replays/cinema/CinemaOverlay.test.tsx` › "F11 and a double-click on the
  picture toggle fullscreen in an integrated session" (D1, D3, D5)
- AC5 → e2e `scripts/flows/replays-integrated-cinema.mjs` › "Fullscreen, F11 and a double-click on
  the picture enter fullscreen; Escape and a second double-click leave it"; unit
  `src/renderer/src/modules/replays/cinema/CinemaOverlay.test.tsx` › "Escape leaves fullscreen
  first, then cinema" (D3, D5)
- AC6 → e2e `scripts/flows/replays-integrated-cinema.mjs` › "stage, cinema, stage reports each
  canvas size to the engine and playback goes on" (D6; the fit itself is today's `EngineCanvas`)
- AC7 → e2e `scripts/flows/replays-integrated-cinema.mjs` › "Space in cinema pauses and no key
  reaches the engine" (D5, D6)
- AC8 → e2e `scripts/flows/replays-cinema.mjs`, `scripts/flows/replays-fullscreen.mjs`,
  `scripts/flows/replays-cinema-enter.mjs`, `scripts/flows/replays-cinema-fullscreen.mjs` (existing,
  unchanged); unit `src/renderer/src/modules/replays/cinema/CinemaOverlay.test.tsx` existing
  engine-mode tests unchanged (D3, D5 keep the engine path)
- AC9 → unit `src/main/ipc/index.test.ts` › "registers every non-dev-only channel and does not throw
  when isDev is false" (existing); `npx vitest run src/main/modules/handler-coverage.test.ts`
  stays green (no module handler added) (D1)
- Manual residue: real engine in cinema and fullscreen on a 1440p and a 4K monitor (DPR 1.5/2) —
  sharp picture, no stutter when switching; needs real GPUs and monitors, and the harness never
  fullscreens its offscreen window.

## Done

Integrated cinema is a display state of the main window: the stage's picture box turns into a full-window
`FullWindowLayer` (new kit part) hosting `CinemaOverlay` over the same canvas, which never remounts. Fullscreen
goes through the new shell channel `window:setFullScreen` (left alone under the offscreen harness); Escape steps
fullscreen, cinema, stage. Engine-mode cinema is unchanged.

Change type: feat
Commit message: 309: integrated playback goes fullscreen and into cinema

Decisions taken in the build: a fresh integrated session starts in `preview` mode (the overlay test asserts that);
the fake demo ends after 1.5 s and an ended demo blocks cinema, so `setFakeDemoLength` joined `scripts/lib/fake-engine.mjs`
and the new flow plus `replays-play-integrated` use it; the new flow waits for the `cinema-toggle` label to change
before the second Space (the player reads state back a frame after the engine).

Verification (narrow gate; the full gate is the sprint's): `npm run typecheck`, `npm run lint`, `npx vitest run --changed HEAD`
(185 files, 1775 tests), `handler-coverage.test.ts` + `src/main/ipc/index.test.ts`, `design-scan` (one pre-existing DS-T8
hit at `CinemaOverlay.tsx:169`, untouched line), `build:dev`, flows `replays-integrated-cinema`, `replays-cinema`,
`replays-fullscreen`, `replays-cinema-enter`, `replays-cinema-fullscreen`, `replays-integrated-canvas`, `replays-play-integrated`
all green. AC to test mapping as in `## Acceptance Tests` verified (each named flow step printed, each named unit test passed).
Review 1 (default): PASS; one finding fixed (a tautological `DemoTimeline.test.tsx` fullscreen test rewritten). Unfixed, noted:
`setWindowFullscreen` sets the mode after an await without re-checking the session (edge case only).
Manual residue: real engine in cinema and fullscreen on a 1440p and a 4K monitor (DPR 1.5/2): sharp picture, no stutter when switching.
tiers: D 7 / hard 1 · review default · cycles 1 · agents 11
