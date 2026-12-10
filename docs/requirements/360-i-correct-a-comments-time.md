---
id: 360
title: I correct a comment's time
status: ready # draft -> ready -> in-progress -> done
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
- Time format is the timeline's: `m:ss` or `h:mm:ss` (seconds 00–59, minutes 00–59 when hours are given), surrounding spaces ignored; anything else is unreadable — one format to read and write keeps the field and the marks consistent.
- A typed time is whole seconds (`atMs = s × 1000`); a time text left equal to the shown original keeps the original `atMs` exactly, so saving without touching the time never rounds a comment.
- The range check applies only to a changed time: `0 ≤ atMs ≤ durationMs`; with an unknown duration only `≥ 0` is checked — existing comments past a re-counted length (the detail fixture has one) must stay editable by text (AC5).
- The range check runs in the renderer through one shared helper before the op is queued; the sidecar schema already refuses negative/non-integer times, and main has no demo length to check against.
- The edit op gains an optional `newAtMs`; absent means "time unchanged", so the existing callers and tests stay valid.
- In the detail list, Enter/blur save only when focus leaves the whole edited row — moving from the time field to the text field must not save half an edit.
- Persistence ("survives a restart") is proven by reading the sidecar on disk, as every comment flow already does; the list and marks render from the re-read sidecar.
- No new flow: the time steps join `replays-demo-comments` (new-comment field) and `replays-demo-comments-detail` (list edit), the flows that already walk these paths.

## Plan

1. Shared core (`src/shared/replays/timeline.ts`, `demo-comments.ts`): `parsePlaybackPosition` (inverse of `formatPlaybackPosition`), `resolveCommentTime(text, originalAtMs, durationMs)` → `{ok, atMs} | {ok:false, key}`, two new `COMMENT_ERROR_KEYS`, `edit` op with optional `newAtMs`. Locale strings for the new keys and labels.
2. New-comment field (`TimelineComments.tsx` `CommentField`, `DemoTimeline.tsx`): the static "Comment at m:ss" label becomes a small time `Input` prefilled with the pinned time; save resolves it through `resolveCommentTime` with the strip's duration. No seek on change.
3. Detail list (`DemoCommentsList.tsx`): edit mode shows a time `Input` beside the text `Input`; save sends `edit` with `newAtMs`; refusals show in the existing alert line; save-on-blur only when focus leaves the row.
4. Flows: extend the two existing comment flows; systems doc + changelog line.

Order D1 → D2 → D3 (D2 and D3 both need D1; they are independent of each other).

## Deliverables

- **D1 — Shared time parsing and the time-changing edit op.** Files: `src/shared/replays/timeline.ts`, `src/shared/replays/demo-comments.ts`, their tests `src/shared/replays/timeline.test.ts` (create if missing) and `src/shared/replays/demo-comments.test.ts`, `src/renderer/src/modules/replays/locale/en.json`, `src/renderer/src/i18n/__snapshots__/en.bundle.json` (regenerate via the snapshot test with `-u`).
  - `parsePlaybackPosition(text: string): number | null` in `timeline.ts` next to `formatPlaybackPosition`: trims, accepts `m:ss` (any whole minutes, seconds `00`–`59`, two digits) or `h:mm:ss` (minutes and seconds two digits `00`–`59`), returns ms (`seconds × 1000`); anything else (empty, letters, `1:5`, `1:60`, negative, decimals) → `null`. Round-trips `formatPlaybackPosition` for whole seconds.
  - In `demo-comments.ts`: add `timeUnreadable: 'replays.comments.error.timeUnreadable'` and `timeOutOfRange: 'replays.comments.error.timeOutOfRange'` to `COMMENT_ERROR_KEYS`; export `resolveCommentTime(text: string, originalAtMs: number, durationMs: number | null)`: if `text.trim() === formatPlaybackPosition(originalAtMs)` → `{ ok: true, atMs: originalAtMs }` (unchanged, no range check, no rounding); else parse → `null` gives `{ ok: false, key: timeUnreadable }`; `durationMs !== null && atMs > durationMs` gives `{ ok: false, key: timeOutOfRange }`; else `{ ok: true, atMs }`.
  - The `edit` op becomes `{ kind: 'edit'; atMs; text; newText; newAtMs?: number }`; `applyCommentOp` writes `{ atMs: op.newAtMs ?? op.atMs, text: op.newText }` and the existing `normalizeComments` re-sorts. Stays pure (no node/DOM).
  - Locale (`replays.comments`): `timeLabel` "Comment time", `textLabel` "Comment text", `error.timeUnreadable` "Type the time as m:ss, for example 1:05.", `error.timeOutOfRange` "That time lies outside the demo."
  - Tests (behaviour names): "a typed m:ss or h:mm:ss time reads as whole seconds", "an unreadable time reads as nothing", "an untouched time keeps the comment's exact time", "a time past the demo's end is refused", "with an unknown length any readable time is accepted", "changing only the time keeps the text and re-sorts the list".

- **D2 — The new-comment field carries an editable time.** Files: `src/renderer/src/modules/replays/components/TimelineComments.tsx` (`CommentField`), `src/renderer/src/modules/replays/components/DemoTimeline.tsx`, `src/renderer/src/modules/replays/components/DemoTimeline.test.tsx`, `scripts/flows/replays-demo-comments.mjs`.
  - Uses from D1: `resolveCommentTime`, `formatPlaybackPosition` (`@shared/replays/timeline`), keys `replays.comments.timeLabel` / `textLabel`.
  - UI (design system `docs/design/README.md`, archetype: the timeline strip inside DS-A2 Browser, reference = the current `CommentField` row): need "a short text field" → kit `Input size="sm"`; no own control styling. Replace the static `fieldLabel` span with a time `Input` (`size="sm"`, `className="w-16 shrink-0 tabular-nums"`, `aria-label={t('replays.comments.timeLabel')}`, `data-testid="replays-timeline-comment-time"`, initial value `formatPlaybackPosition(atMs)`); the text `Input` gets `aria-label={t('replays.comments.textLabel')}`, keeps `autoFocus` and its testid. Enter/Escape on the time field behave like on the text field. Editing either clears the error.
  - New required prop `durationMs: number | null`; `DemoTimeline` passes `hasDuration ? durationMs : null`. `save` first runs `resolveCommentTime(timeDraft, atMs, durationMs)`; a refusal sets `errorKey` to its key (existing `role="alert"` span) and writes nothing; otherwise `{ kind: 'add', atMs: resolved.atMs, text }`. Changing the time never seeks the demo.
  - Unit (`DemoTimeline.test.tsx`): adapt the "add comment while playing… pins the clicked position" test to read the time field's value (`1:05`) instead of the label text; add "a time typed into the new-comment field is what gets saved" and "an unreadable time in the new-comment field is refused and nothing is saved".
  - Flow `replays-demo-comments.mjs`: the first step reads the shown time from the `replays-timeline-comment-time` input's value, not the `Comment at` label. Append a step "a new comment's time can be typed": open Add comment again, fill the time with `abc` + any text, press Enter → `replays-timeline-comment-error` visible, sidecar unchanged; then fill `0:05` and text `rush`, Enter → sidecar has `{ atMs: 5000, text: 'rush' }` and a `replays-timeline-comment-mark` with `data-at-ms="5000"` exists. The demo is 41 s, so keep every typed time ≤ `0:41`.

- **D3 — Editing a comment in the detail list changes its time too.** Files: `src/renderer/src/modules/replays/components/DemoCommentsList.tsx`, `src/renderer/src/modules/replays/components/DemoCommentsList.test.tsx`, `scripts/flows/replays-demo-comments-detail.mjs`, `docs/systems/replays-module.md`, `CHANGELOG.md`.
  - Uses from D1: `resolveCommentTime`, the `edit` op's optional `newAtMs`, keys `replays.comments.timeLabel` / `textLabel` and the two time error keys (already in the locale).
  - UI (design system `docs/design/README.md`, reference = the current in-place edit row): in edit mode the static time span is replaced by a time `Input` (`size="sm"`, `className="w-16 shrink-0 tabular-nums"`, `aria-label={t('replays.comments.timeLabel')}`, `data-testid="replays-comment-time-input"`, initial `formatPlaybackPosition(comment.atMs)`); the text `Input` keeps `autoFocus` and its testid. No own control styling.
  - Save: neither field changed → stop editing; text empty → `empty`; `resolveCommentTime(timeDraft, comment.atMs, row.durationMs)` refusal → its key in the existing `role="alert"` line, nothing written; else `commentEdit` with `{ kind: 'edit', atMs, text, newText: draft, newAtMs: resolved.atMs }`. Enter in either field saves, Escape in either reverts (keep the `discarding` ref semantics). **Blur saves only when focus leaves the row** (`event.relatedTarget` not inside the `<li>`): tabbing from the time field to the text field must not save. A refused edit keeps both drafts.
  - Unit (`DemoCommentsList.test.tsx`): "editing a comment's time saves the new time and keeps the text", "moving focus between the time and text fields does not save", "an out-of-range time is refused with a visible reason and nothing is saved", "a comment past the demo's length stays editable by text".
  - Flow `replays-demo-comments-detail.mjs` (demo length 41 s; fixture comments 0:08 / 0:41 / 2:05): add a step named "a comment's time is corrected in the detail list" right after the text edit, before the delete — edit the `0:41` comment, set time `1:00` + Enter → `replays-detail-comments-error` visible, sidecar unchanged; set `0:05` + Enter → sidecar has `{ atMs: 5000, text: 'flag taken' }` (text unchanged) and the list reads `0:05` first. Re-adjust the later delete/list expectations to the new order.
  - Doc `docs/systems/replays-module.md`: the `DemoCommentsList.tsx` and `TimelineComments.tsx` bullets say a comment's time is editable (`m:ss`/`h:mm:ss`, whole seconds, refused outside the demo's length). `CHANGELOG.md` under `## Unreleased` / `### Added`: "- A comment's time can be typed when adding it and corrected when editing it."

## Model Hints

- D3 → deliverable-hard: the in-place edit gains a second field, and the existing blur-save / Escape-`discarding` logic must not save half an edit when focus moves between the two fields of the same row — a regression in a flow that works today.

Review: → default

## Acceptance Tests

- AC1 → e2e `scripts/flows/replays-demo-comments.mjs` › "Add comment pauses the demo and opens a field at the current position" (time field value) and "a new comment's time can be typed"; unit `src/renderer/src/modules/replays/components/DemoTimeline.test.tsx` › "a time typed into the new-comment field is what gets saved"
- AC2 → e2e `scripts/flows/replays-demo-comments-detail.mjs` › "a comment's time is corrected in the detail list"; unit `src/renderer/src/modules/replays/components/DemoCommentsList.test.tsx` › "editing a comment's time saves the new time and keeps the text"
- AC3 → e2e `scripts/flows/replays-demo-comments.mjs` › "a new comment's time can be typed" (mark `data-at-ms` + sidecar on disk) and `scripts/flows/replays-demo-comments-detail.mjs` › "a comment's time is corrected in the detail list" (list order + sidecar on disk); unit `src/shared/replays/demo-comments.test.ts` › "changing only the time keeps the text and re-sorts the list"
- AC4 → e2e `scripts/flows/replays-demo-comments.mjs` › "a new comment's time can be typed" (unreadable) and `scripts/flows/replays-demo-comments-detail.mjs` › "a comment's time is corrected in the detail list" (out of range); unit `src/shared/replays/demo-comments.test.ts` › "a time past the demo's end is refused", `src/shared/replays/timeline.test.ts` › "an unreadable time reads as nothing"
- AC5 → unit `src/shared/replays/demo-comments.test.ts` › "changing only the time keeps the text and re-sorts the list"; e2e `scripts/flows/replays-demo-comments-detail.mjs` › "a comment's time is corrected in the detail list" (text `flag taken` unchanged on disk)

## Done
