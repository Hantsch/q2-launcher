---
id: 373
title: The crosshair shows in the integrated player
status: done # draft -> ready -> in-progress -> done
kind: feature
prototypes: none
created: 2026-12-12
---

## Requirement

When the HUD menu's crosshair option is on, I see a crosshair in the integrated player.

Context:

- User feedback, 2026-12-12: "crosshair is not showing in integrated player".
- The HUD menu has a Crosshair option since 0.10.0 (`hud-options-store.ts`, locale
  `replays...hud.crosshair`). The crosshair image or a `crosshair` value of 0 may be the cause;
  [[372]] applies the installation's config.
- R1Q2 installations show the visible reason `hudR1q2` for HUD options; that stays.

## Acceptance Criteria

- [x] **AC1** — With Crosshair on, the integrated player draws a crosshair at the screen centre in a
      dm2 demo and in an MVD2 demo.
- [x] **AC2** — With Crosshair off, none is drawn.
- [x] **AC3** — The choice survives switching demos and restarting the launcher.

## Open Questions

## Decisions (Sprint)

- **(User)** Blocker (Docker / shareware data): install and resume — Docker Desktop and Node 24.22.1 installed, shareware data cached on 2026-12-13 (A010).

- Root cause: Q2PRO registers `crosshair` with default `0` (`src/client/screen.c`, upstream pin),
  while the integrated HUD default is `crosshair: true` and `playback-store.ts`
  `applyRememberedHud` sends only differences from the defaults — so a default session never turns
  the crosshair on; this is pinned today by the test "an integrated session with default HUD
  options sends no setHud".
- The HUD toggle decides whether a crosshair is drawn; the installation's config ([[372]]) decides
  which one: "on" keeps a non-zero configured style, and turns `0` into the last style the host
  turned off, else `1` — AC1 is unconditional, and 372's AC3 names `crosshair` as a config value
  that must take effect.
- The on/off rule lives in the engine bridge (`q2l_set_cvar`), not in the renderer, because the
  host cannot read a cvar (replays-module.md, export section) and so cannot know the configured
  style.
- The rule ships as a new patch on top of the series (`0018`), not as an edit of `0011`, because
  later patches (`0014`, `0016`) touch the same bridge file and would need regenerating.
- An integrated session always sends `crosshair` with the remembered HUD once the demo is loaded;
  the other four options stay diff-only, because `scr_draw2d` (engine default `2`), `scr_demobar`
  and `scr_showpause` (both `0` via `SESSION_CVARS`) already match the HUD defaults. `scr_chathud`
  has the same mismatch (engine default `0`, HUD default on) but is out of this story's scope — a
  follow-up for the sprint review, not silently folded in.
- The drawn crosshair is proven in the engine lane (real wasm, dm2 and the MVD2), because the
  flows run the renderer's fake engine; the case runs in the default `test:engine` run, capped to
  the first seconds of each demo, so `verify:release` guards it.
- Restart persistence is proven by `state.json` (main round-trip test, and the flow reading the
  file off disk), not by relaunching the app — the flows prove persistence that way already
  (`servers-scan-settings.mjs`).
- No visible UI change: `HudMenu` and the R1Q2 reason `hudR1q2` stay as they are, so no design-system
  deliverable.

## Plan

Cause: engine default `crosshair 0` + diff-only HUD apply ⇒ no crosshair unless the user toggles.

1. **Engine (D1):** a new bridge patch (`0018`): in `q2l_set_cvar`, `crosshair` gets a rule — host `0` remembers a non-zero current style and
   sets `0`; host non-zero keeps a non-zero current value, else restores the remembered style,
   else sets the given value. Static patch test; engine rebuild.
2. **Engine lane (D2):** a `crosshair` case in `npm run test:engine` (default run): dm2 and the
   MVD2, crosshair off/on/styled, centre box compared; the off run matches the existing golden.
3. **Renderer (D3):** `applyRememberedHud` always includes `crosshair`; the fake engine learns
   `q2l_set_cvar` with the same crosshair rule; unit tests; the `replays-hud-options` flow walks on → off → next play → state.json; changelog line.

Order: D1 → D2 (needs the rebuilt engine) → D3 (independent of D1/D2, may run in parallel).
Depends on [[372]] being built first (sprint order): its config apply must run before the demo
is loaded, so the host's `crosshair 1` arrives after the configured style.

## Deliverables

- [x] **D1 — The engine bridge keeps the configured crosshair style.** Files: new
      `engine/patches/0018-web-q2l-host-crosshair-keeps-the-configured-style.patch` (made with
      `git format-patch` on the upstream checkout at `engine/UPSTREAM` with every existing patch
      applied; renumber if [[372]] already took `0018`), `scripts/engine/bridge-patch.test.mjs`,
      `docs/systems/replays-module.md`. Behaviour, in `src/unix/q2l_bridge.c` `q2l_set_cvar`
      (added by patch 0011; its allowlist stays exactly as it is), for the name `crosshair` only:
      (a) value `0` — if the current `crosshair` integer is > 0, remember it in a file-static
      `int`, then set `0`; (b) any other value — if the current integer is > 0, change nothing (a
      configured style wins); else if a remembered style > 0 exists, set that; else set the given
      value. Every other allowlisted cvar keeps the plain `Cvar_Set`. A short comment states the
      invariant: the host turns the crosshair on and off, the config chooses its style. Test in
      `bridge-patch.test.mjs` (mirror its `read(...)` and added-lines helpers): "host crosshair on
      keeps a configured style and restores the last style after off" — asserts on the added C
      lines of the new patch that the `crosshair` branch reads the current value, remembers it on
      `0`, and that the allowlist array is unchanged. Acceptance: the vitest file is green;
      `npm run engine:build` (Docker) builds with the new patch; the default
      `npm run test:engine` run stays green (existing goldens never set `crosshair`). Doc: one
      sentence in `docs/systems/replays-module.md` where the integrated HUD is described — the
      bridge's crosshair on keeps a configured style and restores the last style after off.

- [x] **D2 — The engine lane proves the crosshair is drawn (dm2 and MVD2).** Files:
      `scripts/engine/golden.mjs` (export `CROSSHAIR_CASE = 'crosshair'`, accepted by `--only`),
      `scripts/engine/golden/main.mjs` (pass a new env `Q2L_GOLDEN_CROSSHAIR` into the page
      config), `scripts/engine/golden/page.js` (`config.crosshair`: a list of steps, each
      `{ console: '<line>' }` or `{ set: '<value>' }`, run right after `playDemo()` where
      `config.hudOff` is handled today, through `q2l_console` and
      `q2l_set_cvar('crosshair', value)`), `scripts/engine/test-engine.mjs`,
      `scripts/engine/golden.test.mjs` (only if it tests the `--only` parsing),
      `docs/systems/replays-module.md`. Mirror `runExportOptionsCase` in `test-engine.mjs` (plays
      of one demo, raw frames compared by a pure helper next to `statusBarDiffers`); add a pure
      `centreBoxDiffers(a, b, width)` on a 24×24 px box at the centre of the 640×480 frame. Each
      run is capped with the page's `maxSteps` to the first ~3 s (90 steps). dm2
      (`available[0]`): **off** = `set 1`, `set 0`; **on** = `set 1`; **styled** =
      `console crosshair 2`, `set 0`, `set 1`. MVD2 (`MVD2_DEMO`, with the MVD2 case's setup
      including `disconnectBeforeReplay`): **off** and **on** as for dm2. Pass when, per demo:
      every sampled frame hash of the off run equals the demo's existing golden for that frame
      (`tests/engine/golden/<demo>.swiftshader.json`, no new golden file); the on run's centre box
      differs from the off run's in at least one sampled frame; for dm2 the styled run's centre
      box differs from the on run's in at least one sampled frame (style 2 kept, not replaced by
      1). On failure write the off/on PNGs as the export-options case does. The case runs in the
      default run and alone with `--only crosshair`; update the usage comment at the top of
      `test-engine.mjs`. If the lane's shareware data lacks `pics/ch1.pcx` or `pics/ch2.pcx`,
      stop and report — never weaken the check. Acceptance:
      `npm run test:engine -- --only crosshair` green on D1's engine; the golden vitest file
      green. Doc: in `docs/systems/replays-module.md`, beside the engine lane's other cases, the
      `crosshair` case and what it compares.

- [x] **D3 — An integrated play always applies the crosshair choice.** Files:
      `src/renderer/src/modules/replays/playback-store.ts`, `playback-store.test.ts`,
      `src/renderer/src/modules/replays/integrated/fake-engine.ts`, `fake-engine.test.ts`,
      `src/main/modules/replays/persisted.test.ts`, `scripts/flows/replays-hud-options.mjs`,
      `docs/systems/replays-module.md`, `CHANGELOG.md`. In `playback-store.ts`
      `applyRememberedHud` (≈ l.395) send the diff from the integrated defaults plus
      `crosshair: remembered.crosshair` — always one `setHud`, `crosshair` always present. Unit
      tests in `playback-store.test.ts`: replace "an integrated session with default HUD options
      sends no setHud" by **"an integrated session with default HUD options turns the crosshair
      on"** (exactly one `setHud` with `{ crosshair: true }`); adjust "remembered integrated HUD
      options are applied once the demo is loaded" and "the remembered HUD is applied when its
      load finishes after the demo is loaded" to the new payload. Fake engine: its `ccall` today
      handles only `q2l_console`; add `q2l_set_cvar`, which sets the cvar in `counters.cvars` and
      for `crosshair` mirrors D1's rule (a non-zero current value is kept, `0` remembers it, on
      restores it, else takes the value) — otherwise [[372]]'s flow, which expects a config
      `crosshair 2` to survive, breaks. Test in `fake-engine.test.ts`: **"the fake engine's
      crosshair on keeps a configured style"**. In `persisted.test.ts` add **"the HUD options
      round-trip through state.json"**, mirroring "replays state round-trips through state.json
      and touches no other key" (store `hudOptions.integrated.crosshair = false`, reload with a
      fresh `StateStore`, read it back). Flow `scripts/flows/replays-hud-options.mjs`, integrated
      part (keep whatever [[371]] left of the engine-mode steps; read cvars from
      `globalThis.__q2lFakeEngine.cvars`): step **"integrated mode: a new play turns the
      crosshair on, unchecking Crosshair turns it off"** — play, poll `crosshair` = `'1'`,
      uncheck Crosshair in the HUD menu, poll `'0'`; step **"the next integrated play keeps
      Crosshair off"** — stop, select another demo of the fixture, play, poll `'0'` and the menu
      item `aria-checked="false"`, then read the app's `state.json` off disk (as
      `scripts/flows/servers-scan-settings.mjs` does) and expect
      `replays.hudOptions.integrated.crosshair` to be `false`; re-check Crosshair at the end so
      later steps start from the default. Doc: in `docs/systems/replays-module.md`, the
      `HudMenu` / `hud-options-store.ts` sentence — integrated sessions always send the crosshair
      choice, the rest only when it differs. `CHANGELOG.md`, `## Unreleased` → `### Fixed`: "The
      integrated player shows the crosshair again when the HUD menu has it on." Acceptance: the
      three vitest files green; `npm run ui:flow -- replays-hud-options` green.

## Model Hints

- D1 → deliverable-hard: a new C path in the engine bridge, applied as a patch on a pinned
  upstream and rebuilt in Docker — a wrong format-patch base or a rule that also fires on
  console-set values silently breaks either the patch series or [[372]]'s configured style, and
  only the engine lane sees it.
- D2, D3 → default.
- Review: → default

## Acceptance Tests

- AC1 → engine `scripts/engine/test-engine.mjs` › case `crosshair`
  (`npm run test:engine -- --only crosshair`): the on run's centre box differs from the off
  run's, in dm2 and in the MVD2; unit `src/renderer/src/modules/replays/playback-store.test.ts` ›
  "an integrated session with default HUD options turns the crosshair on"; e2e
  `scripts/flows/replays-hud-options.mjs` › "integrated mode: a new play turns the crosshair on,
  unchecking Crosshair turns it off". Style kept: unit `scripts/engine/bridge-patch.test.mjs` ›
  "host crosshair on keeps a configured style and restores the last style after off", unit
  `src/renderer/src/modules/replays/integrated/fake-engine.test.ts` › "the fake engine's
  crosshair on keeps a configured style", and the case's styled dm2 run.
- AC2 → engine `scripts/engine/test-engine.mjs` › case `crosshair`: the off run matches the
  demo's golden (no crosshair), dm2 and MVD2; e2e `scripts/flows/replays-hud-options.mjs` ›
  "integrated mode: a new play turns the crosshair on, unchecking Crosshair turns it off".
- AC3 → e2e `scripts/flows/replays-hud-options.mjs` › "the next integrated play keeps Crosshair
  off" (switching demos, and `state.json` holds the choice); unit
  `src/main/modules/replays/persisted.test.ts` › "the HUD options round-trip through state.json"
  (restart = reload of `state.json`).

Coverage: AC1 → D1, D2, D3; AC2 → D2, D3; AC3 → D3. The engine lane is the only place the real
engine draws; the flow proves the user's toggle reaches the engine and is remembered.

## Done

The integrated player now always sends the HUD crosshair choice on play, and the engine bridge (patch 0018) keeps a configured style while the host toggles it. The engine lane has a `crosshair` case (dm2 and MVD2); the fake engine mirrors the rule; the flow walks on, off and next play with `state.json`.

Change type: fix
Commit message: `373: integrated player always applies the crosshair choice; bridge keeps the configured style; engine-lane crosshair case`

Decisions:

- The shipped engine already draws crosshair style 1 by default (the existing goldens contain it), so the "off equals the golden" check of the plan was false. The engine lane compares instead: on equals the golden in every sampled frame; off equals a reference run (`crosshair 0` set through the console) in the centre box and the reference differs from on (AC2); dm2 styled differs from on (style kept).
- The fake engine treats host values above 1 as a configured style (config cvars use the same `q2l_set_cvar` entry); the real bridge only ever receives 0 or 1 from the HUD.
- Finding left open: MVD2 on/off pass without patch 0018; only the dm2 styled run needs it. The step-2 flow cvar poll is true already from the previous play; `aria-checked` and `state.json` carry that proof.

Verification (narrow gate): typecheck, lint, `npx vitest run --changed HEAD` (591 tests), `npm run ui:flow -- replays-hud-options`, design scan: green. `npm run engine:build` green; full `npm run test:engine` green; `npm run test:engine -- --only crosshair` green. AC1 -> engine case `crosshair` dm2+mvd2, playback-store "turns the crosshair on", flow step 1, bridge-patch + fake-engine tests: passed. AC2 -> engine case (reference run), flow step 1: passed. AC3 -> flow "the next integrated play keeps Crosshair off", persisted.test "the HUD options round-trip through state.json": passed. No manual residue. Review: stage 1 UNCLEAR on AC2 proof, fixed in one cycle (reference run).

tiers: D 3 / hard 0 · review default · cycles 1 · agents 6 (D2, D3, verify, review, fix; D1 build run by orchestrator; D1 was hard-marked but already written in the earlier WIP commit)

- Sprint gate regression fixed in b5daf1f3 (see the S51 regression gate record).
