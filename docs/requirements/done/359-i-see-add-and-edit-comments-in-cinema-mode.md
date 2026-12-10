---
id: 359
title: I see, add and edit comments in cinema mode
status: done # draft -> ready -> in-progress -> done
kind: feature
created: 2026-12-10
---

## Requirement

In cinema mode I see no comments today. I want the demo's comments in cinema just as outside it:
as marks on cinema's seek bar, a comment added at the current moment without leaving cinema, and
the list of comments in a popup where I can jump to, edit and delete them.

Context:

- User feedback, 2026-12-10 (two messages, one feature).
- Cinema: engine mode overlay (story 187, `cinema/CinemaOverlay.tsx`), integrated full-window layer
  (story 309). Comments: story 241 — marks and field in `TimelineComments.tsx`, the list in the
  demo detail (`DemoCommentsList.tsx`). Field and marks are hidden in fullscreen today
  (`!fullscreen` in `DemoTimeline.tsx`).
- Editing a comment's time comes from story 360; the popup offers whatever the detail list offers.

## Acceptance Criteria

- [x] **AC1** — Cinema's seek bar shows a mark for every comment of the demo; clicking a mark seeks
      there.
- [x] **AC2** — Cinema's controls offer Add comment; clicking it pauses the demo and opens a comment
      field at the current time, inside cinema.
- [x] **AC3** — Saving adds the comment to the demo exactly as outside cinema, and its mark appears
      on cinema's seek bar.
- [x] **AC4** — Cinema's controls offer Comments, which opens a popup listing the demo's comments by
      time.
- [x] **AC5** — In the popup, clicking a comment's time seeks there; a comment can be edited and
      deleted as in the demo detail list, and the marks follow at once.
- [x] **AC6** — Escape closes the open comment field or popup, not cinema.
- [x] **AC7** — While the comment field or the popup is open, the idle fade does not hide the
      controls.
- [x] **AC8** — For a demo inside a zip, Add comment and the popup's edit and delete are disabled
      with the same visible reason as outside cinema; the marks and the list still show.
- [x] **AC9** — AC1–AC8 hold in engine-mode cinema and integrated cinema.

## Open Questions

## Decisions (Sprint)

- Engine-mode cinema: the comment popup is reachable only if it takes keyboard focus reliably; if not, engine-mode cinema shows comments read-only with a visible reason (an i18n key). Default taken without a clarify round.
- **Engine-mode cinema gets the full comment controls, not the read-only fallback.** The field and the popup only ever open from a mouse click on the overlay, and a click on the focusable overlay window activates it, so the keys go to the field; the real-engine check is a manual residue (the harness overlay is non-focusable by design), and a failure there becomes a follow-up that applies the fallback.
- **Main names the playing demo in `ReplaysPlaybackDisplay` (`demo: { id, archived } | null`).** The engine-mode overlay is a second renderer that today knows no demo; main already resolves the demo at `demo.play`, and the display read/push is how the overlay gets every other session fact.
- **Main pushes `REPLAYS_EVENTS.sidecarChanged { demoId }` after every successful `sidecar.write`.** A comment saved in the engine-mode overlay must reach the launcher window's row (marks, detail list) without a rescan; a re-read on leaving cinema would miss a demo that ends while in cinema.
- **The popup is the kit `Popover` (DS-O1) whose content is the detail list's own list, extracted to `CommentsList`.** "The popup offers whatever the detail list offers" (incl. story 360's time edit) holds by construction; a second copy would drift.
- **In the popup, clicking a comment's time seeks the running session (seek only, never a new Play).** In cinema a session on that demo always runs.
- **AC8 "disabled" is read as the detail list does it: edit and delete are not offered for a zip demo, and the read-only reason `replays.comments.archiveReadOnly` stands as visible text; Add comment stays visible, `aria-disabled`, with the same reason as text.** The AC asks for "the same visible reason as outside cinema", and outside cinema the list hides those two buttons.
- **The overlay's Escape handler ignores a key the field or popup already handled.** The `Popover` is portalled, but React bubbles its keydown through the React tree to the overlay root, whose Escape leaves cinema.
- **Add comment in cinema pins the shown position and pauses only a playing demo, using the same pause truth as the strip after story 358.** One rule in two places would disagree again.

## Plan

1. **Contract + main (D1):** `ReplaysPlaybackDisplay.demo` (`{ id, archived } | null`, set from the
   demo resolved at `demo.play` for an engine session, null otherwise / after end) and the event
   `REPLAYS_EVENTS.sidecarChanged { demoId }` pushed by the `sidecar.write` handler on success.
2. **Launcher window follows writes from elsewhere (D2):** `ReplaysView` subscribes to
   `sidecarChanged`; for a row it holds it re-reads the sidecar and patches the row
   (`handleRowPatched`).
3. **One comments list (D3):** extract the body of `DemoCommentsList` into
   `components/CommentsList.tsx` (`demoId`, `comments`, `archived`, `onRowPatched`, `onPlayFrom`,
   play availability); `DemoCommentsList` keeps its play logic and wraps it.
4. **Comment source for the overlay (D4):** `cinema/useCinemaComments.ts` returns
   `{ demoId, comments, archived, onRowPatched } | null`. Integrated: from props threaded
   `ReplaysView` → `DemoStage` → `CinemaOverlay` (`sessionDemo`, `handleRowPatched`). Engine: from
   `session`'s display `demo` + `sidecarRead`, re-read on `sidecarChanged`.
5. **Overlay UI (D5):** marks on the cinema seek bar (`CommentMarks`), an Add comment button and
   `CommentField` above the button row, a Comments button opening a `Popover` with `CommentsList`
   (seek only); Escape closes field/popup first; the idle fade holds while either is open; archived →
   Add comment `aria-disabled` + reason text. New flow for engine cinema, a step in the integrated
   cinema flow and in the archive flow. Systems doc + changelog.

Order: D1 → D2, D3 (parallel-safe) → D4 → D5. Story 358 and 360 are built before this one
(sprint order) and land in `DemoTimeline`/`DemoCommentsList` first; D3 extracts the list as 360
leaves it.

## Deliverables

- **D1 — Main names the playing demo and announces sidecar writes.**
  Files: `src/shared/modules/replays.ts` (add `demo: { id: string; archived: boolean } | null` to
  `ReplaysPlaybackDisplay`; add `sidecarChanged: 'sidecar.changed'` to `REPLAYS_EVENTS` with a
  payload type `ReplaysSidecarChanged { demoId: string }`, and its event map entry wherever the other
  `REPLAYS_EVENTS` are typed), `src/main/modules/replays/playback-control.ts` (`display()` returns
  `demo` from the live engine session; null when no live session, and for r1q2 too),
  `src/main/modules/replays/demo-play.ts` (hand the resolved demo id and `archiveEntry !== null` to
  the session it starts), `src/main/modules/replays/index.ts:528` (`sidecar.write` handler emits
  `sidecarChanged` after an ok write, nothing on a refusal/failure). Also update every renderer
  default/fixture of `ReplaysPlaybackDisplay` the typecheck flags (e.g. `playback-store.ts`,
  `src/test-support/`) with `demo: null`.
  Docs: `docs/systems/replays-module.md` Events line (`playbackDisplay` carries the demo;
  `sidecarChanged`).
  Tests: `src/main/modules/replays/playback-control.test.ts` › "the display names the playing demo
  and drops it when the session ends"; `src/main/modules/replays/index.test.ts` › "a saved sidecar is
  announced to every window, a refused one is not".
  Acceptance: typecheck green; both tests green.

- **D2 — The launcher window follows a sidecar written elsewhere.**
  Files: `src/renderer/src/modules/replays/ReplaysView.tsx` (subscribe to
  `REPLAYS_EVENTS.sidecarChanged` the way it already subscribes to `scanProgress`; when `demos`
  holds that id, `sidecarRead(demoId)` from `client.ts` and pass the result to the existing
  `handleRowPatched` at ~line 338; ignore ids it does not hold and failed reads).
  Test: `src/renderer/src/modules/replays/ReplaysView.test.tsx` › "a sidecar changed in another window
  updates the row's comments".
  Acceptance: test green.

- **D3 — One comments list for the detail and the cinema popup.**
  Files: new `src/renderer/src/modules/replays/components/CommentsList.tsx`,
  `src/renderer/src/modules/replays/components/DemoCommentsList.tsx`. Move everything of
  `DemoCommentsList` except `useDemoPlay`/play-session logic into `CommentsList`, props
  `{ demoId; comments: readonly SidecarComment[]; archived: boolean; onRowPatched: RowPatcher;
onPlayFrom(comment): Promise<LocalizedMessage | null>; canPlay: boolean; playReason?: ReactNode }`
  — sorting, keys (`commentKeys` stays exported where callers import it), edit (text and, after story
  360, time), delete, the read-only note for `archived`, error line, all existing `data-testid`s
  unchanged. `DemoCommentsList` keeps heading, `useDemoPlay`, `playFrom`, play reason/error and renders
  `CommentsList`. No behaviour change.
  Test: existing `DemoCommentsList.test.tsx` stays green unchanged; add `CommentsList.test.tsx` ›
  "clicking a comment's time calls onPlayFrom with that comment".
  Acceptance: `npx vitest run src/renderer/src/modules/replays/components` green; flow
  `replays-demo-comments-detail` green.

- **D4 — The overlay knows the demo's comments in both modes.**
  Files: new `src/renderer/src/modules/replays/cinema/useCinemaComments.ts`,
  `src/renderer/src/modules/replays/components/DemoStage.tsx` (new optional props `demo: DemoRow |
null`, `onRowPatched?: RowPatcher`, passed to `<CinemaOverlay>` at ~line 85),
  `src/renderer/src/modules/replays/ReplaysView.tsx` (pass `sessionDemo` and `handleRowPatched` to
  `DemoStage` at ~line 848, as it does to `DemoTimeline` at ~977),
  `src/renderer/src/modules/replays/cinema/CinemaOverlay.tsx` (accept the two optional props and call
  the hook only — no UI yet). Hook returns `{ demoId, comments, archived, onRowPatched } | null`:
  with a `demo` prop (integrated) → its `sidecar.values.comments`, `archiveEntry !== null`, the prop
  patcher; without (engine overlay window) → `demo` from the session's display
  (`playback.display.read` / `playbackDisplay` push, D1), comments from `sidecarRead(id)` held in
  local state, a local patcher that sets them from the patched sidecar, re-read on a `sidecarChanged`
  push for that id; null while no demo is known.
  Test: `src/renderer/src/modules/replays/cinema/useCinemaComments.test.ts` › "the engine overlay reads
  the playing demo's comments and follows a sidecar change" and › "the integrated overlay uses the
  session's row".
  Acceptance: tests green, typecheck green.

- **D5 — Comments in cinema: marks, Add comment, the Comments popup.**
  Files: `src/renderer/src/modules/replays/cinema/CinemaOverlay.tsx`,
  `src/renderer/src/modules/replays/locale/en.json`, `CinemaOverlay.test.tsx`, new flow
  `scripts/flows/replays-cinema-comments.mjs`, `scripts/flows/replays-integrated-cinema.mjs`,
  `scripts/flows/replays-demo-comments-archive.mjs`, `docs/systems/replays-module.md`,
  `CHANGELOG.md`.
  Design: the overlay has no archetype (design README open question 5: judged against tokens only);
  reference is the overlay itself and the strip's comment controls in `DemoTimeline.tsx`.
  Need → component: marks → `CommentMarks` (from `TimelineComments.tsx`) as a sibling of the
  `cinema-seek` slider inside a `relative` wrapper, `onSeek` → `send({ kind: 'seekTo', seconds })`;
  new-comment field → `CommentField`, its own row between seek bar and buttons; Add comment →
  `IconButton size="lg"` (lucide `MessageSquarePlus`, label `replays.comments.add`,
  `data-testid="cinema-add-comment"`); Comments → kit `Popover` (`side="below"` is placed above
  automatically in the lower half) whose trigger is an `IconButton size="lg"` (lucide
  `MessagesSquare`, existing key `replays.comments.heading` "Comments",
  `data-testid="cinema-comments"`) and whose content is `CommentsList` (D3) with
  `onPlayFrom` = seek the session (`sendTimeline({ kind: 'seekTo', seconds: floor(atMs/1000) })`),
  `canPlay` true; disabled reason → the existing reason text pattern (`UnavailableHint`, key
  `replays.comments.archiveReadOnly` / `replays.comments.error.limit`), visible text, never only a
  tooltip. Use `FOCUS_RING` like the other overlay buttons; no own colours (tokens only).
  Behaviour: Add comment pins the shown position (clamped to the duration) at the click, pauses
  only when the overlay's `paused` is false (same rule as `startComment()` in `DemoTimeline.tsx`
  after story 358), then opens the field; save goes through `CommentField` with the hook's
  `onRowPatched`, so the mark appears at once. Escape: the root `handleKeyDown` returns early when
  `event.defaultPrevented` or the field/popup is open (CommentField already `preventDefault`s Escape;
  the portalled `Popover` keydown bubbles through React to the root); the field's Escape closes it
  and focus returns to Add comment. Idle fade: `useIdleFade(CINEMA_IDLE_MS, hovered || paused ||
composing || popupOpen)` (`Popover`'s `onOpenChange`). Comment controls render when the hook
  returns non-null and the session is not r1q2; in both modes.
  Docs: `replays-module.md` line 41 — drop "No comment controls in … cinema", describe the cinema
  marks/field/popup and `CommentsList`. CHANGELOG `## Unreleased` › Added: one line ("Comments in
  cinema mode: see the marks, add one, edit or delete them in a popup.").
  Tests: `CinemaOverlay.test.tsx` › "an open comment field or popup keeps the controls from fading"
  (fake timers past `CINEMA_IDLE_MS`) and › "Escape closes the comment popup and stays in cinema";
  the three flow steps listed under Acceptance Tests.
  Acceptance: unit tests green; `npm run ui:flows -- replays-cinema-comments replays-integrated-cinema
replays-demo-comments-archive` green; `replays-cinema` still green.

## Model Hints

- D5 → deliverable-hard — Escape and keyboard routing across a portalled `Popover`, the inline
  field and the overlay root (whose Escape leaves cinema, F11 fullscreens) is a cross-file
  subtlety that regresses story 187/309 cinema keys if guarded wrong, plus the idle-fade hold and
  two transports (engine overlay window vs. integrated layer) in one component.
- Review: → default

## Acceptance Tests

Flow `replays-cinema-comments` (new, engine-mode overlay, stub engine, `REPLAYS_TIMELINE_VARIANT`,
demo `REPLAYS_PLAY_CTF_DEMO` with one seeded comment; keys dispatched to the overlay page as in
`replays-cinema.mjs`) walks one path: mark → seek, Add comment → field, save, popup → seek, edit,
delete, Escape.

- AC1 → e2e `scripts/flows/replays-cinema-comments.mjs` › step "a comment mark on the cinema seek
  bar seeks there" (mark visible, click → `seek` in the stub's command log)
- AC2 → e2e `scripts/flows/replays-cinema-comments.mjs` › step "Add comment pauses and opens the
  field at the shown time" (`pause` in the log, field label shows the time, overlay still open)
- AC3 → e2e `scripts/flows/replays-cinema-comments.mjs` › step "a saved comment is in the sidecar
  and on the cinema seek bar" (sidecar on disk, new mark; launcher window's detail list shows it
  after leaving cinema — D2's event)
- AC4 → e2e `scripts/flows/replays-cinema-comments.mjs` › step "Comments opens the list by time"
- AC5 → e2e `scripts/flows/replays-cinema-comments.mjs` › step "the popup seeks, edits and deletes,
  and the marks follow"
- AC6 → e2e `scripts/flows/replays-cinema-comments.mjs` › step "Escape closes the field and the popup,
  not cinema"; unit `src/renderer/src/modules/replays/cinema/CinemaOverlay.test.tsx` › "Escape closes
  the comment popup and stays in cinema"
- AC7 → unit `src/renderer/src/modules/replays/cinema/CinemaOverlay.test.tsx` › "an open comment field
  or popup keeps the controls from fading" (a timer behaviour, proven with fake timers, not a clock in
  a flow)
- AC8 → e2e `scripts/flows/replays-demo-comments-archive.mjs` › step "in cinema a zip demo's Add
  comment is refused and the popup says it is read-only" (Add comment `aria-disabled` + reason text,
  popup shows `replays.comments.archiveReadOnly`); unit `CinemaOverlay.test.tsx` › "an archived demo's
  cinema lists comments read-only" (marks and list present, no edit/delete) — a zip demo cannot carry a
  comment in a flow (the sidecar store answers `none` for an archive entry), so that half is a unit
- AC9 → e2e `scripts/flows/replays-integrated-cinema.mjs` › step "integrated cinema adds a comment and
  lists it in the popup" (mark appears, popup lists it, Escape closes the popup and stays in cinema)
  plus the engine-mode flow above; supporting units `useCinemaComments.test.ts` (both sources),
  `playback-control.test.ts`, `index.sidecar-events.test.ts`, `ReplaysView.test.tsx`,
  `CommentsList.test.tsx`.
- AC2/AC6 keyboard routing (units, `CinemaOverlay.test.tsx`): "F11 with the comment field open still
  toggles fullscreen and is prevented", "Escape with focus outside the open comment field closes the
  field and stays in cinema", "Space with focus outside the open comment field still toggles pause",
  "Add comment on a paused demo opens the field without sending a pause".
- AC2/AC6 (engine mode, real game) → manual residue: typing into the cinema comment field over a
  running Q2PRO game on Windows — the harness overlay is non-focusable by design, so OS keyboard
  focus over a real game window cannot be asserted in a flow.

## Done

Cinema mode (engine overlay window and integrated layer) now shows the demo's comments: a mark per comment on the seek bar (click seeks), an Add comment button (pauses a playing demo, opens the field at the shown time, saves like outside cinema), and a Comments popup holding the detail list's own `CommentsList` (seek, edit text and time, delete). Main names the playing demo in the display and announces every `sidecar.write`, so the launcher window follows a comment saved in the overlay. Escape closes the field or popup before cinema; the idle fade holds while either is open; a zip demo shows Add comment `aria-disabled` with the visible reason.

Change type: feat

Commit message: `359: cinema mode shows comment marks, adds a comment, and lists, edits and deletes them in a popup`

Decisions made in the build:

- `sidecarChanged` fires for every ok `sidecar.write` (also `unchanged`); the bulk sidecar writers (tags) do not announce. The launcher echoes its own saves with one redundant re-read, left as is.
- The seek control in the popup is the list's per-comment "Play from m:ss" button (the time itself is text); the Comments button reuses `replays.comments.heading`, since a second "Comments" value fails the i18n duplicate-value test. `CommentsList` gained a `durationMs` prop (the time edit needs it); the re-export shim in `DemoCommentsList` was dropped so the cinema bundle does not pull the detail wrapper.
- `useCinemaComments`: `demo === undefined` is the engine overlay window (reads the display's demo and `sidecarRead`), `null` is integrated cinema without a row (no controls). Key routing (review fix): F11 is handled before any guard (a swallowed F11 let the default accelerator desync the mode); Escape with the popup open returns to the popup, with the field open closes the field wherever focus is; other keys are ignored only in text inputs or inside the portalled popup (`select` stays steering, as at HEAD). The popup guard reads a ref on the popup content, because `Popover` reports closing through an effect and the state swallowed the next key.
- A zip demo cannot carry a comment (the sidecar store answers `none` for an archive entry), so the archive flow asserts Add comment `aria-disabled` + reason + the popup's read-only note; "marks and list present, no edit/delete" is the unit "an archived demo's cinema lists comments read-only".
- `sidecar-events` test lives in `index.sidecar-events.test.ts` (`index.test.ts` hit the 1,500-line cap). Left: `commentReason`/`startComment` in the overlay mirror `DemoTimeline` (no extraction planned), its stubs overlap `index.test.ts`' (~25 lines), the overlay's `FOCUS_RING`/opacity classes on kit `IconButton` match the existing overlay buttons, integrated cinema shows no comment controls when the list no longer holds the playing row (as the strip).

Verification, narrow gate (`node_modules` is the Windows install, commands ran through `cmd.exe`): build, typecheck, lint, design scan (0 hits on changed lines; untouched `duration-300` and `w-[32rem]`): green. `npx vitest run --changed HEAD`: 81 files, 1191 tests green; `npx vitest run scripts`: 513 passed; replays/shared/i18n/main replays slice: 158 files, 1900 passed. e2e-story `npm run ui:flows -- --affected <the 3 flow files> --parallel=4 --shard=k/8`, k = 1..8 (before the review fixes): 107/107 flows OK. First verify was red on two i18n tests (new duplicate "Comments" key, stale bundle snapshot): fixed by reusing the existing key. After the review fixes (key routing, tests, shim, docs, areas.json) the 8 slices were not repeated; the 11 flows the changes can reach (`replays-cinema`, `-cinema-comments`, `-cinema-enter`, `-cinema-fullscreen`, `-cinema-unavailable`, `-integrated-cinema`, `-demo-comments`, `-demo-comments-detail`, `-demo-comments-archive`, `-stage`, `-fullscreen`) ran in 2 slices: 11/11 OK (a wider ~104-flow `--affected` attempt was cut at the call limit after ~30 passes, none failed, and stopped).
AC to test: AC1-AC5 the five `replays-cinema-comments` steps; AC6 its Escape step + `CinemaOverlay.test.tsx` "Escape closes the comment popup and stays in cinema" (+ F11/Escape/Space focus-routing units); AC7 "an open comment field or popup keeps the controls from fading"; AC8 the archive flow step + "an archived demo's cinema lists comments read-only"; AC9 the `replays-integrated-cinema` step + `useCinemaComments.test.ts`, `playback-control.test.ts`, `index.sidecar-events.test.ts`, `ReplaysView.test.tsx`, `CommentsList.test.tsx` - all ran and passed. Manual residue: typing into the comment field over a running Q2PRO game (the harness overlay is non-focusable by design).
Review stage 1 (default): PASS, five mediums fixed (F11 and focus-outside key routing, vacuous archive-flow checks, two proof gaps in unit tests) plus the lows listed above; the rest left with reasons.

tiers: D 9 / hard 1 · review default · cycles 1 · agents 12
