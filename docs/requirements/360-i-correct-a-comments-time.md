---
id: 360
title: I correct a comment's time
status: draft # draft -> ready -> in-progress -> done
kind: feature
created: 2026-12-10
---

## Requirement

When I write or edit a comment I want to change its time too, not only its text — for example to
move it a few seconds earlier, to where the action starts.

Context:

- User feedback, 2026-12-10.
- A comment is `{ atMs, text }` in the sidecar (story 241). A new comment's time is pinned at the
  click (`startComment()` in `DemoTimeline.tsx`); editing in the detail list changes only the text
  (`DemoCommentsList.tsx`, `{ kind: 'edit', atMs, text, newText }`).

## Acceptance Criteria

- [ ] **AC1** — The new-comment field shows its time as an editable field next to the text, in the
      format the timeline shows.
- [ ] **AC2** — Editing a comment in the demo detail list lets me change its time as well as its
      text.
- [ ] **AC3** — After saving a new time, the comment's timeline mark and its place in the list
      follow the new time, and the change survives a restart.
- [ ] **AC4** — A time that cannot be read or lies outside the demo's length is refused with a
      visible reason; nothing is saved.
- [ ] **AC5** — Changing only the time keeps the text unchanged.

## Open Questions


## Decisions (Sprint)

- Changing the time in the new-comment field does not seek the demo. Default taken without a clarify round.

## Plan

## Deliverables

## Model Hints

## Acceptance Tests

## Done
