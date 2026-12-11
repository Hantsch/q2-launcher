---
id: 357
title: I switch the POV of an MVD2 demo with a key or a button
status: done # draft -> ready -> in-progress -> done
kind: feature
created: 2026-12-10
---

## Requirement

While an MVD2 demo plays I want to jump to the next or previous player with a keyboard shortcut
and with buttons on the timeline, without opening the player picker each time.

Context:

- User feedback, 2026-12-10.
- Integrated mode has a player picker menu (story 319, `PovMenu.tsx`, `setPov` on the player API);
  engine mode shows the visible reason `replays.player.unavailable.povEngineMode`, a dm2 demo
  `replays.player.unavailable.povNeedsMvd2`.
- Timeline keys today: `,` / `.` step a frame (`DemoTimeline.tsx`); the key hint
  `replays-timeline-keys` lists them. Engine binds for demo playback live in the Controls tab
  (story 167).
- Fixture: `tests/engine/demos/two-players.mvd2` (two players). The user's untracked
  `shad_yin_kaktus_edlcc2026.mvd2` (map `kaktus`, game dir `opentdm`) is a local repro only.

## Acceptance Criteria

- [x] **AC1** — With an MVD2 playing in integrated mode, a "Next player" and a "Previous player"
      button switch the watched player in client order and wrap around at the ends.
- [x] **AC2** — A keyboard shortcut does the same for next and previous while the Demos view or
      cinema has focus; the timeline's key hint names the keys.
- [x] **AC3** — After every switch the picker's check mark and the live player info show the new
      player.
- [x] **AC4** — For a dm2 demo the buttons and the shortcut do nothing; the buttons are disabled
      with the visible reason the picker already shows.
- [x] **AC5** — In engine mode the buttons are visible; whether they work there is settled in Open
      Questions — if not, they are disabled with the visible engine-mode reason.

## Open Questions

## Decisions (Sprint)

- POV switching is integrated mode only; engine mode keeps its visible unavailable reason. Keys `[` previous / `]` next, launcher-only (not bindable in the Controls tab). Defaults taken without a clarify round.
- **The buttons sit on the launcher strip, either side of the picker (previous, picker, next); the cinema bar gets
  none** — AC1 names the timeline, and cinema is covered by the keys (AC2).
- **Keys match `event.key` `[` / `]`, not `event.code`** — the hint names characters and the strip's
  `,` / `.` frame-step keys already match by character; a layout that needs AltGr still yields `[`.
- **One `document` keydown listener, owned by `DemoTimeline` while it is mounted** — the strip only
  exists on the Demos route, a click on the canvas leaves focus on `body` (the canvas has no
  tabindex), and integrated cinema is a layer of the same window and React tree; the separate
  engine-mode cinema window needs nothing because POV is unavailable there.
- **The listener ignores** an event already `defaultPrevented`, a target that is editable (input,
  textarea, select, contenteditable — the console field), a target inside `[role="dialog"]`, and
  Ctrl/Meta without Alt (AltGr reports Ctrl+Alt) — typing `[` must never switch the player.
- **The key hint is a new line `replays-timeline-pov-keys`, shown while switching is available and
  not in fullscreen;** `replays-timeline-keys` stays the fullscreen-only hint — its absence outside
  fullscreen is pinned by `DemoTimeline.test.tsx` and the POV controls are hidden in fullscreen.
- **Order is ascending client number of the live roster (`playerView.players`); with no watched
  player in the roster, next is the first and previous the last** — "client order" from AC1, and a
  press always does something visible.
- **The next target is computed from the engine-reported POV (`playerView.pov`), not from a
  pending request** — the check mark shows the engine's truth (AC3); a press before the engine
  confirms repeats the same target instead of racing ahead.
- **Disabled buttons reuse the picker's reason line** (`povReasonKey`, `aria-describedby` on
  `povReasonId`) — one visible reason for three controls, no second hint; while an export runs they
  are disabled like the picker.
- **A refusal from the player shows in the strip's error line (`setError`)** like every other
  timeline control; `PovMenu` stays as it is.
- **No new flow:** the switch is steps in `replays-play-mvd2-integrated` (AC1–AC3, cinema key), the
  dm2 case a step in `replays-integrated-timeline` (AC4), the engine case an extension of
  `replays-play-mvd2`'s `expectPovUnavailable` (AC5) — each already reaches that state.

## Plan

1. **D1** logic: a pure `adjacentPov` + `povKeyDirection` in `pov-cycle.ts`, and a `stepPov(direction)`
   store action that sends `setPov` only for an integrated session with the `pov` capability and a
   roster → AC1 (order, wrap), AC4/AC5 (nothing sent).
2. **D2** strip: previous/next `IconButton`s around `PovMenu`, the visible key hint, the
   `usePovKeys` document listener; unit tests in `DemoTimeline.test.tsx`; locale; the switch step
   (buttons, keys, cinema key, check mark, live info) in `replays-play-mvd2-integrated` → AC1–AC3.
3. **D3** negative flow steps (dm2 integrated, engine mode), `replays-module.md`, `CHANGELOG.md`
   → AC4, AC5.

Order D1 → D2 → D3. Stories 368/362/358/359 touch `DemoTimeline.tsx` earlier in the sprint: place
the buttons relative to `PovMenu`, not by line.

## Deliverables

- **D1 — Next and previous player are computed and sent by the store.** Files:
  `src/renderer/src/modules/replays/pov-cycle.ts` (new) + `pov-cycle.test.ts` (new),
  `src/renderer/src/modules/replays/playback-store.ts`, `playback-store.test.ts`.
  - `pov-cycle.ts` (React-free, like `stage-fit.ts`):
    `adjacentPov(players: PovInfo[], current: number | null, direction: 1 | -1): number | null` —
    sort by `clientNum` ascending; empty roster → `null`; `current` not in the roster → first
    (`1`) / last (`-1`); otherwise the neighbour, wrapping at both ends.
    `povKeyDirection(e: { key; ctrlKey; metaKey; altKey; defaultPrevented }): 1 | -1 | null` —
    `]` → 1, `[` → -1; `null` when `defaultPrevented`, when `metaKey`, or `ctrlKey && !altKey`
    (AltGr is Ctrl+Alt and must still count). `PovInfo` from `@shared/replays/player-api`.
  - `playback-store.ts`: action `stepPov: (direction: 1 | -1) => Promise<LocalizedMessage | null>`
    next to `step`. Returns `null` and sends nothing unless `session.kind === 'integrated'`,
    `session.capabilities.pov` is true and `adjacentPov(session.playerView?.players ?? [],
session.playerView?.pov?.clientNum ?? null, direction)` is a number; then
    `sendCommand({ kind: 'setPov', clientNum }, () => Promise.resolve(fail('replays.playback.error.noSession')))`
    (mirror `step`).
  - Tests — `pov-cycle.test.ts`: "next after the last player wraps to the first", "previous before
    the first player wraps to the last", "players are cycled in client-number order", "with no
    watched player next is the first and previous the last", "an empty roster has no next player",
    "AltGr brackets count, Ctrl or Meta brackets do not". `playback-store.test.ts` (inside
    `describe('playback store')`, reuse its fake player setup): "stepping the player sends setPov
    for the neighbour", "stepping the player with no roster sends nothing", "stepping the player
    in engine mode sends nothing".
- **D2 — The strip has previous/next player buttons and the `[` / `]` keys.** Files:
  `src/renderer/src/modules/replays/components/DemoTimeline.tsx`,
  `components/usePovKeys.ts` (new, next to `useExpectedTimeline.ts`),
  `components/DemoTimeline.test.tsx`, `src/renderer/src/modules/replays/locale/en.json`,
  `src/renderer/src/i18n/__snapshots__/en.bundle.json`,
  `scripts/flows/replays-play-mvd2-integrated.mjs`.
  - Design: archetype DS-A2 (browser), reference screen `replays-timeline`
    (`docs/design/README.md`). Need → component: icon-only action → `IconButton size="lg"` with
    `label` (`lucide-react` `ChevronLeft` / `ChevronRight`, `className="size-6"`); unavailable
    reason → the existing `UnavailableHint` of the picker (`povReasonKey`/`povReasonId`, no new
    hint); key hint → a `<p className="text-xs text-ink-muted">` like `replays-timeline-keys`. No
    own styling beyond the strip's existing unavailable pattern (`FOCUS_RING`,
    `cursor-not-allowed opacity-45`).
  - `DemoTimeline.tsx`: inside the `!fullscreen` block, a previous button before `<PovMenu>` and a
    next button after it, testids `replays-timeline-pov-previous` / `replays-timeline-pov-next`.
    `blocked = !povAvailable || exporting`; mirror the step buttons: `disabled={frozen}`,
    `aria-disabled={blocked || undefined}`, `aria-describedby={povReasonKey === null ? undefined :
povReasonId}`, `aria-keyshortcuts="["` / `"]"`. Click → local `stepPov(direction)`: return if
    blocked; `setError(null)`; `const refusal = await usePlaybackStore.getState().stepPov(direction)`
    (or the store selector the file already uses); `if (refusal) setError(refusal)`.
    Below the strip, while `!blocked && !fullscreen`: `<p data-testid="replays-timeline-pov-keys">`
    with `t('replays.player.pov.keys')`. `replays-timeline-keys` stays fullscreen-only.
  - `usePovKeys.ts`: `usePovKeys(onStep: (direction: 1 | -1) => void, enabled: boolean)` — while
    enabled, one `keydown` listener on `document` (removed on cleanup / disable). Ignore the event
    when the target is editable (`input`, `textarea`, `select`, `isContentEditable`) or inside
    `[role="dialog"]`; otherwise `povKeyDirection(event)` from `../pov-cycle`; on a direction,
    `preventDefault()` and `onStep(direction)`. Keep `onStep` in a ref so the listener is not
    re-registered per render. `DemoTimeline` calls it with its `stepPov` and `enabled = !blocked`.
  - Locale under `replays.player.pov`: `previous` "Previous player", `next` "Next player", `keys`
    "Switch player: [ previous · ] next". Update the bundle snapshot.
  - Tests in `DemoTimeline.test.tsx` (an integrated session with two players, pattern of the
    existing POV tests): "the next player button watches the next player in client order",
    "] and [ on the page switch the watched player", "a bracket typed into a text field switches
    no player", "the key hint names the player keys while switching is available". Flow
    `replays-play-mvd2-integrated.mjs`: after the picker step add
    `step('the next and previous buttons and the [ ] keys switch the watched player and wrap')` —
    watched is FlowRival (1): click next → FlowPlayer (wrap), previous → FlowRival (wrap),
    `page.keyboard.press(']')` → FlowPlayer, `'['` → FlowRival; after each, poll
    `replays-live-info` for the name and the last `q2l_set_pov` in `fakeEngineCounters` bridge
    calls; once, open `replays-timeline-pov` and check `replays-timeline-pov-<n>` has
    `aria-checked="true"` for the watched one, close with Escape; assert
    `replays-timeline-pov-keys` text contains `[` and `]`. Then
    `step('a ] in cinema switches the watched player')`: click `replays-timeline-cinema`, wait for
    `cinema-root[data-mode="cinema"]`, press `]`, poll the bridge for the new `q2l_set_pov`, press
    Escape to leave. Update the header comment's selectors.
- **D3 — The negative cases are walked, and docs and changelog say it.** Files:
  `scripts/flows/replays-integrated-timeline.mjs`, `scripts/flows/replays-play-mvd2.mjs`,
  `docs/systems/replays-module.md`, `CHANGELOG.md`.
  - `replays-integrated-timeline.mjs` (plays a `.dm2` integrated): while it plays, add
    `step('a .dm2 keeps next and previous player disabled with its reason, and ] switches nothing')`
    — `replays-timeline-pov-previous`/`-next` visible with `aria-disabled="true"`,
    `replays-timeline-pov-reason` visible with the picker's text, `page.keyboard.press(']')`, then
    no `q2l_set_pov` in `fakeEngineCounters(page).bridgeCalls` (import from
    `../lib/fake-engine.mjs`).
  - `replays-play-mvd2.mjs` `expectPovUnavailable`: also `replays-timeline-pov-previous` and
    `-next` visible with `aria-disabled="true"`; the existing reason check stays the proof of the
    text.
  - `replays-module.md`: in the `PovMenu` line and the integrated Limitations sentence, name the
    previous/next buttons and the `[` / `]` keys (integrated MVD2 only, launcher keys not bindable).
  - `CHANGELOG.md` under `## Unreleased` / `### Added`: "- Demo playback: switch the watched MVD2
    player with `[` / `]` or the arrows next to the picker."

## Model Hints

All Ds on the default tier — no D carries a cross-module or regression risk beyond the strip.

Review: → default

## Acceptance Tests

- AC1 → e2e `scripts/flows/replays-play-mvd2-integrated.mjs` › "the next and previous buttons and
  the [ ] keys switch the watched player and wrap"; unit
  `src/renderer/src/modules/replays/pov-cycle.test.ts` › "next after the last player wraps to the
  first", "previous before the first player wraps to the last", "players are cycled in
  client-number order".
- AC2 → e2e `scripts/flows/replays-play-mvd2-integrated.mjs` › "the next and previous buttons and
  the [ ] keys switch the watched player and wrap" (keys + hint) and "a ] in cinema switches the
  watched player"; component `src/renderer/src/modules/replays/components/DemoTimeline.test.tsx` ›
  "a bracket typed into a text field switches no player" (and the select, editable and dialog
  cases), "the key hint names the player keys while switching is available".
- AC3 → e2e `scripts/flows/replays-play-mvd2-integrated.mjs` › "the next and previous buttons and
  the [ ] keys switch the watched player and wrap" (check mark + `replays-live-info`).
- AC4 → e2e `scripts/flows/replays-integrated-timeline.mjs` › "a .dm2 keeps next and previous
  player disabled with its reason, and ] switches nothing"; unit
  `src/renderer/src/modules/replays/playback-store.test.ts` › "stepping the player with no roster
  sends nothing".
- AC5 → e2e `scripts/flows/replays-play-mvd2.mjs` › `expectPovUnavailable` (engine-mode MVD2: the
  previous/next buttons aria-disabled with "Choosing a player needs integrated mode."); unit
  `playback-store.test.ts` › "stepping the player in engine mode sends nothing" and "stepping the
  player without the pov capability sends nothing".

## Done

Previous/Next player buttons sit either side of the picker and `[` / `]` on the page (Demos view, integrated cinema) do the same: `adjacentPov`
walks the live roster in client order and wraps; `stepPov` sends `setPov` for an integrated session with the `pov` capability only. A dm2 and
engine mode keep the buttons visible and disabled with the picker's reason; the `[ ]` hint shows while switching is available.

Change type: feat

Commit message: `357: previous/next player buttons and [ ] keys switch the POV of an MVD2 demo`

Decisions (build): the POV derivations and `usePovKeys` sit above `DemoTimeline`'s early `session === null` return (`povAvailable` became `povBlocked`);
the key listener is `enabled = !blocked` as planned, so it also works in fullscreen where buttons and hint are hidden, and held keys are not throttled;
button labels are a literal ternary of the two i18n keys (`keys.test.ts`). Left as low review findings: a third text-target helper in the module,
a `]` refusal in cinema lands in the strip's hidden error line, a one-player roster enables the controls, open menus do not block the keys.

Verification, narrow gate (`node_modules` is the Windows install, run through `cmd.exe`): build, typecheck, lint, design scan (0 hits) green;
`npx vitest run --changed HEAD` 180 files / 1812 tests green; e2e-story `npm run ui:flows -- --affected <the 3 named flows> --parallel=4 --shard=k/8`,
k = 1..8 (before the review fixes): 93/93 flows OK, no flaky confirmations. After the review fixes (tests, a flow header comment, the changelog line) unit, lint,
typecheck, prettier and the 3 named flows alone were green; the 8 slices were not repeated.
AC to test (all ran and passed): AC1 `pov-cycle.test.ts` + `replays-play-mvd2-integrated` next/previous/keys step; AC2 that step, the cinema step,
`DemoTimeline.test.tsx` (text field, select, editable, dialog, hint); AC3 the same step (check mark, live info); AC4 `replays-integrated-timeline` dm2 step +
`playback-store.test.ts` "no roster"; AC5 `replays-play-mvd2` `expectPovUnavailable` + store tests "in engine mode", "without the pov capability". Manual residue: none.
Review stage 1: PASS; the medium (engine-mode store test could not fail) and the lows on missing guard/repeat tests, the pinned hint string and the changelog length are fixed.

tiers: D 3 / hard 0 · review default · cycles 1 · agents 7
