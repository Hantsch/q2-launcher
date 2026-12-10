---
id: 315
title: I see the map, the POV player and HUD values while a demo plays
status: done # draft -> ready -> in-progress -> done
created: 2026-10-30
---

## Requirement

As a viewer I want to see during playback which map I am on and whose view I am watching, with
health, armor, ammo and frags, so that I can follow a demo even with the engine's HUD off.

Context:

- The events `map`, `pov`, `hud` in [concept §9.1](../../concepts/integrated-demo-player.md); the
  `q2l_state_t` fields `map`, `pov_client`, `pov_name`, `stats[4]` in
  [concept §9.3](../../concepts/integrated-demo-player.md).
- `IntegratedPlayer` ([[296]]) emits these events. Engine mode does not have them: the
  `$cl_demopos` poll only gives the position (`POLL_LINE` in
  `src/main/modules/replays/playback-channel/protocol.ts`).
- Detail area: `src/renderer/src/modules/replays/components/DemoDetailPanel.tsx`,
  `DemoPlayersPanel.tsx`.
- Constraints: its own small component `components/LivePlayerInfo.tsx` in the replays module;
  throttling through an injectable clock (`/test-gates`: no real timers in unit tests); colours
  and contrast through the existing design tokens (`/design-tokens`), no hex values.
- Not in scope: switching the POV (MVD2, [[319]]); a scoreboard or layout parsing.
- Depends on: [[296]].

## Acceptance Criteria

- [x] **AC1** — In integrated mode, when the adapter reports `map` and `pov`, the timeline bar
      shows "Map: <map> · POV: <name>".
- [x] **AC2** — On `hud` events a compact line shows health, armor, ammo and frags.
- [x] **AC3** — That line updates at most 4 times per second (unit test with an injected clock).
- [x] **AC4** — In engine mode, the same place shows the visible text "Live player info is only
      available in integrated mode." (an i18n key) instead of being silently empty.
- [x] **AC5** — When the POV changes (chase demo), the player panel highlights the matching
      entry if the name is listed there.
- [x] **AC6** — `npx vitest run src/renderer/src/modules/replays/components/LivePlayerInfo.test.tsx`
      covers AC1, AC2 and AC5; `npm run ui:flow -- replays-integrated-timeline`, extended, covers
      AC1 and AC4.
- [x] **AC7** — `npm run ui:verify` reports no new axe violations.

## Open Questions

None open. Every question below was decided in sprint S43 without the user (they were away).

- ~~Where does the 4/s throttle live?~~ Answered: see Decisions.
- ~~Which test proves AC5, given AC6 names `LivePlayerInfo.test.tsx`?~~ Answered: see Decisions.
- ~~How is the POV entry matched and highlighted?~~ Answered: see Decisions.

## Decisions (Sprint)

- **Reuse what exists; the adapter is done.** `IntegratedPlayer` already emits `map`, `pov` and
  `hud` (`integrated-player.ts` l.128–136), the engine patch 0011 writes `pov_name`/`stats`, and
  `reducePlayerView` already folds `map`/`pov` into `session.playerView`. Only `hud` is dropped
  (`playback-store.ts` `case 'hud': return`), so this story is renderer-only, with no IPC and no engine change.
- **The throttle is a pure helper with an injected clock, and the store owns it.**
  `live-hud-throttle.ts` takes `{ now, setTimer, clearTimer }`. The store feeds it every `hud` event
  and writes `session.liveHud` at most every 250 ms. A per-frame `set` would re-render the
  timeline at 60 Hz, and a pure helper is unit-testable without real timers (`/test-gates`).
- **The throttle is leading + trailing.** The first value shows at once, and the last value of a
  burst shows when the window closes. Without the trailing edge, a value that stops changing
  inside the window would never be shown.
- **AC5 is proven in `DemoPlayersPanel.test.tsx`, not `LivePlayerInfo.test.tsx`.** The highlight is
  a behaviour of the players panel, and the test belongs next to the component that has it (refine
  rule: the test belongs to the D that implements it). AC6's file list is read with that one substitution.
- **The POV entry matches by exact name, and only for the demo that is playing.** The highlight shows only
  when `session.demoId === detail.id` and the session is integrated. Every row whose `name` equals
  `pov.name` is marked. No match means no highlight. Name normalisation (colour codes, case) is
  out of scope, because the detail's names and the engine's `pov_name` come from the same
  configstrings.
- **The highlight is not colour alone.** The matching row gets `aria-current="true"`, the token
  background `bg-hover` and a visible "Watching" label with the `Eye` icon, in the style of the
  existing static POV badge. This follows `/design-tokens` (no colour-only status).
- **Format.** AC1's line is `Map: <map> · POV: <name>`. A segment that is not reported yet is
  left out, and nothing renders until `map` is known. The HUD line reads
  `Health <n> · Armor <n> · Ammo <n> · Frags <n>` and uses `tabular-nums`. Both are i18n keys with
  params. Neither line is an `aria-live` region, because four updates per second would flood a
  screen reader.
- **Engine mode (Q2PRO and R1Q2 alike)** renders `UnavailableHint` with
  `replays.player.unavailable.liveInfoEngineMode` = "Live player info is only available in
  integrated mode." at the same place in `DemoTimeline`, next to the existing
  `stepEngineMode`/`exportEngineMode` hints.
- **The flow's fake engine reports a map, a POV and stats** (`fake-engine.ts`). This lets
  `replays-integrated-timeline` assert AC1 and AC2 through the real surface. No new flow is
  added; the existing engine-mode step of that flow asserts AC4.
- **CHANGELOG gets one line under `### Added`.** `docs/systems/replays-module.md` records
  `liveHud` and the throttle.

## Plan

Four Ds, all in the renderer's replays module (R = `src/renderer/src/modules/replays`):

1. **D1** Pure `R/live-hud-throttle.ts` (leading + trailing, 250 ms, injected clock). The store
   writes `session.liveHud` from `hud` events through it, and clears it and the timer on session end (AC3).
2. **D2** `R/components/LivePlayerInfo.tsx`, mounted in `DemoTimeline`: the map/POV line, the HUD
   line, and the engine-mode hint. Also the locale keys, the bundle snapshot and CHANGELOG (AC1, AC2, AC4).
3. **D3** `DemoPlayersPanel` highlights the live POV row. The live name is threaded through
   `SidesField` from `DemoDetailPanel` (AC5).
4. **D4** The fake engine reports map, POV and stats. The flow `replays-integrated-timeline` is
   extended, and the systems doc is updated (AC1, AC4 e2e; AC7 via `ui:verify`).

## Deliverables

- [x] **D1 — HUD values reach the session at most 4 times a second.** Files:
      `src/renderer/src/modules/replays/live-hud-throttle.ts` (new), `live-hud-throttle.test.ts`
      (new), `src/renderer/src/modules/replays/playback-store.ts`, `playback-store.test.ts`.
  - `createHudThrottle({ intervalMs = 250, now, setTimer, clearTimer, onEmit })` returns
    `{ push(stats: HudStats): void; dispose(): void }`. `HudStats` comes from
    `@shared/replays/player-api`. Leading edge: the first push emits at once. Pushes inside the
    window keep only the latest value. One trailing timer emits that value when the window ends.
    An equal value is not emitted twice. `dispose()` clears the timer.
  - Store: `PlaybackSession.liveHud: HudStats | null` (initially `null`). In `onIntegratedEvent`,
    `case 'hud'` calls `throttle.push(event.stats)`, and `onEmit` sets `session.liveHud` (no-op
    when the session is null). Create the throttle per session with real
    `performance.now`/`setTimeout`/`clearTimeout`. `dispose()` it in `endSession` and whenever the
    player is replaced.
  - Tests:
    - throttle: "ten HUD updates within one second reach the screen at most four times" uses a
      fake clock and timers and asserts the emit count ≤ 4 with the last value emitted.
    - throttle: "the last value of a burst is shown when the window closes".
    - store: "a HUD event from the integrated player lands in the session" uses the existing
      fake player's `emit` in `playback-store.test.ts`.
  - Acceptance: both test files are green.

- [x] **D2 — The timeline bar shows map, POV and HUD values, or says why not.** Files:
      `src/renderer/src/modules/replays/components/LivePlayerInfo.tsx` (new),
      `LivePlayerInfo.test.tsx` (new), `components/DemoTimeline.tsx`,
      `src/renderer/src/modules/replays/locale/en.json`,
      `src/renderer/src/i18n/__snapshots__/en.bundle.json` (regenerate as the i18n bundle test says),
      `CHANGELOG.md`.
  - Props: `{ integrated: boolean; map: string | null; pov: PovInfo | null; hud: HudStats | null }`.
    `DemoTimeline` passes `session.kind === 'integrated'`, `pv?.map`, `pv?.pov` and
    `session.liveHud`, and mounts it in the info row next to the `stepEngineMode` hint
    (around l.560–620).
  - Integrated: when `map` is set, render `<p data-testid="replays-live-info">` with
    `replays.player.live.mapPov` ("Map: {{map}} · POV: {{name}}"), or `replays.player.live.map`
    ("Map: {{map}}") while `pov` is null. When `hud` is set, render
    `<p data-testid="replays-live-hud" className="tabular-nums">` with `replays.player.live.hud`
    ("Health {{health}} · Armor {{armor}} · Ammo {{ammo}} · Frags {{frags}}").
    Both use `text-xs text-ink-muted`. Use no `aria-live` and no hex values or raw palette classes.
  - Engine mode: render `<UnavailableHint id="replays-live-info-reason"
reasonKey="replays.player.unavailable.liveInfoEngineMode" testId="replays-live-info-reason">`.
    Add that key under `replays.player.unavailable` in `en.json`: "Live player info is only
    available in integrated mode."
  - CHANGELOG `## Unreleased` → `### Added`: "Integrated playback shows the map, the watched
    player and their health, armor, ammo and frags."
  - Tests in `LivePlayerInfo.test.tsx`:
    - "the timeline names the map and the watched player"
    - "the HUD line shows health, armor, ammo and frags"
    - "engine mode says live player info needs integrated mode"
  - Acceptance: `npx vitest run src/renderer/src/modules/replays/components/LivePlayerInfo.test.tsx`
    is green, and the i18n bundle/keys tests are green.

- [x] **D3 — The players panel marks whom the playing demo is watching.** Files:
      `src/renderer/src/modules/replays/components/DemoPlayersPanel.tsx`,
      `DemoPlayersPanel.test.tsx`, `components/SidesField.tsx`, `components/DemoDetailPanel.tsx`,
      `locale/en.json`, and the bundle snapshot.
  - `DemoPlayersPanel` gets an optional `livePovName?: string | null`. A row (team, single or
    spectator) whose `player.name === livePovName` gets `aria-current="true"`,
    `data-live-pov="true"`, the class `bg-hover` (the existing row-highlight token) and, after the
    name, a visible label with the `Eye` icon, `replays.detail.players.watching` ("Watching"),
    `data-testid="replays-detail-player-watching"`. Mirror the existing POV badge in
    `PlayerName`.
  - `DemoDetailPanel` reads `usePlaybackStore`. It passes `session.playerView?.pov?.name` through
    `SidesField` (new optional prop, passed straight on) only when `session?.kind === 'integrated'`
    and `session.demoId === detail.id`, and passes `null` otherwise.
  - Tests in `DemoPlayersPanel.test.tsx`:
    - "the player the demo is watching is marked as watched"
    - "a POV name that is not listed marks no one"
  - Acceptance: `DemoPlayersPanel.test.tsx` and `DemoDetailPanel.test.tsx` are green.

- [x] **D4 — The flow sees the live info in both modes.** Files:
      `src/renderer/src/modules/replays/integrated/fake-engine.ts`, `fake-engine.test.ts`,
      `scripts/flows/replays-integrated-timeline.mjs`, `docs/systems/replays-module.md`.
  - Fake engine: once a demo is loaded, the state carries `map = 'q2ctf1'`,
    `povClient = 0`, `povName = 'FlowPlayer'` and `stats = [100, 50, 25, 3]`. These are written
    through the existing `writeCString`/`setInt16` offsets (l.274–278). Extend the existing state
    test.
  - Flow: add a step "the timeline names the map, the watched player and the HUD values" after
    the integrated play starts. Poll `replays-live-info` for `Map: q2ctf1 · POV: FlowPlayer` and
    `replays-live-hud` for `Health 100 · Armor 50 · Ammo 25 · Frags 3`. In the existing
    engine-mode step, assert that `replays-live-info-reason` is visible with the AC4 text. Update
    the header comment's selector list.
  - Systems doc: the `liveHud` session field, the 250 ms throttle, `LivePlayerInfo` and the
    players-panel highlight.
  - Acceptance: `npm run ui:flow -- replays-integrated-timeline` is green and `npm run ui:verify`
    reports no new axe violations.

## Model Hints

All Ds run on the default tier. The throttle is small and pure, and the rest is presentational
wiring with tests.

Review: → default. No plausible wrong implementation would pass both the tests and a default review.

## Acceptance Tests

- AC1 → unit `src/renderer/src/modules/replays/components/LivePlayerInfo.test.tsx` › "the timeline
  names the map and the watched player"; e2e `scripts/flows/replays-integrated-timeline.mjs` ›
  `replays-integrated-timeline`
- AC2 → unit `src/renderer/src/modules/replays/components/LivePlayerInfo.test.tsx` › "the HUD line
  shows health, armor, ammo and frags"; e2e `scripts/flows/replays-integrated-timeline.mjs` ›
  `replays-integrated-timeline`
- AC3 → unit `src/renderer/src/modules/replays/live-hud-throttle.test.ts` › "ten HUD updates within
  one second reach the screen at most four times"
- AC4 → unit `src/renderer/src/modules/replays/components/LivePlayerInfo.test.tsx` › "engine mode
  says live player info needs integrated mode"; e2e `scripts/flows/replays-integrated-timeline.mjs`
  › `replays-integrated-timeline`
- AC5 → unit `src/renderer/src/modules/replays/components/DemoPlayersPanel.test.tsx` › "the player
  the demo is watching is marked as watched" (moved from `LivePlayerInfo.test.tsx`, see Decisions)
- AC6 → the lines above (the vitest file plus `npm run ui:flow -- replays-integrated-timeline`)
- AC7 → e2e `npm run ui:verify` (axe report, no new violations)

## Done

Integrated playback now shows `Map: <map> · POV: <name>` and a throttled (250 ms, leading + trailing) HUD line in the timeline bar. Engine mode shows the visible "only available in integrated mode" hint. The players panel marks the watched player ("Watching", `aria-current`, `bg-hover`). Renderer-only; the fake engine and the `replays-integrated-timeline` flow cover both modes.

Change type: feat

Commit message: `315: live map, POV and HUD line in the timeline, POV highlight in the players panel (throttled liveHud, LivePlayerInfo, fake-engine state, flow step)`

Verification (narrow gate): build, typecheck, lint green; `npx vitest run --changed HEAD` 176 files / 1726 tests green; `ui:flows -- --affected ... --shard=1/2,2/2` and `ui:flow -- replays-integrated-timeline` green; `ui:verify` green on re-run (120/120 shots, 0 critical/serious, 1 moderate in config-conflict-dialog, not replays). A first ui:verify run showed 4 unreachable mods/assets shots; at HEAD and again with the change after `build:dev` there are none, so it was a stale-build/timeout flake. Design-scan: one DS-C7 hit on an untouched line (`DemoPlayersPanel.tsx` table, exists at HEAD), not blocking. Review 1 (default): PASS; fixed the missing `DemoDetailPanel` gate tests, a store end-of-session test and `cn()` for the row class. Unfixed by choice: `liveHud` is not cleared on map change within one session (the next hud event replaces it; spec does not require it); the trailing timer after `endSession` is covered by the dispose logic and not by a fake-timer store test.
AC -> test: AC1 LivePlayerInfo.test.tsx "the timeline names the map and the watched player" + flow; AC2 "the HUD line shows health, armor, ammo and frags" + flow; AC3 live-hud-throttle.test.ts "ten HUD updates ..."; AC4 "engine mode says live player info needs integrated mode" + flow; AC5 DemoPlayersPanel.test.tsx "the player the demo is watching is marked as watched" (+ DemoDetailPanel gate tests); AC6 as listed; AC7 ui:verify. All passed. No manual residue.

Decisions: the detail has no `id`, so the highlight gate compares `session.demoId` with the row's id; the fake engine test is a separate test because an extra frame shifted the existing struct test's expectations; ui:verify flake re-run once after rebuilding.

tiers: D 4 / hard 0 · review default · cycles 1 · agents 8
Narrow gate only; the full regression gate has not run.
