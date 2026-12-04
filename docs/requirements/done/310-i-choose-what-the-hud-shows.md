---
id: 310
title: I choose what the HUD shows in both modes
status: done # draft -> ready -> in-progress -> done
created: 2026-10-30
---

## Requirement

As a viewer I want to turn the demo's HUD parts on and off — status bar, crosshair, chat HUD, all
2D — so that I can watch a scene without distraction or prepare it for an export.

Context:

- `HudOptions` in [concept §9.1](../../concepts/integrated-demo-player.md), the native adapter in
  [concept §9.4](../../concepts/integrated-demo-player.md) (`setHud` → fixed console lines plus the
  restore list), overlays off in [concept §8.3](../../concepts/integrated-demo-player.md).
- Q2PRO cvars: `scr_draw2d` 0/1/2, `scr_chathud`, `crosshair`, `scr_demobar`, `scr_showpause`
  (manual and `q2pro:src/client/screen.c` `SCR_Draw2D`).
- Engine-mode restore: `SESSION_RESTORE_CVARS` in `src/main/modules/replays/demo-play.ts`, helper
  `src/main/modules/replays/session-cvar-restore.ts`; `scr_chathud` is already on it through
  `NOTIFY_SESSION_CVARS` (`playback-channel/protocol.ts`).
- Integrated: `q2l_set_cvar` with an allowlist in JS ([[294]] / [[296]]).
- Constraints: allowlist and the `HudOptions` → cvar-line mapping are one pure function in
  `src/shared/replays/hud-options.ts`, used by both adapters. In engine mode the lines go as
  `+set` at launch (like `notifySessionArgs`), otherwise via `playbackConsoleSend`; story 174
  AC4 is the model for keeping them out of the config. Persistence: a new contract-first handler
  pair `hudOptionsRead/Write` with a zod schema, or the existing settings structure, following
  `persisted.ts`. UI: a small menu in the timeline bar (`components/ui/Menu.tsx`).
- Not in scope: export HUD presets ([[308]]); showing HUD values in the launcher UI ([[315]]).
- Depends on: [[297]].

Expected manual residue: real engine in both modes — do status bar and crosshair visibly go, and
is the installation's config unchanged after the session?

## Acceptance Criteria

- [x] **AC1** — In integrated mode, choosing "2D off" in the HUD menu makes the adapter call
      `q2l_set_cvar('scr_draw2d', '0')` (unit test), and the fake-engine flow shows the menu
      state.
- [x] **AC2** — In engine mode (Q2PRO), choosing "Crosshair off" makes `NativePlayer` send exactly
      the console line `crosshair 0` through `playbackConsoleSend` (stub-engine command log,
      `Q2L_UI_ENGINE_COMMAND_LOG`).
- [x] **AC3** — `scr_draw2d`, `crosshair`, `scr_demobar` and `scr_showpause` are in
      `SESSION_RESTORE_CVARS`; after an engine session that changed them, the installation's
      config holds the earlier archived values (`npx vitest run src/main/modules/replays/demo-play.test.ts`).
- [x] **AC4** — A `setHud` command with a cvar name outside the allowlist is refused with
      `fail('replays.player.error.hudOption')` (`npx vitest run src/shared/replays/hud-options.test.ts`).
- [x] **AC5** — In an R1Q2 session the HUD menu is disabled, with a visible reason text.
- [x] **AC6** — HUD options chosen once apply again to the next demo in the same mode
      (persisted in the `replays` slot, forgiving parse).
- [x] **AC7** — `npm run ui:flow -- replays-hud-options` is green and the flow is registered in
      `scripts/flows/areas.json`.
- [x] **AC8** — `docs/systems/replays-module.md` lists the new restore cvars.

## Open Questions

## Decisions (Sprint)

- **Reuse what exists.** `hudOptionsSchema`, the `setHud` command, `capabilities.hud`, the
  integrated `setHud` case and the `hudR1q2` key already exist (stories 292–297), so this story
  moves the option → cvar map into `src/shared/replays/hud-options.ts` instead of adding a second one.
- **The allowlist is the option → cvar map.** `hudCvarSettings` parses the options with a
  strict partial schema and refuses an unknown key or a bad value with `replays.player.error.hudOption`.
  Both adapters only ever reach a cvar through that map, so no free cvar name can get in.
- **Engine-mode values go out at launch as `+set` from main's persisted state, not from the
  request payload.** Main already does this for `demoVolume`, and the renderer then cannot inject
  cvar values into the command line.
- **The launch sends only the options that differ from the mode's defaults.** A user who never
  opens the menu then gets exactly today's command line. `crosshair 1` also never overwrites the
  crosshair style chosen in their config.
- **The HUD launch args come after `notifySessionArgs`.** Otherwise a chosen "Chat HUD off"
  (`+set scr_chathud 0`) is overridden by story 174's `+set scr_chathud 1`.
- **Options are persisted per mode** (`replays.hudOptions: { engine, integrated }`). The defaults
  differ (integrated starts with the demo bar and pause overlay off, concept §8.3), and AC6 speaks
  of "the same mode".
- **The forgiving parse works per mode.** A broken mode object falls back to that mode's defaults
  and leaves the other mode alone, like `playbackMode`.
- **Changing an option in a session applies first, then persists.** The menu sends `setHud` to the
  player and calls `hudOptionsSet` only on `ok`. On a refusal it shows a toast, and the remembered
  choice stays what the engine shows.
- **Integrated mode applies the remembered options on `loaded`.** The store sends one `setHud`
  with the non-default fields after the session lines of `integrated-session.ts`, so a chosen
  "Demo bar on" wins over the session's `scr_demobar 0`.
- **The menu is six checkbox items: "2D HUD", "Status bar", "Crosshair", "Chat HUD", "Demo bar"
  and "Pause overlay".** Unchecking "2D HUD" is AC1's "2D off" (`scr_draw2d 0`, checking it again
  gives 2). "Status bar" toggles 2 ↔ 1 and is disabled while 2D is off. Five independent toggles
  read more clearly than a three-way radio for one cvar.
- **The kit `Menu` gets checkable items** (`checked?: boolean` → `role="menuitemcheckbox"`,
  `aria-checked`, a check mark). Selecting a checkable item keeps the menu open. The design
  system maps "a short list" to `Menu` (DS-C4: no own overlay), and the kit has no checked state
  yet. Toggling five options should not need five reopenings.
- **The trigger is an `IconButton` with an inline-SVG "HUD" glyph and the visible label "HUD",
  placed in the transport row before cinema/fullscreen.** That row is where the view controls
  live (story 297).
- **R1Q2 uses the established shared reason line.** `control-availability.ts` gets a `hud`
  control, the trigger is `aria-disabled` and `aria-describedby` points at
  `replays-playback-engine-reason`, and that line's text gains "HUD options" (CLAUDE.md platform
  parity, DS-S4). It does not get its own extra line, because story 297 fixed one combined R1Q2
  line.
- **After an export, `useExport` restores the session's chosen `draw2d` instead of the fixed 2.**
  Otherwise an export silently undoes the user's "2D off".
- **The stub engine logs the five HUD cvars like `s_volume`.** AC2's flow can then read
  `crosshair 0` from `Q2L_UI_ENGINE_COMMAND_LOG`.
- **One new flow, `replays-hud-options`, walks both modes and the remembered choice.** The R1Q2
  criterion is a step in the existing `replays-play-r1q2`, because every new flow costs every full
  run.
- **CHANGELOG gets one line under `### Added`**, because the HUD menu is new and visible to users.

## Plan

Seven Ds in order. Shared first, then the adapters, then main, then the kit, the renderer state
and the UI.

1. **D1** `src/shared/replays/hud-options.ts`: allowlist map, defaults per mode,
   `hudCvarSettings` (refuses with `hudOption`), `hudConsoleLines`, `hudDiffFromDefaults`. Adds
   the i18n key.
2. **D2** Adapters: the integrated player uses D1 (AC1). The native player sends one
   `consoleSend` per line (AC2). The stub engine logs the HUD cvars.
3. **D3** Persistence: the `replays.hudOptions` slot, its forgiving parse, setter and fixtures.
   The module-bus handlers `hudOptionsRead`/`hudOptionsSet` (contract → main). Systems doc:
   Persisted state + Handlers.
4. **D4** Engine launch (hard): `SESSION_RESTORE_CVARS` gains the four cvars. A `hudOptions` dep
   in `demo-play.ts` emits `+set` lines for the non-default fields after `notifySessionArgs`.
   Systems doc: restore cvars.
5. **D5** Kit: `Menu` checkable items.
6. **D6** Renderer state: client functions, `hud-options-store.ts`, integrated apply on `loaded`,
   and the export restoring the chosen `draw2d`.
7. **D7** UI: `HudMenu.tsx` in `DemoTimeline`, a `hud` control in `control-availability.ts`, the
   R1Q2 reason text, locale strings, the flow `replays-hud-options` and its `areas.json` entry, an
   R1Q2 step in `replays-play-r1q2`, and CHANGELOG.

Main/preload channel parity: replays uses the module bus (`src/shared/modules/replays.ts`). The
coverage test `src/main/modules/handler-coverage.test.ts` must stay green after D3.

## Deliverables

- [x] **D1 — One pure HUD option → cvar map with an allowlist.** Files:
      `src/shared/replays/hud-options.ts` (new), `src/shared/replays/hud-options.test.ts` (new),
      `src/renderer/src/modules/replays/locale/en.json`, and
      `src/renderer/src/i18n/__snapshots__/en.bundle.json` (regenerate the way the repo's i18n
      bundle test says). - Pure module (no node/DOM/electron). Import `HudOptions` and `hudOptionsSchema` from
      `src/shared/replays/player-api.ts`, `PlayerMode` from `src/shared/replays/player-mode.ts`,
      and `ok`/`fail`/`Outcome` from `@shared/types`. - `HUD_CVARS` maps each option to its cvar: `draw2d`→`scr_draw2d`, `chatHud`→`scr_chathud`,
      `crosshair`→`crosshair`, `demoBar`→`scr_demobar`, `showPause`→`scr_showpause`. - `HUD_CVAR_NAMES` is the readonly list of the five names. - `DEFAULT_HUD_OPTIONS: Record<PlayerMode, HudOptions>`: - engine: `{draw2d:2, chatHud:true, crosshair:true, demoBar:true, showPause:true}`; - integrated: the same, but `demoBar:false, showPause:false` (concept §8.3). - `hudCvarSettings(options: unknown): Outcome<ReadonlyArray<{ name; value: string }>>`
      parses with `hudOptionsSchema.partial().strict()`. Any failure gives
      `fail('replays.player.error.hudOption')`. A boolean maps to `'1'`/`'0'` and `draw2d` to
      `String(n)`. The order follows the keys of `HUD_CVARS`, never the input. - `hudConsoleLines(options)` returns `Outcome<string[]>` of `"<name> <value>"` lines. - `hudDiffFromDefaults(mode, options: HudOptions): Partial<HudOptions>` returns only the
      fields that differ from `DEFAULT_HUD_OPTIONS[mode]`. - Add `"hudOption": "That HUD option is not available."` under `replays.player.error` in
      `en.json`. - Tests: - "a HUD option outside the allowlist is refused" covers an unknown key `{ fov: 90 }`, a
      bad value `{ draw2d: 3 }` and a non-object, each giving `hudOption`. - "HUD options map to their cvars in a fixed order" covers
      `{crosshair:false, draw2d:0}` → `scr_draw2d 0`, `crosshair 0`. - "only options that differ from the mode's defaults are kept" covers both modes. - Acceptance: `npx vitest run src/shared/replays/hud-options.test.ts` is green.

- [x] **D2 — Both adapters set the HUD through the one map.** Files:
      `src/renderer/src/modules/replays/integrated/integrated-player.ts`, its test
      `integrated-player.test.ts`, `src/renderer/src/modules/replays/native/native-player.ts`, its
      test `native-player.test.ts`, and `scripts/lib/stub-engine.cjs`. - Integrated: delete the local `HUD_CVARS` (around l.38–44). `case 'setHud'` (around
      l.330) calls `hudCvarSettings(command.options)` from
      `src/shared/replays/hud-options.ts`. On fail it returns that outcome. Otherwise it makes
      one `mod.ccall('q2l_set_cvar', null, ['string','string'], [name, value])` per setting.
      Keep the existing HUD test green. - Native: replace `gated('hud', () => fail('replays.player.error.notImplemented'))`
      (around l.172) with `gated('hud', …)`. It runs `hudConsoleLines(command.options)` and, on
      ok, sends one `client.consoleSend(line)` per line in order, through the same `run()`
      wrapper as `console`. A refusal from main surfaces as today. - Update the existing `native-player.test.ts` case that expected `notImplemented` for
      `setHud` (around l.252). - Stub engine: add `scr_draw2d`, `scr_chathud`, `crosshair`, `scr_demobar` and
      `scr_showpause` to the known `cvars` Map (around l.107–117) and to the logged list
      (around l.500, next to `s_volume`). Then `crosshair 0` is logged as `crosshair 0` and no
      longer as an unknown command. - Tests: - integrated: "turning the 2D HUD off sets scr_draw2d 0 in the engine". `setHud
{draw2d:0}` gives exactly one `ccall('q2l_set_cvar', …, ['scr_draw2d','0'])`. - native: "crosshair off sends exactly the console line crosshair 0". `setHud
{crosshair:false}` gives exactly one `consoleSend('crosshair 0')`. - native: "an R1Q2 session refuses HUD options". Keep or adapt the existing gate test. - Acceptance: both test files are green.

- [x] **D3 — HUD options are remembered per mode.** Files:
      `src/main/modules/replays/persisted.ts`, `persisted.test.ts`, the fixtures under
      `src/main/modules/__fixtures__/state/*.expected.json` that carry `"playbackMode"`,
      `src/shared/modules/replays.ts`, `src/main/modules/replays/index.ts`,
      `src/main/modules/replays/index.test.ts`, and `docs/systems/replays-module.md`. Mirror
      `playbackMode` end to end. - `ReplaysState.hudOptions: Record<PlayerMode, HudOptions>`. The default comes from
      `DEFAULT_HUD_OPTIONS` in `src/shared/replays/hud-options.ts`. - `parseReplaysState` uses `hudOptionsSchema.safeParse` per mode and falls back per mode. - Setter `setHudOptions(state, mode, options)` mirrors `setPlaybackMode`. - Contract: add `hudOptionsRead: 'hudOptions.read'` and `hudOptionsSet: 'hudOptions.set'`
      next to `playbackModeRead/Set` (around l.71). Add strict schemas
      `hudOptionsReadInputSchema` and
      `hudOptionsSetInputSchema = z.object({ mode: playerModeSchema, options: hudOptionsSchema }).strict()`,
      registered like l.799–800. Handler types go like l.933. `hudOptionsSet` returns the
      stored record. - Main handlers go next to `index.ts` l.695. - Systems doc: a `hudOptions` bullet under `## Persisted state` and the two handlers under
      `## Handlers`. - Tests: - persisted: "HUD options parse forgivingly per mode". A broken `integrated` object
      falls back to integrated defaults, and `engine` is kept. - index: "HUD options persist across a reload" (mirror `index.test.ts:546`) and "a HUD
      options write with an unknown field is rejected" (mirror :559). - Acceptance: `npx vitest run src/main/modules/replays/persisted.test.ts
src/main/modules/replays/index.test.ts src/main/modules/handler-coverage.test.ts` is green.

- [x] **D4 — Engine sessions launch with the remembered HUD and restore the config.** Files:
      `src/main/modules/replays/demo-play.ts`, `src/main/modules/replays/index.ts` (dep wiring
      only), `src/main/modules/replays/demo-play.test.ts`, and `docs/systems/replays-module.md`. - `SESSION_RESTORE_CVARS` (around l.52–57) gains `HUD_CVAR_NAMES` from
      `src/shared/replays/hud-options.ts`. Deduplicate: `scr_chathud` is already in through
      `NOTIFY_SESSION_CVARS`. The list must hold each name once. - New dep `hudOptions: () => HudOptions`, wired in `index.ts` like `demoVolume` (around
      l.479) as `replaysState(app.state).get().hudOptions.engine`. - For a non-R1Q2 launch, build `hudArgs` as `+set <name> <value>` for
      `hudCvarSettings(hudDiffFromDefaults('engine', deps.hudOptions()))`. Add them in both
      `beforeDemo(...)` paths: - the channel path, next to `volumeArgs` (around l.368); - the non-channel path (around l.340). - The args must land after `notifySessionArgs()`' `+set scr_chathud 1` on the final
      command line. Check where `windowsLaunchArgs`/`linuxLaunchArgs` put `argsBeforeDemo`
      relative to `beforeDemo`. If they come later, put them after. - R1Q2 gets none, because it restores the whole file. A failed parse sends nothing and does
      not block the launch. - The `overridesRestoreCvar` check (around l.376) then also sees HUD `+set`s. Keep the
      snapshot-before-spawn behaviour. - Systems doc: under `## Handlers` → `demoPlay`, name the HUD launch args and the four new
      restore cvars. Add the list of session-restore cvars to the `session-cvar-restore.ts` line
      in `## Map`. - Tests in `demo-play.test.ts`: - "an engine session restores the HUD cvars it changed to the config's earlier values".
      Mirror `'a channel playback without a stage rect is still snapshotted'` (around l.960)
      and `'a stage launch snapshots before spawn and restores after exit'` (l.925). Assert
      that restore runs with names including `scr_draw2d`, `crosshair`, `scr_demobar` and
      `scr_showpause`. Then, through the real restore helper on a temp config if the file
      already does that, assert that their archived values are back after `exited`. - "remembered HUD options launch as +set after the session's chat HUD line". With
      `{…defaults, chatHud:false, crosshair:false}`, the final args contain `+set crosshair 0`
      and `+set scr_chathud 0`, and the latter comes after `+set scr_chathud 1`. - "default HUD options add nothing to the command line". - "an R1Q2 launch carries no HUD args". - Acceptance: `npx vitest run src/main/modules/replays/demo-play.test.ts
src/main/modules/replays/demo-play.volume.test.ts
src/main/modules/replays/session-cvar-restore.test.ts` is green.

- [x] **D5 — Kit `Menu` has checkable items.** Files:
      `src/renderer/src/components/ui/Menu.tsx` and its test (`Menu.test.tsx` next to it; create
      it if missing, mirroring a sibling kit test). - `MenuItem` gains `checked?: boolean`. When `checked` is defined: - the row is `role="menuitemcheckbox"` with `aria-checked`; - an inline-SVG check mark sits in the icon slot (empty slot when false), using existing
      tokens, no literal colours; - `onClick` calls `onSelect` without closing the menu. - Plain items keep closing. - The keyboard walk and focus queries (l.74, l.80) must include `menuitemcheckbox`. - Disabled checkable items behave like disabled plain items, and `hint` still renders. - Tests: - "a checkable item reports its state and keeps the menu open"; - "the arrow keys walk checkable items too". - Acceptance: the test file is green, and `node scripts/design-scan.mjs
src/renderer/src/components/ui/Menu.tsx` shows no hits on the changed lines.

- [x] **D6 — The renderer knows the remembered HUD and applies it.** Files:
      `src/renderer/src/modules/replays/client.ts`,
      `src/renderer/src/modules/replays/hud-options-store.ts` (new; mirror `playback-mode-store.ts`),
      its test `hud-options-store.test.ts`,
      `src/renderer/src/modules/replays/playback-store.ts` and its test, and
      `src/renderer/src/modules/replays/export/useExport.ts` and its test. - Client: `readHudOptions()` and `setHudOptions(mode, options)` over
      `REPLAYS_HANDLERS.hudOptionsRead/Set`, next to l.352–358. - Store: `useHudOptionsStore` with `{options: Record<PlayerMode,HudOptions>, loaded, load(),
set(mode, options)}`. `load` is idempotent and `set` takes main's answer, like
      `playback-mode-store.ts`. The default comes from `DEFAULT_HUD_OPTIONS`. - `playback-store.ts`: in `case 'loaded'` (around l.372), for an integrated session only,
      compute `hudDiffFromDefaults('integrated', useHudOptionsStore.getState().options.integrated)`.
      When it is non-empty, call `player.send({ kind: 'setHud', options: diff })` once. Engine
      sessions send nothing, because main applied it at launch. - `useExport.ts`: replace the fixed `RESTORE_DRAW2D = 2` (l.55–56) with the current mode's
      remembered `draw2d` from the store. - Tests: - "remembered integrated HUD options are applied once the demo is loaded"; - "an engine session does not resend the remembered HUD"; - "an export restores the chosen 2D setting"; - a store test for `set` taking main's answer. - Acceptance: those test files are green.

- [x] **D7 — The HUD menu in the timeline bar.** Files:
      `src/renderer/src/modules/replays/components/HudMenu.tsx` (new) with
      `HudMenu.test.tsx` (new), `src/renderer/src/modules/replays/components/DemoTimeline.tsx`,
      `src/renderer/src/modules/replays/control-availability.ts` and its test,
      `src/renderer/src/modules/replays/locale/en.json`, the i18n bundle snapshot,
      `scripts/flows/replays-hud-options.mjs` (new), `scripts/flows/areas.json`,
      `scripts/flows/replays-play-r1q2.mjs`, and `CHANGELOG.md`. - Design: it lives in the timeline transport row of the Demos view (DS-A2 Browser; the
      playback stage has no archetype of its own, see README l.395). Map each need to a
      component: - a short list of on/off choices → kit `Menu` with `checked` items from D5; - the trigger → kit `IconButton` (24 px toolbar floor, CLAUDE.md deviation row); - the unavailable reason → the existing shared R1Q2 line (`UnavailableHint` pattern). - No raw `<button>`, no own overlay, inline SVG only. - `HudMenu` props: `{ mode, player, available, describedBy }`. - Trigger label "HUD", testid `replays-hud-menu`. - Items, ids `hud-draw2d|statusBar|crosshair|chatHud|demoBar|showPause`: - "2D HUD": checked = `draw2d > 0`, toggles 0 ↔ 2; - "Status bar": checked = `draw2d === 2`, toggles 2 ↔ 1, disabled with hint "Turn on
      the 2D HUD first" while `draw2d === 0`; - "Crosshair", "Chat HUD", "Demo bar", "Pause overlay". - Selecting builds the one-field patch and calls `player.send({kind:'setHud', options:
patch})`. On `ok` it calls `useHudOptionsStore.getState().set(mode, {...current,
...patch})`. On fail it calls `toastOutcomeError`. - While unavailable, the trigger is `aria-disabled` (stays focusable),
      `aria-describedby={describedBy}`, and toggle is never called (the gate pattern of
      DemoTimeline l.384–405 / `gate()` l.126). - `control-availability.ts`: add a `hud` control (`capabilities.hud`), so an R1Q2 session
      gets the shared reason. - `DemoTimeline`: render `HudMenu` before the cinema/fullscreen buttons, with
      `available`/`describedBy` from `controlAvailability`. Call
      `useHudOptionsStore.getState().load()` on mount. - `en.json`: - `replays.player.hud.*` labels and the status-bar hint; - append "HUD options" to `replays.playback.unavailable.r1q2` (l.257): "…volume, HUD
      options, console commands, …". - Flow `replays-hud-options`: mirror `replays-console-command.mjs` for `setup`, the
      `Q2L_UI_ENGINE_COMMAND_LOG` env and `makeEngineCommandsExpecter`, and
      `replays-integrated-timeline.mjs` for switching to integrated mode with the fake engine.
      Steps: 1. Engine mode (Q2PRO stub): play, open the HUD menu, uncheck "Crosshair", and
      `expectCommands(['crosshair 0'])`. 2. Stop and play again: the menu shows "Crosshair" unchecked. 3. Integrated mode: play, uncheck "2D HUD". The item shows `aria-checked="false"` and
      "Status bar" is disabled. - Register the flow in the `replays-playback` area of `areas.json` (l.~920–947) and add
      `HudMenu.tsx` and `hud-options-store.ts` to that area's paths. - `replays-play-r1q2.mjs`: add a step asserting that `replays-hud-menu` is `aria-disabled`
      and that the visible `replays-playback-engine-reason` text contains "HUD options". - `CHANGELOG.md` under `## Unreleased` → `### Added`: "- Demo playback: a HUD menu turns
      2D, status bar, crosshair, chat, demo bar and pause on or off." - Tests: - `HudMenu.test.tsx` "unchecking 2D HUD sends scr_draw2d off and disables the status
      bar" and "a refused HUD change is not remembered"; - `control-availability.test.ts` "an R1Q2 session disables the HUD menu with the shared
      reason". - Acceptance: those unit files are green, `npm run ui:flow -- replays-hud-options` and
      `npm run ui:flow -- replays-play-r1q2` are green, and the design scan of the changed
      renderer files is clean.

## Model Hints

- D4 → deliverable-hard. Two plausible-looking bugs pass a naive "args contain `+set crosshair
0`" test. A HUD `+set` placed before `notifySessionArgs`' `+set scr_chathud 1` is silently
  overridden. A HUD cvar missing from the deduplicated `SESSION_RESTORE_CVARS` (or a launch path
  that skips the snapshot) leaves the user's config permanently changed across
  `demo-play.ts`/`session-cvar-restore.ts`.

Review: → default

## Acceptance Tests

- AC1 → unit `src/renderer/src/modules/replays/integrated/integrated-player.test.ts` › "turning
  the 2D HUD off sets scr_draw2d 0 in the engine"; e2e `scripts/flows/replays-hud-options.mjs`
  (step 3: the menu shows "2D HUD" unchecked in integrated mode).
- AC2 → unit `src/renderer/src/modules/replays/native/native-player.test.ts` › "crosshair off
  sends exactly the console line crosshair 0"; e2e `scripts/flows/replays-hud-options.mjs` (step
  1: command log `crosshair 0`).
- AC3 → unit `src/main/modules/replays/demo-play.test.ts` › "an engine session restores the HUD
  cvars it changed to the config's earlier values".
- AC4 → unit `src/shared/replays/hud-options.test.ts` › "a HUD option outside the allowlist is
  refused".
- AC5 → e2e `scripts/flows/replays-play-r1q2.mjs` (new step: HUD menu `aria-disabled`, reason
  text visible); unit `src/renderer/src/modules/replays/control-availability.test.ts` › "an R1Q2
  session disables the HUD menu with the shared reason".
- AC6 → unit `src/main/modules/replays/persisted.test.ts` › "HUD options parse forgivingly per
  mode"; unit `src/main/modules/replays/index.test.ts` › "HUD options persist across a reload";
  unit `src/main/modules/replays/demo-play.test.ts` › "remembered HUD options launch as +set after
  the session's chat HUD line"; unit `src/renderer/src/modules/replays/playback-store.test.ts` ›
  "remembered integrated HUD options are applied once the demo is loaded"; e2e
  `scripts/flows/replays-hud-options.mjs` (step 2: the next demo shows the remembered choice).
- AC7 → e2e `scripts/flows/replays-hud-options.mjs` (the flow itself; registration in
  `scripts/flows/areas.json` is exercised by `npm run ui:flows -- --affected`).
- AC8 → docs lane `npm run check:docs` plus `/build`'s review of the systems-doc diff (D3, D4).
  A doc's content has no runtime behaviour to test.
- Manual residue: the real Q2PRO engine in both modes. Do the status bar and crosshair visibly
  disappear, and is the installation's `config.cfg` unchanged after the session? This needs the
  licensed game data and a real GPU, which the stub and the fake engine replace.

## Done

Added the HUD menu (six checkable items) to the demo timeline bar. One pure option-to-cvar map
(`src/shared/replays/hud-options.ts`) is the allowlist for both adapters. Engine sessions launch with the
remembered non-default options as `+set` after the session's chat HUD line and restore the config; integrated
sessions apply them on `loaded`. Options persist per mode (`replays.hudOptions`); the kit `Menu` gained checkable items.

Change type: feat
Commit message: `310: I choose what the HUD shows in both modes`

Decisions made during the build:

- `hudOptionsSchema` moved to a leaf `src/shared/replays/hud-options-schema.ts` (re-exported from `player-api.ts`) to break an import cycle with `shared/modules/replays.ts`.
- The trigger is an `IconButton size="lg"` like its transport neighbours, carrying `aria-label`/`title`, not a visible "HUD" text: the kit has no label-beside-glyph variant. Reason text for R1Q2 stays visible (shared line, now naming "HUD options").
- A Q2PRO launch without a channel but with non-default HUD options now also snapshots and restores the config.
- The store's `load()` shares one pending promise; the `loaded` case waits for it, so a slow read cannot skip the remembered HUD.
- `replays-hud-options` flow setup clears a stale stub-engine `quit` file; `keys.test.ts` got a `Crosshair` duplicate-label exception (same word, different surface).
- Fixed broken `../concepts` links in done stories 304-306, 308, 309 and this one (`check:docs` red from them).

Verification (narrow gate): typecheck (run as direct `npx tsc`; `npm run typecheck` hung twice on this machine), lint, build, build:dev green; `vitest --changed HEAD` 207 files / 2087 tests, no unhandled errors; design-scan 0 hits; `ui:flow replays-hud-options` and `replays-play-r1q2` green; `ui:flows --affected=HEAD` 106/106 flows ran and passed (shard 2 exits 1 only because quarantined `replays-play-r1q2` and `replays-timeline-burst` now pass: remove them from `scripts/flows/quarantine.json` when the maintainer agrees). `check:docs` link errors fixed after the run.
AC to test: AC1-AC8 each as in `## Acceptance Tests`, all named tests ran and passed; AC7 flow green and registered. Manual residue: real Q2PRO in both modes (status bar and crosshair visibly go, `config.cfg` unchanged after the session; needs licensed data and a GPU).
Review: stage 1 (default) PASS with findings; fixed the unawaited-load race and the missing "unavailable never sends" test. Left as is: the `windowsLaunchArgs`/`linuxLaunchArgs` builders are faked in the ordering test (order correct today); the useExport test covers only the integrated fallback; the trigger has no visible "HUD" text.
tiers: D 7 / hard 1 · review default · cycles 1 · agents 14
