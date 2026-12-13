---
id: 378
title: I switch the MVD2 player in cinema and fullscreen
status: done # draft -> ready -> in-progress -> done
kind: feature
prototypes: none
created: 2026-12-12
---

## Requirement

In cinema mode and in fullscreen I can switch the watched player of an MVD2 demo with the same
picker and previous/next buttons as on the normal timeline. For a demo without player views these
controls are not shown.

Context:

- User feedback, 2026-12-12. Story 357 added the picker and `[`/`]` keys on the normal strip and
  decided "the cinema bar gets none"; this reverses that decision.
- Depends on [[379]] and [[380]] for the picker's content and the cycle order.

## Acceptance Criteria

- [x] **AC1** — With an MVD2 demo in cinema mode, the bar shows the previous button, the picker and
      the next button; each switches the watched player.
- [x] **AC2** — The same in fullscreen.
- [x] **AC3** — For a dm2 demo, cinema and fullscreen show none of these controls.
- [x] **AC4** — A switch in cinema is kept when leaving cinema.

## Open Questions

## Decisions (Sprint)

- **One bar covers cinema and fullscreen:** integrated fullscreen is the cinema layer with
  `session.mode === 'fullscreen'`, so `CinemaOverlay` is the bar of both and one change serves AC1
  and AC2.
- **Shown exactly when the strip's controls are available** (one shared
  `povUnavailableReason`), otherwise not rendered at all — no disabled state, no reason line — because
  AC3 says "none of these controls", unlike the strip which keeps them disabled with the reason.
- **The strip's previous/picker/next trio becomes one `PovControls` component** used by strip and
  cinema, with a test-id prefix (`replays-timeline-pov` / `cinema-pov`) — the strip stays mounted
  behind the cinema layer, so the ids must differ, and a second hand-copied trio would drift.
- **Placement: the right-hand group of the cinema bar, directly before the speed select**, order
  previous, picker, next — the same order as the strip, among the view controls.
- **An open picker holds the idle fade, and Escape with it open closes only the picker** — the menu
  is portalled out of the bar (like the comments popup), so hover alone would let the bar fade and
  the root's Escape would leave cinema.
- **A refused switch shows in `cinema-error`** — 357 left a cinema `]` refusal in the strip's hidden
  error line; the cinema buttons use the bar's own error line.
- **Keys unchanged:** `[` / `]` already work in cinema and fullscreen through `DemoTimeline`'s
  document listener (357); the cinema bar gets no key hint line (the buttons carry
  `aria-keyshortcuts`; visible shortcuts are story 381).
- **Fullscreen is entered in the flow from the strip's fullscreen button** — the only way in after
  story 376 (user decision A005).
- **No new flow:** the cinema, fullscreen and AC4 steps extend `replays-play-mvd2-integrated`, the
  dm2 absence is a step of `replays-integrated-cinema` — both already reach those states.
- **The visibility follows the roster as 379 shapes it:** an MVD2 moment with no active player
  hides the controls like the strip disables them — one predicate, no MVD2 flag of its own.

## Plan

1. **D1** extract: `povUnavailableReason` into `pov-cycle.ts`, the previous/picker/next trio into
   `components/PovControls.tsx` (test-id prefix, open-state callback); `DemoTimeline` uses both,
   behaviour unchanged.
2. **D2** cinema bar: `CinemaOverlay` renders `PovControls` (prefix `cinema-pov`) when
   `povUnavailableReason(session) === null`; open picker holds the fade and owns Escape; refusals in
   `cinema-error`; component tests; flow steps for cinema, fullscreen and leaving cinema (AC1, AC2,
   AC4).
3. **D3** dm2 absence step in `replays-integrated-cinema`, `replays-module.md`, `CHANGELOG.md` (AC3).

Order D1 → D2 → D3. Story 376 (built earlier) changes the cinema bar's right-hand buttons and the
flows' fullscreen entry: place the trio relative to the speed select, not by line.

## Deliverables

- **D1 — The player trio and its availability are one shared piece.** Files:
  `src/renderer/src/modules/replays/pov-cycle.ts`, `pov-cycle.test.ts`,
  `src/renderer/src/modules/replays/components/PovControls.tsx` (new),
  `components/PovMenu.tsx`, `components/DemoTimeline.tsx`.
  - `pov-cycle.ts`: `povUnavailableReason(session: { capabilities; playerView } | null): string | null`
    — move `DemoTimeline`'s derivation (`unavailableReason(session.capabilities, 'pov') ??
(players.length === 0 ? POV_NEEDS_MVD2_KEY : null)`, `null` for a null session) here, imports
    from `@shared/replays/player-api`; keep the file React-free. Type the parameter structurally
    (the fields it reads) so it imports nothing from the store.
  - `PovMenu.tsx`: optional `testId` prop (default `replays-timeline-pov`; trigger gets `testId`,
    items `${testId}-${clientNum}`) and optional `onOpenChange?: (open: boolean) => void`, reported
    from the kit `Menu` render prop's `open` in an effect (no change to `Menu`).
  - `PovControls.tsx`: `PovControls({ testId, blocked, disabled, describedBy, focusRing, onStep,
onOpenChange })` renders `DemoTimeline`'s current `povStepButton('previous')`, `<PovMenu>`,
    `povStepButton('next')` exactly (IconButton `size="lg"`, `ChevronLeft`/`ChevronRight`
    `size-6`, `aria-keyshortcuts` `[` / `]`, `aria-disabled={blocked || undefined}`,
    `disabled={disabled}`, test ids `${testId}-previous` / `${testId}-next`); reads `playerView`
    and `getSessionPlayer()` from `../playback-store` itself. Design: DS-A2 strip, reference screen
    `replays-timeline` (`docs/design/README.md`); no new styling.
  - `DemoTimeline.tsx`: use `povUnavailableReason(session)` for `povReasonKey` and `<PovControls
testId="replays-timeline-pov" …>` in place of the trio; `usePovKeys`, the reason line and the
    key hint stay. Existing `DemoTimeline.test.tsx` POV tests and the 357 flow steps must stay green
    unchanged (they are the regression proof).
  - Tests — `pov-cycle.test.ts`: "a session without players has the needs-MVD2 reason", "an
    MVD2 session with players has no reason", "a session lacking the pov capability has that
    capability's reason".
- **D2 — The cinema and fullscreen bar switch the MVD2 player.** Files:
  `src/renderer/src/modules/replays/cinema/CinemaOverlay.tsx`, `cinema/CinemaOverlay.test.tsx`,
  `scripts/flows/replays-play-mvd2-integrated.mjs`.
  - Design: the cinema overlay (no archetype yet, `docs/design/README.md` finding 5); reference is
    the bar itself and the strip's trio. Need → component: previous/picker/next → `PovControls`
    from D1 (`components/PovControls.tsx`) with `testId="cinema-pov"`, `focusRing={FOCUS_RING}`,
    `disabled={false}`, `blocked={false}`; no own styling.
  - `CinemaOverlay.tsx`: `const povShown = povUnavailableReason(session) === null` (from
    `../pov-cycle`); when shown, render `PovControls` in the right-hand group directly before the
    speed `Select`. `onStep` → `setError(null)`; `const refusal = await
usePlaybackStore.getState().stepPov(direction)` (or a selector); `if (refusal) setError(refusal)`
    — the bar's `cinema-error` line. `onOpenChange` → a `povMenuOpen` state plus a ref; add
    `povMenuOpen` to `useIdleFade`'s hold condition; in `handleKeyDown`, Escape while the picker is
    open returns without leaving cinema/fullscreen (the kit `Menu` closes itself on the document's
    Escape) — mirror the `popupListRef` check. Nothing rendered for a session whose
    `povUnavailableReason` is non-null.
  - Tests in `CinemaOverlay.test.tsx` (integrated session pattern of `describe('integrated
session')`, a `playerView` with two players and `capabilities.pov`): "an MVD2 cinema bar shows
    previous, the player picker and next", "the cinema next button watches the next player",
    "the fullscreen bar shows the player controls too" (mode `fullscreen`), "a dm2 cinema bar shows
    no player controls" (empty roster, cinema and fullscreen), "Escape with the player picker open
    stays in cinema", "a refused player switch shows in the cinema error line".
  - Flow `replays-play-mvd2-integrated.mjs`: replace the end of `'a ] in cinema switches the watched
player'` with three steps (reuse its `switchesTo` helper; watched is FlowPlayer after the `]`):
    `step('the cinema bar's previous, picker and next switch the watched player')` — click
    `cinema-pov-next` → FlowRival (1), `cinema-pov-previous` → FlowPlayer (0), open `cinema-pov`,
    click `cinema-pov-1` → FlowRival, check `aria-checked="true"` on reopening, close with Escape and
    assert `cinema-root[data-mode="cinema"]` is still attached;
    `step('a player switched in cinema stays watched after leaving cinema')` — Escape, wait for
    `cinema-root` detached, `replays-live-info` still names FlowRival, the last `q2l_set_pov` in
    `fakeEngineCounters(page).bridgeCalls` is still 1 and none was added, the strip picker
    `replays-timeline-pov-1` is `aria-checked="true"`;
    `step('the fullscreen bar's next switches the watched player')` — click
    `replays-timeline-fullscreen`, wait for `cinema-root[data-mode="fullscreen"]`, click
    `cinema-pov-next` → FlowPlayer (0), leave with the bar's exit-fullscreen control or Escape (as
    376 leaves it) until `cinema-root` is detached. Update the header comment's selectors
    (`cinema-pov{,-previous,-next,-<clientNum>}`, `replays-timeline-fullscreen`).
- **D3 — A dm2 shows no player controls in cinema or fullscreen; docs and changelog say it.**
  Files: `scripts/flows/replays-integrated-cinema.mjs`, `docs/systems/replays-module.md`,
  `CHANGELOG.md`.
  - `replays-integrated-cinema.mjs` (plays `REPLAYS_PLAY_CTF_DEMO`, a `.dm2`): add
    `step('a .dm2 cinema and fullscreen bar shows no player controls')` at a point where the flow is
    in cinema (`data-mode="cinema"`) and again where it is in fullscreen (`data-mode="fullscreen"`):
    `page.getByTestId('cinema-pov')`, `cinema-pov-previous`, `cinema-pov-next` each have count 0 while
    `cinema-controls` is attached. Add the ids to the header's selector list.
  - `replays-module.md`: in the `CinemaOverlay` line (the comments-in-cinema bullet) and the
    integrated Limitations sentence on `.mvd2`, say the cinema/fullscreen bar carries the same
    previous/picker/next (`PovControls`), shown only for an MVD2 with players, absent for a dm2; in
    the `PovMenu` mention name `PovControls` and `povUnavailableReason`.
  - `CHANGELOG.md` under `## Unreleased` / `### Added`: "- Cinema and fullscreen: switch the
    watched MVD2 player with the picker and arrows." (fold into a 379/380 line only if one already
    names this.)

## Model Hints

All Ds on the default tier — D1 is a behaviour-preserving extraction guarded by the existing strip
tests and 357 flow steps; D2's subtleties (portalled menu vs. Escape and fade) are pinned by named
tests.

Review: → default

## Acceptance Tests

- AC1 → e2e `scripts/flows/replays-play-mvd2-integrated.mjs` › "the cinema bar's previous, picker
  and next switch the watched player"; component
  `src/renderer/src/modules/replays/cinema/CinemaOverlay.test.tsx` › "an MVD2 cinema bar shows
  previous, the player picker and next", "the cinema next button watches the next player".
- AC2 → e2e `scripts/flows/replays-play-mvd2-integrated.mjs` › "the fullscreen bar's next switches
  the watched player"; component `CinemaOverlay.test.tsx` › "the fullscreen bar shows the player
  controls too".
- AC3 → e2e `scripts/flows/replays-integrated-cinema.mjs` › "a .dm2 cinema and fullscreen bar shows
  no player controls"; component `CinemaOverlay.test.tsx` › "a dm2 cinema bar shows no player
  controls"; unit `src/renderer/src/modules/replays/pov-cycle.test.ts` › "a session without players
  has the needs-MVD2 reason".
- AC4 → e2e `scripts/flows/replays-play-mvd2-integrated.mjs` › "a player switched in cinema stays
  watched after leaving cinema".

## Done

Cinema and fullscreen bar now carry the strip's previous/picker/next as one shared `PovControls`, shown only
when `povUnavailableReason(session)` is null (MVD2 with players); a dm2 shows nothing. A switch in cinema is
the shared store's, so it survives leaving cinema.

Change type: feat
Commit message: `378: cinema and fullscreen bar switch the MVD2 player (PovControls, povUnavailableReason)`

Verification (narrow gate): typecheck, lint green; `npx vitest run --changed HEAD` green (26 files, 441 tests);
`npm run ui:flows -- scripts/flows/replays-play-mvd2-integrated.mjs scripts/flows/replays-integrated-cinema.mjs
--parallel=4` green. Review stage 1: PASS, nits only. AC to test: all named component, unit and flow steps ran
and passed (AC1-AC4 as in `## Acceptance Tests`). No manual residue. Engine lane: the MVD2 flow ran on the fake
engine bridge as the criteria name.

Decisions:

- A checkable kit `Menu` item leaves the menu open, so the flow reads `aria-checked` right after the pick instead of
  reopening (the plan's "on reopening" would close it), then Escape closes only the picker.
- Closing the picker refocuses the cinema root, otherwise the next Escape no longer leaves cinema.
- `e2e-story`'s `--affected` takes a git ref, so the two flows were run by name.
- Unfixed nits: inline `onOpenChange` re-reports idempotently; weak refusal-text assertion; presence-only fullscreen
  test duplicates the cinema one (the flow proves the fullscreen switch). `design-scan` DS-T8 at CinemaOverlay
  `transition-opacity` is an untouched pre-existing line.

tiers: D 3 / hard 0 · review default · cycles 1 · agents 8

- Sprint gate regression fixed in c2da3f6c (see the S51 regression gate record).
