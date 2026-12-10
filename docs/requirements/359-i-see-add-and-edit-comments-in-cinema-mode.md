---
id: 359
title: I see, add and edit comments in cinema mode
status: draft # draft -> ready -> in-progress -> done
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

- [ ] **AC1** — Cinema's seek bar shows a mark for every comment of the demo; clicking a mark seeks
      there.
- [ ] **AC2** — Cinema's controls offer Add comment; clicking it pauses the demo and opens a comment
      field at the current time, inside cinema.
- [ ] **AC3** — Saving adds the comment to the demo exactly as outside cinema, and its mark appears
      on cinema's seek bar.
- [ ] **AC4** — Cinema's controls offer Comments, which opens a popup listing the demo's comments by
      time.
- [ ] **AC5** — In the popup, clicking a comment's time seeks there; a comment can be edited and
      deleted as in the demo detail list, and the marks follow at once.
- [ ] **AC6** — Escape closes the open comment field or popup, not cinema.
- [ ] **AC7** — While the comment field or the popup is open, the idle fade does not hide the
      controls.
- [ ] **AC8** — For a demo inside a zip, Add comment and the popup's edit and delete are disabled
      with the same visible reason as outside cinema; the marks and the list still show.
- [ ] **AC9** — AC1–AC8 hold in engine-mode cinema and integrated cinema.

## Open Questions


## Decisions (Sprint)

- Engine-mode cinema: the comment popup is reachable only if it takes keyboard focus reliably; if not, engine-mode cinema shows comments read-only with a visible reason (an i18n key). Default taken without a clarify round.

## Plan

## Deliverables

## Model Hints

## Acceptance Tests

## Done
