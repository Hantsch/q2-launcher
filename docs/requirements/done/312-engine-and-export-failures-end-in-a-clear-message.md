---
id: 312
title: Engine and export failures end in a clear message
status: done # draft -> ready -> in-progress -> done
created: 2026-10-30
---

## Requirement

As a user I want a broken demo, missing game data, a graphics failure or a full disk to give me a
clear message while the launcher stays usable, so that a player failure never freezes the app or
leaves partial files behind.

Context:

- `PlayerEvent` `error` (an i18n key, never prose) in
  [concept §9.1](../../concepts/integrated-demo-player.md), the state struct's `error_seq` / `error`
  in [concept §9.3](../../concepts/integrated-demo-player.md), cancel reasons in
  [concept §10.6](../../concepts/integrated-demo-player.md), the manifest size cap in
  [concept §8.5](../../concepts/integrated-demo-player.md).
- Engine errors go through `Com_Error` → `longjmp` (concept §8.2); the hook in `Com_Error` /
  `CL_Disconnect` comes from [[294]].
- The launcher's shutdown path: `src/main/shutdown.ts` (`before-quit`).
- CLAUDE.md: main sends i18n keys, never prose; renderer-local engine errors get keys too.
- Constraints: one error mapper `mapEngineError(stateError, demoState): PlayerEvent` in
  `src/renderer/src/modules/replays/integrated/errors.ts` maps engine texts through a pattern
  table to keys; unknown → `replays.integrated.error.engine` with the shortened text as a detail
  parameter. Context loss: `webglcontextlost` with `preventDefault()`, `webglcontextrestored` →
  new engine instance (Emscripten's GL objects are invalid after a restore). Main maps `ENOSPC`
  and similar in `export-sink.ts` to keys (like the `replays.play.error.*` keys in
  `demo-play.ts`). The fake engine from [[296]] gets switches (`failOn: 'load' | 'frame' | 'oom'`).
- Not in scope: resuming cancelled exports; telemetry.
- Depends on: [[296]], [[303]].

Expected manual residue: on a real GPU, a driver reset or sleep/resume during playback — does the
player recover through Retry?

## Acceptance Criteria

- [x] **AC1** — A truncated `.dm2` played in integrated mode emits `error` with
      `replays.integrated.error.demoCorrupt`; the stage shows the text and the timeline is locked.
- [x] **AC2** — After the failure in AC1 another demo plays without a restart.
- [x] **AC3** — A manifest without `pak0.pak`, or a demo whose map is missing, emits
      `replays.integrated.error.missingData` with the map or file name as a parameter, plus a
      visible "Play in engine mode" hint.
- [x] **AC4** — A manifest over the size cap is refused by main in `integrated.prepare` with
      `replays.integrated.error.dataTooLarge`, before any data is loaded.
- [x] **AC5** — A WebGL context loss during playback (simulated with `WEBGL_lose_context`)
      pauses the player and shows `replays.integrated.error.gpuLost` with "Retry".
- [x] **AC6** — Retry after a context loss rebuilds engine and session and resumes at the last
      position.
- [x] **AC7** — A context loss or encoder failure during an export cancels it
      (`output.cancel()`, `export.abort`), deletes the partial file and shows
      `replays.export.error.gpuLost` or `replays.export.error.encoder`
      (`npm run ui:flow -- replays-export-context-loss`: no file in the target folder).
- [x] **AC8** — An `export.write` failing with `ENOSPC` ends the export with
      `replays.export.error.diskFull` and deletes the partial file
      (`npx vitest run src/main/modules/replays/export-sink.test.ts`).
- [x] **AC9** — Quitting the launcher during an export waits in `before-quit` for the cancel (at
      most 5 s) and leaves no partial file.
- [x] **AC10** — A failed engine allocation (OOM, simulated through a small `MAXIMUM_MEMORY` test
      build or the fake engine) emits `replays.integrated.error.outOfMemory` and discards the
      engine instance.
- [x] **AC11** — `npx vitest run src/renderer/src/modules/replays/integrated/errors.test.ts` maps
      every key named above, `npm run ui:flow -- replays-integrated-errors` shows the text for each
      `failOn` case, and `npm run test:engine -- --only=corrupt-demo` gives `demoCorrupt` for the
      truncated test demo with the real engine.
- [x] **AC12** — Every key is in `locale/en.json`, and the "Limitations" section of
      `docs/systems/replays-module.md` names the known limits (size cap, MVD2 status).

## Open Questions

_All answered under Decisions (Sprint)._

## Decisions (Sprint)

- ~~Encoder failure key~~ → the existing `replays.export.error.encodeFailed` is the "encoder" key of
  AC7; no new `encoder` key. Reason: the controller already maps every non-sink failure to it, and
  keys.test forbids two keys with one text.
- ~~`contextLost` vs `gpuLost`~~ → `replays.integrated.error.contextLost` is renamed to `gpuLost`
  (one key for the loss, text names Retry). Reason: AC5 names `gpuLost`; two keys for one state drift.
- ~~Where Retry lives / `webglcontextrestored`~~ → a kit `Button` on the canvas's lost overlay; it
  reloads the same demo on the same player with `startAtMs` = last position on a fresh instance and
  canvas. No listener on `webglcontextrestored`. Reason: Emscripten's GL objects die with the old
  context anyway, and an explicit Retry never restarts behind the user's back.
- ~~How a missing `pak0.pak` is detected~~ → main refuses `integrated.prepare` with `missingData`
  `{ file: 'pak0.pak' }` when the manifest has no `baseq2/pak0.pak`; a missing map comes from the
  engine text `Couldn't load maps/….bsp: No such file or directory`. Reason: without pak0 the engine
  dies with ERR_FATAL, which the bridge does not record; main can refuse before loading anything.
- ~~OOM proof~~ → fake engine only (`failOn: 'oom'`), no `MAXIMUM_MEMORY` test build. Reason: the AC
  allows it, and a second engine build costs a Docker run for one thrown string.
- ~~AC9 bound~~ → no main change: the replays module's `onDispose(exportSink.abortAll)` already runs
  inside `installShutdown`'s 3000 ms bound (≤ 5 s); a flow step proves no file is left. Reason: the
  behaviour exists; only its proof is missing.
- ~~What errors.test covers~~ → every key reachable from an engine text (`demoCorrupt`,
  `missingData`, `outOfMemory`, unknown → `engine`); `gpuLost` and `dataTooLarge` are proven where
  they originate (player test, main test). Reason: they never pass through the mapper.
- ~~Engine-mode hint~~ → kept as today: an error before `loaded` shows the "Play in engine mode"
  button; an error after `loaded` shows on the stage reason row without it and locks the timeline.
  Reason: AC3's cases all fail before `loaded`; a corrupt demo fails in engine mode too.
- ~~Detail shortening~~ → first line of the engine text, at most 120 characters plus "…". Reason:
  the stage reason row is one line.
- ~~Truncated test demo~~ → the engine case truncates a copy of a shipped `tests/engine/demos/`
  demo at run time; no new binary fixture. No engine rebuild is needed (the bridge already records
  ERR_DROP). Reason: smallest fixture, nothing to keep in sync.

## Plan

1. D1 pure mapper + its keys; D2 main refuses a manifest without pak0 (after D1, the key exists).
2. D3 fake engine `failOn`; D4 (hard) the integrated player routes every engine failure through
   the mapper, discards a dead instance and reports a lost context.
3. D5 store/stage/timeline: a post-load error shows on the stage and locks the timeline; D6 the
   lost overlay gets `gpuLost` + Retry and re-attaches a replaced instance.
4. D7 export: a lost engine during capture → `replays.export.error.gpuLost`.
5. D8 two flows; D9 engine case `corrupt-demo`, systems doc, changelog.

Already done and only named as proof: AC4 (main cap), AC8 (ENOSPC), AC9's mechanism.
Engine work: D9 runs `npm run test:engine -- --only=corrupt-demo` on the existing build in
`.engine-build/`; never concurrent with another engine build (Docker via cmd.exe).

## Deliverables

- [x] **D1 — Engine error mapper.** New `src/renderer/src/modules/replays/integrated/errors.ts`
      exports `mapEngineError(stateError: string, demoState: number): Extract<PlayerEvent, { kind: 'error' }>`
      (`PlayerEvent` from `@shared/replays/player-api`). A pattern table, first match wins,
      case-insensitive: `Couldn't read demo` → `replays.integrated.error.demoCorrupt`;
      `Couldn't load (\S+): No such file or directory` → `replays.integrated.error.missingData`
      `{ file: <captured path> }`; `Z_Malloc|Z_TagMalloc|out of memory|Aborted\(OOM\)|Cannot enlarge memory`
      → `replays.integrated.error.outOfMemory`; anything else → `replays.integrated.error.engine`
      `{ detail }` with detail = first line, max 120 chars + "…". Keys in
      `src/renderer/src/modules/replays/locale/en.json` under `replays.integrated.error`:
      `demoCorrupt` "This demo file is damaged and cannot be played further.", `missingData`
      "Integrated playback is missing {{file}}. Play this demo in engine mode.", `outOfMemory`
      "Integrated playback ran out of memory. Play this demo in engine mode."; refresh
      `src/renderer/src/i18n/__snapshots__/en.bundle.json`. Test `errors.test.ts` (same folder):
      one case per row incl. the real texts `Couldn't read demo: Unexpected end of file` and
      `Couldn't load maps/q2dm1.bsp: No such file or directory`, and the shortening.
- [x] **D2 — Main refuses a manifest without pak0.** `src/main/modules/replays/integrated-session.ts`:
      after the manifest is collected and before the size cap check (~line 349), when no file has
      vpath `baseq2/pak0.pak`, `return fail('replays.integrated.error.missingData', { file: 'pak0.pak' })`
      (a `MISSING_DATA` const beside `DATA_TOO_LARGE`). Test in
      `src/main/modules/replays/integrated-session.test.ts`: "a manifest without pak0.pak is refused
      as missing data and leaves no token"; give existing fixtures there a pak0 where they need one.
- [x] **D3 — Fake engine failure switches.** `src/renderer/src/modules/replays/integrated/fake-engine.ts`:
      counters get `failOn: 'load' | 'frame' | 'oom' | null` and `failMessage: string | null`
      (one-shot, like `failNext`). `load`: the next demo command (callMain `+demo` or console `demo`)
      records an error in the state struct (`errorSeq++`, `demoState = 4`, `error` = message, default
      `Couldn't load maps/q2dm1.bsp: No such file or directory`). `frame`: after 1 s of play the
      same recording with default `Couldn't read demo: Unexpected end of file`. `oom`: the next
      `_q2l_frame` throws `new Error(message ?? 'Aborted(OOM)')`. A new demo command resets
      `demoState` and `error` like the real engine. `scripts/lib/fake-engine.mjs`: add
      `setFakeFailOn(page, mode, message?)` — sets the counters directly when present, else
      intercepts the first assignment exactly like `setFakeDemoLength`. Tests in `fake-engine.test.ts`.
- [x] **D4 — The integrated player reports every engine failure.** `integrated-player.ts` (same
      folder) + `integrated-player.test.ts`, plus `engine-loader.ts` (+ test):
      (a) the `errorSeq` branch of `diff` and the `_q2l_frame` catch in `tick` both emit
      `mapEngineError(text, demoState)` (from `./errors`) instead of the raw `ENGINE_ERROR`;
      (b) `load` records `errorBase = readState(...).errorSeq` just before `deps.play`; `onPlaying`
      emits the mapped error instead of `loaded` when `s.errorSeq > errorBase` (an ERR_DROP during the
      blocking demo command, e.g. a missing map);
      (c) a throw out of `_q2l_frame` also discards the instance: new dep `discardEngine()` (default
      `engineLoader.discard`), `module = engineHost = snapshot = null`, so the next `load` builds a
      fresh instance; `engine-loader.ts` gets `onDiscard(listener): () => void`, fired by `discard`;
      (d) the existing `onLost` handler additionally emits `{ kind: 'paused', paused: true }` then
      `{ kind: 'error', key: 'replays.integrated.error.gpuLost' }` when a demo was loaded, and keeps
      `latest` so `latestPosition()` still answers. Tests: "an engine error recorded during the demo
      command is reported instead of loaded", "a truncated demo reports demoCorrupt", "a failed
      allocation reports outOfMemory and the next load starts a new instance", "a lost context pauses,
      reports gpuLost, and a load with startAtMs resumes at the last position", "after an engine
      error another demo loads and plays". The `gpuLost` locale key arrives in D6.
- [x] **D5 — A failure after load shows on the stage and locks the timeline.**
      `src/renderer/src/modules/replays/playback-store.ts`: in `onIntegratedEvent`'s `error` case
      after `loaded`, also `setStageReason({ key, params }, false)` — except `gpuLost`, which the
      canvas overlay shows (D6). `control-availability.ts`: a new input `failed: LocalizedMessage | null`;
      when set, every steering control (seek, speed, step, pause, export, cinema) is disabled with that
      reason; Play/Stop stay. `components/DemoTimeline.tsx` passes `pv?.error ?? null`. Archetype: the
      Demos stage (DS-A1 detail pane); no new component — reasons render as today's visible reason
      text (`replays-stage-reason`). Tests in `control-availability.test.ts` ("a failed session locks
      every steering control with its reason") and `playback-store.test.ts` ("an error after loaded
      shows on the stage without the engine-mode offer").
- [x] **D6 — Lost GPU: text, Retry, re-attach.** `integrated/EngineCanvas.tsx` (+ test): the `lost`
      overlay shows `replays.integrated.error.gpuLost` ("The graphics device was reset. Retry continues
      where the demo stopped.") — rename `contextLost` in `replays/locale/en.json` and the snapshot —
      and below it a kit `Button size="sm"` (`components/ui/Button`, as the stage's "Play in engine
      mode" button in `DemoStage.tsx`) labelled with the shell's existing `Retry` key under `common` in
      `en.shell.json`, `data-testid="replays-engine-retry"`. Click → new store action
      `retryIntegrated()` in `playback-store.ts`: sends `load` for the session's `demoId` and
      installation (keep `installationId` on the integrated session) with
      `startAtMs = playerView.positionMs`; the existing 'loading' effect re-attaches. EngineCanvas also
      subscribes to `loader.onDiscard` (D4) and re-runs its load effect on the next `loading` phase,
      as the lost path does, without the lost text. Update the expected text in
      `scripts/flows/replays-integrated-canvas.mjs`. Tests: "Retry reloads the demo at the last
      position", "a discarded instance is replaced on the next play".
- [x] **D7 — Export ends on a lost engine.** `src/renderer/src/modules/replays/integrated/engine-capture.ts`:
      a step or capture call while `module()` is null throws a new exported `EngineLostError`.
      `export/export-controller.ts` `failureOf`: `EngineLostError` → `{ key: 'replays.export.error.gpuLost' }`
      (the existing catch already runs `output.cancel()` and `sink.abort`). Key in `replays/locale/en.json`
      under `replays.export.error`: "The graphics device was reset during the export. The partial
      video was deleted." + snapshot. Tests in `export-controller.test.ts`: "an engine lost during
      the capture cancels the output, aborts the file and reports gpuLost", and an existing or new
      "an encoder error reports encodeFailed and aborts the file".
- [x] **D8 — Two flows.** Mirror `scripts/flows/replays-integrated-export.mjs` (fixture, save file,
      fake engine) and register both like it in `scripts/flows/areas.json`.
      `scripts/flows/replays-integrated-errors.mjs` steps: `failOn 'frame'` → stage reason shows
      the demoCorrupt text, timeline controls `aria-disabled`; another demo then plays (loaded);
      `failOn 'load'` → missingData text with the map and `replays-stage-play-engine` visible;
      fixture's `baseq2/pak0.pak` renamed away → missingData `pak0.pak` + engine-mode button (restore
      it); `failOn 'oom'` → outOfMemory text, next Play paints again; `WEBGL_lose_context` → gpuLost
      overlay, `replays-engine-retry` → playing again with position ≥ the position before the loss.
      `scripts/flows/replays-export-context-loss.mjs`: start an export, lose the context mid-way →
      export gpuLost text, no `.mp4` and no `.part` in the target folder; then start another export
      and close the app via `titlebar-close` (as `quit-persists-state.mjs`), wait for close → target
      folder still empty.
- [x] **D9 — Engine case, docs, changelog.** `scripts/engine/test-engine.mjs` (+ the case-name const
      in `golden.mjs` next to `AV_SYNC_CASE`): case `corrupt-demo`, run only with
      `--only=corrupt-demo`, copies a demo from `tests/engine/demos/` truncated to 60 % of its bytes,
      plays it in the real engine until `error_seq > 0`, maps `error` through `errors.ts` (bundled
      with esbuild as `av-sync-check.mjs` imports `onset.ts`) and fails unless the key is
      `replays.integrated.error.demoCorrupt`. `docs/systems/replays-module.md` Limitations: replace
      the lost-context sentence (gpuLost + Retry at the last position), add the 1 GiB data cap
      (`dataTooLarge`), missing pak0/map → `missingData`, OOM discards the instance, MVD2 not yet in
      integrated mode (story 319). `CHANGELOG.md` `## Unreleased` `### Fixed`: one line, e.g.
      "Integrated playback and exports end with a clear message on broken demos, missing data or GPU resets."

## Model Hints

- D4 → deliverable-hard: the error-before-`loaded` baseline, the instance discard and the lost
  handler all touch the player's generation/loop state, where a wrong ordering either emits
  `loaded` over an error, keeps stepping a dead module, or breaks the next load (AC2's regression).
- Review: → default

## Acceptance Tests

- AC1 → e2e `scripts/flows/replays-integrated-errors.mjs` › replays-integrated-errors (step "a
  truncated demo shows demoCorrupt and locks the timeline"); unit
  `src/renderer/src/modules/replays/integrated/integrated-player.test.ts` › "a truncated demo reports demoCorrupt"
- AC2 → e2e `scripts/flows/replays-integrated-errors.mjs` › replays-integrated-errors; unit
  `integrated-player.test.ts` › "after an engine error another demo loads and plays"
- AC3 → unit `src/main/modules/replays/integrated-session.test.ts` › "a manifest without pak0.pak is
  refused as missing data and leaves no token"; unit `integrated-player.test.ts` › "an engine error
  recorded during the demo command is reported instead of loaded"; e2e
  `scripts/flows/replays-integrated-errors.mjs` › replays-integrated-errors (hint visible)
- AC4 → unit `src/main/modules/replays/integrated-session.test.ts` › "game data over the limit is
  refused with its size in MB" (exists)
- AC5, AC6 → unit `integrated-player.test.ts` › "a lost context pauses, reports gpuLost, and a load
  with startAtMs resumes at the last position"; unit `EngineCanvas.test.tsx` › "Retry reloads the
  demo at the last position"; e2e `scripts/flows/replays-integrated-errors.mjs` › replays-integrated-errors
- AC7 → unit `src/renderer/src/modules/replays/export/export-controller.test.ts` › "an engine lost
  during the capture cancels the output, aborts the file and reports gpuLost"; e2e
  `scripts/flows/replays-export-context-loss.mjs` › replays-export-context-loss
- AC8 → unit `src/main/modules/replays/export-sink.test.ts` › "a write failing with ENOSPC answers
  diskFull and deletes the partial file" (exists)
- AC9 → e2e `scripts/flows/replays-export-context-loss.mjs` › replays-export-context-loss (quit
  step); unit `src/main/modules/replays/export-sink.test.ts` › "abort while writes are in flight
  leaves no file" (exists)
- AC10 → unit `integrated-player.test.ts` › "a failed allocation reports outOfMemory and the next
  load starts a new instance"; e2e `scripts/flows/replays-integrated-errors.mjs` › replays-integrated-errors
- AC11 → unit `src/renderer/src/modules/replays/integrated/errors.test.ts`; e2e
  `scripts/flows/replays-integrated-errors.mjs` › replays-integrated-errors; engine lane
  `npm run test:engine -- --only=corrupt-demo` (local, needs the built engine)
- AC12 → unit `src/renderer/src/i18n/keys.test.ts` › "every leaf key is referenced literally or under
  an allowlisted dynamic prefix" and `bundle.test.ts` › "the merged bundle matches the pre-split
  snapshot"; the Limitations text is checked by /build's systems-doc review (D9), not a test.
- manual residue: on a real GPU, a driver reset or sleep/resume during playback recovers through
  Retry — needs real GPU hardware and a driver reset no automated runner can trigger.

## Done

Integrated playback and exports now end in a clear, localized message for broken demos, missing data, out-of-memory and GPU resets; the launcher stays usable and a lost GPU offers Retry at the last position. An export hit by a lost engine reports `replays.export.error.gpuLost` and deletes its partial file.

Change type: fix

Commit message: `312: engine and export failures end in a clear message (mapper, pak0 refusal, gpuLost + Retry, export gpuLost, two flows, corrupt-demo engine case)`

Verification (narrow gate): build, typecheck, lint, design-scan green; `npx vitest run --changed HEAD` 185 files / 1867 tests green (+ replays and i18n folders, 1390 tests); e2e `ui:flows --affected` both shards plus `ui:flow -- replays-integrated-canvas` green (flows `replays-integrated-errors`, `replays-export-context-loss`); engine `node scripts/engine/test-engine.mjs --only corrupt-demo` green. AC1-AC12 each walked: named test ran and passed. Review: stage 1 PASS, no fix cycle.
Manual residue: real GPU driver reset or sleep/resume during playback recovers through Retry (needs real hardware).

Decisions (build):

- The fake engine `recordError` now writes the state struct (`publishState`); it had only updated the counters, so `onPlaying` could not see the load error.
- The engine case is run as `npm run test:engine -- --only corrupt-demo` (space form, the script's existing convention); `--only=corrupt-demo` is not parsed by `parseArgs`.
- `index.test.ts` fixture gained `baseq2/pak0.pak` because of the new pak0 refusal.
- Engine-loader `teardown` ignores a throw from `disconnect()` (an aborted module throws on every ccall).
- The export trigger in `DemoTimeline.tsx` is also disabled on `pv.error`; unfixed review note: no visible reason text for gpuLost there (reason shows on the canvas overlay). The EngineCanvas "Retry reloads..." test asserts the call only; the last-position proof is in `playback-store.test.ts`. The unused `_demoState` mapper parameter is kept for the specified signature.
- The AC9 flow closes via `dispatchEvent('click')` on `titlebar-close` because the modal export dialog's backdrop covers the titlebar.

tiers: D 9 / hard 1 · review default · cycles 0 · agents 14
