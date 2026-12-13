---
id: 376
title: Cinema and fullscreen show only the buttons that apply
status: done # draft -> ready -> in-progress -> done
kind: feature
prototypes: none
created: 2026-12-12
---

## Requirement

In cinema mode I see no fullscreen button. In fullscreen I see no "Exit cinema mode" button; the
fullscreen button reads "Exit fullscreen" and takes me back to the normal Demos view, the same as
leaving cinema.

Context:

- User feedback, 2026-12-12.
- Cinema lives in `src/renderer/src/modules/replays/cinema/`.

## Acceptance Criteria

- [x] **AC1** — In cinema mode (not fullscreen) no fullscreen button is shown.
- [x] **AC2** — In fullscreen no "Exit cinema mode" button is shown.
- [x] **AC3** — In fullscreen the fullscreen button's tooltip and accessible name are "Exit
      fullscreen".
- [x] **AC4** — Activating it leaves fullscreen and cinema and shows the normal Demos view, with the
      demo still at its position.
- [x] **AC5** — Esc in fullscreen does the same as AC4.

## Open Questions

- ~~How does one reach fullscreen once cinema has no fullscreen button: a key (F11 / `f`), a button on
  the normal view, or both? (Default: a button on the normal timeline plus [[381]]'s shortcut.)~~ answered → Decisions (Sprint) → A005

## Decisions (Sprint)

- **(User)** How to reach fullscreen: only from the main Demos view, by its fullscreen button; cinema has no way into fullscreen.
- In cinema, F11, `f` and a double-click on the picture no longer enter fullscreen (F11 is still prevented so the hidden menu accelerator cannot fullscreen the window behind the store's back): the binding decision above leaves cinema no way into fullscreen, and these are ways.
- In fullscreen, the "Exit fullscreen" button, Esc, F11, `f` and a double-click on the picture all do the same thing: leave fullscreen and cinema to the normal Demos view, through `setCinema(false)` (which already exits the window fullscreen first): one exit, the one AC4 describes, instead of a fullscreen-to-cinema step the cinema no longer offers a way back from.
- The rules apply to the integrated session only; an engine-mode overlay path that story 371 (built first) leaves in code is unreachable and stays untouched, except that its fullscreen button disappears with the shared render: 371 owns removing engine mode.
- Story 381 (built later) maps its "fullscreen on/off" key onto these rules: in cinema it does nothing, in fullscreen it exits like the button; recorded here so 381 does not reintroduce a way in from cinema.
- The fullscreen button in fullscreen shows the `Minimize2` icon with the new key `replays.timeline.cinema.exitFullscreen` ("Exit fullscreen"): the label alone would contradict a "maximize" glyph.

## Plan

One renderer change in `CinemaOverlay.tsx`, driven by `windowFullscreen` (`session.mode === 'fullscreen'`):

1. Cinema (not fullscreen): render no `cinema-fullscreen` button; F11 (prevented), `f`, double-click do not enter fullscreen.
2. Fullscreen: render no `cinema-leave` button; the `cinema-fullscreen` button gets label "Exit fullscreen" + `Minimize2`; it, Esc, F11, `f` and the double-click call `leave()` (`setCinema(false)`, which exits the window fullscreen and returns to `preview`; the canvas is never remounted, so the demo keeps its position).
3. Rewrite the overlay unit tests that pinned the old toggle; rewrite the fullscreen step of flow `replays-integrated-cinema` to enter fullscreen from the Demos view's `replays-timeline-fullscreen`.
4. i18n key, systems doc line ("Escape steps fullscreen, cinema, stage"), one CHANGELOG line.

## Deliverables

- **D1 — Cinema and fullscreen show only the buttons that apply.** Files:
  `src/renderer/src/modules/replays/cinema/CinemaOverlay.tsx`,
  `src/renderer/src/modules/replays/cinema/CinemaOverlay.test.tsx`,
  `src/renderer/src/modules/replays/locale/en.json` (new `replays.timeline.cinema.exitFullscreen`: "Exit fullscreen", beside `leave`),
  `scripts/flows/replays-integrated-cinema.mjs`, `docs/systems/replays-module.md`, `CHANGELOG.md`.
  - UI: archetype is the existing cinema control bar (reference: `CinemaOverlay.tsx` itself); every control stays an `IconButton size="lg"` from `components/ui/Button` with `FOCUS_RING`; no new component or token.
  - `windowFullscreen` false (cinema): the `cinema-fullscreen` button is not rendered. For an integrated session, F11 still calls `preventDefault()` (the hidden default menu's accelerator must never fullscreen the window) but changes nothing; `cinemaKeyAction`'s `fullscreen` result (`f`) does nothing; `handleDoubleClick` does nothing. Esc keeps leaving cinema.
  - `windowFullscreen` true: the `cinema-leave` button is not rendered. `cinema-fullscreen` stays, with `label={t('replays.timeline.cinema.exitFullscreen')}` (IconButton gives tooltip and accessible name) and the `Minimize2` icon; its click, Esc, F11, `f` and a double-click on the picture (not on the controls) call `leave()`. The existing Esc guards (open comments popup, open comment field) stay first.
  - Non-integrated sessions: key and double-click handling unchanged (unreachable after story 371).
  - `toggleWindowFullscreen` / `fullscreen()` lose their now-unused paths; remove what is dead, nothing else.
  - Unit tests (replace the two that pinned the toggle, "F11 and a double-click on the picture toggle fullscreen…" and "Escape leaves fullscreen first, then cinema"): see Acceptance Tests.
  - Flow `replays-integrated-cinema.mjs`: replace the step "Fullscreen, F11 and a double-click on the picture enter fullscreen; Escape and a second double-click leave it" with the steps in Acceptance Tests; enter fullscreen by leaving cinema (Esc) and clicking `replays-timeline-fullscreen` on the Demos view; "normal Demos view" is asserted as `cinema-root` detached and `replays-timeline-cinema[data-mode="preview"]`; the position as `cinema-seek[data-position-ms]` read before exit vs `replays-timeline`'s position after, not lower (allow for playback moving on). Update the header comment and the selector list. If story 371 already changed the flow's start (no `replays-playback-mode-integrated` click), keep its version.
  - `docs/systems/replays-module.md`: replace "Escape steps fullscreen, cinema, stage" with: fullscreen is entered only from the strip's button; cinema shows no fullscreen button, fullscreen no Exit-cinema button; its Exit fullscreen button and Esc return straight to the stage.
  - `CHANGELOG.md` under `## Unreleased` / `### Changed`: one line, e.g. "Cinema shows no fullscreen button; Exit fullscreen returns straight to the Demos view."

## Model Hints

- D1 → default.
- Review: → default

## Acceptance Tests

- AC1 → e2e `scripts/flows/replays-integrated-cinema.mjs` › "In cinema there is no fullscreen button, and F11, F and a double-click stay in cinema"; unit `src/renderer/src/modules/replays/cinema/CinemaOverlay.test.tsx` › "cinema offers no way into fullscreen: no button, F11 prevented, F and a double-click change nothing"
- AC2 → e2e `scripts/flows/replays-integrated-cinema.mjs` › "Fullscreen from the Demos view shows Exit fullscreen and no Exit cinema mode button; it returns to the Demos view at the demo's position"; unit `CinemaOverlay.test.tsx` › "fullscreen shows Exit fullscreen and no Exit cinema mode button"
- AC3 → same e2e step as AC2 (asserts `aria-label` "Exit fullscreen" on `cinema-fullscreen`); same unit test as AC2 (accessible name via `getByRole('button', { name: 'Exit fullscreen' })`)
- AC4 → same e2e step as AC2; unit `CinemaOverlay.test.tsx` › "in fullscreen, Exit fullscreen, F11, F and a double-click on the picture leave to the Demos view"
- AC5 → e2e `scripts/flows/replays-integrated-cinema.mjs` › "Escape in fullscreen returns to the Demos view"; unit `CinemaOverlay.test.tsx` › "Escape in fullscreen leaves fullscreen and cinema at once"

## Done

Cinema now shows no fullscreen button and fullscreen no Exit-cinema button. In fullscreen the button reads
"Exit fullscreen" (`Minimize2`); it, Esc, F11, `f` and a double-click on the picture leave to the Demos view
through `setCinema(false)`. In cinema F11 is prevented but inert, and `f` and a double-click do nothing.

Change type: feat

Commit message: `376: cinema has no fullscreen button, fullscreen exits straight to the Demos view`

Decisions:

- `en.bundle.json` snapshot updated for the new `exitFullscreen` key (file snapshot, `-u` on that one test).
- Review fix: double-click-on-controls test moved to fullscreen (it passed vacuously in cinema); added a fullscreen Esc-guard test (comment field). The two F11 comment tests were re-asserted to "prevented, no fullscreen".
- Flow: the stale no-op Escape before "stage, cinema, stage" removed; Demos-view position read from `replays-timeline-seek[data-position-ms]`.
- design-scan hit DS-T8 at `CinemaOverlay.tsx:251` is on an untouched line, not blocking. `docs/showcase/tools/capture.mjs` uses `cinema-leave` in cinema only, unaffected.
- Not covered: comments-popup variant of the fullscreen Esc guard (same guard code path as the comment field).

Verification (narrow gate): build, typecheck, lint green; `vitest run --changed HEAD` 1869 tests green after the snapshot update, `architecture.test.ts` 46/46; flows `replays-integrated-cinema`, `replays-demo-comments-archive`, `replays-integrated-only`, `replays-play-mvd2-integrated` green (cinema flow re-run green after the review fix). Full gate pending (sprint's). AC1 to AC5 each mapped to the named unit test and flow step; all ran and passed. No manual residue. Review: default stage, PASS, 1 cycle.

tiers: D 1 / hard 0 · review default · cycles 1 · agents 4
