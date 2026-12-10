---
id: 358
title: Adding a comment to a paused demo keeps it paused
status: ready # draft -> ready -> in-progress -> done
kind: feature
created: 2026-12-10
---

## Requirement

When I pause a demo to write a comment and then click the comment button, the demo starts playing
again. A paused demo must stay paused when I start a comment; a playing demo still pauses, as
today.

Context:

- User feedback, 2026-12-10. The user's setup had an r1q2 installation active (engine mode).
- `startComment()` in `DemoTimeline.tsx` sends `togglePause` only when the strip believes the demo
  plays. Suspected cause: the strip's pause state and the engine's disagree (a pause made in the
  engine window, by a bound key or the engine itself, does not reach the strip), so the toggle
  resumes instead. Story 362 has the same suspicion — refine checks whether one fix serves both.

## Acceptance Criteria

- [ ] **AC1** — A demo paused by the timeline button → Add comment → the demo stays paused and the
      comment field opens at the paused time.
- [ ] **AC2** — A demo paused in the engine window (bound pause key) → Add comment → the demo stays
      paused.
- [ ] **AC3** — A playing demo → Add comment → the demo pauses and the field opens (unchanged).
- [ ] **AC4** — AC1–AC3 hold in engine mode on an r1q2 and on a Q2PRO installation, and in
      integrated mode.

## Open Questions

## Decisions (Sprint)

- **Add comment sends an idempotent pause, never a toggle.** It goes through the player's `pause`
  command: the native adapter toggles only when the engine's last readback (`P $cl_paused`, every
  250 ms) reported playing, the integrated adapter calls `_q2l_set_paused(1)`. Reason: a toggle
  decided from the strip's display can resume the demo whenever display and engine disagree, and no
  display fix closes the readback race.
- **358 and 362 share the suspicion, not the fix.** 362 makes the strip *show* the engine's state;
  358 stops the comment's pause from *depending* on the shown state. Reason: 358's criteria are
  about what the engine does, and they must hold whether or not the strip is right.
- **No optimistic toggle is queued for this pause in engine mode;** the strip follows the next
  readback (at most ~250 ms). Reason: queuing a toggle would put the guess back; the comment's time
  is pinned at the click, so the short lag moves nothing the user sees in the field.
- **Without a player (direct path) the pause toggles only when the session's view reads playing.**
  Reason: that is today's behaviour where no adapter holds the engine's last readback.
- **AC4 on an r1q2 installation needs no own code path.** A Q2PRO-capable r1q2 installation plays
  through the same Q2PRO channel as a Q2PRO one, and an r1q2-engine session already locks every
  control, Add comment included, with its visible reason. Reason: the pause path never branches on
  the installation kind, so the stub-engine flow (engine mode) and the integrated flow prove AC4.
- **AC2's bound-key pause is simulated with the stub engine's key lever** (`Q2L_UI_ENGINE_KEYS_FILE`,
  a `pause` line run like a bind press). Reason: it is the existing lever for "a key pressed in the
  engine window" (story 172).
- **One `### Fixed` line in `CHANGELOG.md`.** Reason: a user-visible fix.

## Plan

Root cause, as far as code reading shows: `startComment()` in `DemoTimeline.tsx` sends
`togglePause` when the strip's `paused` (engine mode: the optimistic timeline's guess) says
playing. Whenever that guess is wrong (a pause made in the engine window, a stale pause chain) the
toggle resumes the demo. The player API already has an idempotent `pause` command
(`native-player.ts` decides from the engine's readback; `integrated-player.ts` sets paused).

1. `playback-store.ts`: new action `pause(): Promise<LocalizedMessage | null>` — sends
   `{ kind: 'pause' }` through `sendCommand`; direct fallback toggles via `playbackTimeline` only when
   `session.view?.paused !== true`. No optimistic enqueue.
2. `DemoTimeline.tsx` `startComment()`: replace the conditional `togglePause` with
   `if (!ended)` → store `pause()`; a refusal shows inline and opens no field (as today). The `atMs`
   pin at the click stays.
3. Unit tests (store + timeline), the systems doc line, the changelog line.
4. Flows: two steps in `replays-demo-comments.mjs` (timeline-paused, key-paused), one step in
   `replays-integrated-timeline.mjs` (integrated, paused).

## Deliverables

- [ ] **D1 — Add comment pauses idempotently (renderer).**
  Files: `src/renderer/src/modules/replays/playback-store.ts`,
  `src/renderer/src/modules/replays/components/DemoTimeline.tsx`,
  `src/renderer/src/modules/replays/playback-store.test.ts`,
  `src/renderer/src/modules/replays/components/DemoTimeline.test.tsx`,
  `docs/systems/replays-module.md`, `CHANGELOG.md`.
  - Store: add `pause: () => Promise<LocalizedMessage | null>` to the store interface next to `step`
    (doc comment: pauses the demo, never resumes it; resolves to the refusal, or null). Implement it
    like `step`: `sendCommand({ kind: 'pause' }, direct)`, where `direct` (no player) calls
    `playbackTimeline({ kind: 'togglePause' })` only when `get().session?.view?.paused !== true`,
    else resolves `ok(undefined)`. Do **not** call `enqueue` on the optimistic timeline — the next
    readback confirms the pause. With no session, resolve null.
  - `DemoTimeline.tsx` `startComment()`: keep the guards and the `atMs` pin; replace
    `if (!paused && !ended && !(await send({ kind: 'togglePause' }, 'toggle'))) return` with: when
    `!ended`, `setError(null)`, `const refusal = await pause()`; on a refusal `setError(refusal)` and
    return. The decision whether to pause must not read the strip's `paused`.
  - Tests in `DemoTimeline.test.tsx` (mirror the existing "add comment while playing pauses first…"
    block): update that test to the new path (the native adapter's `pause` reaches main as one
    `togglePause` when the engine last reported playing); add "add comment on a demo the engine
    reports paused sends nothing and opens the field at the paused time" — engine readback
    `applyPosition(65_000, null, true)` but the strip's optimistic chain still expecting playing
    (enqueue a toggle via `sendTimeline` whose readback has not arrived, or otherwise make
    `shown.paused` false), then Add comment → `playbackTimeline` not called again, form says
    "Comment at 1:05". Keep "a refused pause opens no comment field" green.
  - Test in `playback-store.test.ts`: "pausing sends the player's pause, never a toggle" (a fake
    player receives `{ kind: 'pause' }`; the optimistic pause chain stays empty).
  - `docs/systems/replays-module.md` (the `components/TimelineComments.tsx` line): "Add comment pins
    the shown position, then pauses" → "…then pauses through the player's idempotent `pause` — a
    paused demo stays paused".
  - `CHANGELOG.md` under `## Unreleased` → `### Fixed`: "Adding a comment to a paused demo no longer
    resumes it."

- [ ] **D2 — Flows prove it on the real surface.**
  Files: `scripts/flows/replays-demo-comments.mjs`, `scripts/flows/replays-integrated-timeline.mjs`.
  - `replays-demo-comments.mjs`: add `Q2L_UI_ENGINE_KEYS_FILE: files.keysFile` to `setup()`'s env
    (`files` from `replaysTimelineEngineFiles()` already carries `keysFile`; write it as
    `replays-fullscreen.mjs` does, `writeFileSync(files.keysFile, 'pause\n')`). Read
    `scripts/lib/stub-engine.cjs` first: whether a key-lever line lands in the command log decides
    the expected command count. Add two steps after the first comment is saved (the demo is then
    paused by Add comment):
    - step "a demo paused with the timeline button stays paused when a comment starts": toggle to
      play (`replays-timeline-toggle`, one `pause` command), wait for the clock to move, toggle to
      pause (one `pause`), wait for the position to freeze, click Add comment → the command count
      is unchanged, the field opens at the frozen time (±1 s), the position stays frozen for 1.2 s.
      Close the field with Escape.
    - step "a demo paused in the engine window stays paused when a comment starts": toggle to play,
      wait for the clock to move, write the keys file with `pause`, wait until the position freezes
      and then at least 500 ms (two readbacks), click Add comment → no launcher command was added,
      the field opens, the position stays frozen for 1.2 s. Close with Escape.
  - `replays-integrated-timeline.mjs`: after "a paused step moves the position by one frame" (the
    player is paused there), add step "a paused integrated demo stays paused when a comment
    starts": click `replays-timeline-add-comment`, assert the field
    (`replays-timeline-comment-field`) opens and the fake engine's clock (the flow's existing
    position reference / `expectAt`) has not moved after 1 s; close with Escape before the mark step.
  - The selectors in each file's header comment get `add-comment` / `comment-field` where missing.

## Model Hints

D1, D2 → default tier (a bounded swap of one call onto an existing, tested idempotent command).

Review: → default

## Acceptance Tests

- AC1 → e2e `scripts/flows/replays-demo-comments.mjs` › "a demo paused with the timeline button
  stays paused when a comment starts"; unit `src/renderer/src/modules/replays/components/DemoTimeline.test.tsx`
  › "add comment on a demo the engine reports paused sends nothing and opens the field at the paused time"
- AC2 → e2e `scripts/flows/replays-demo-comments.mjs` › "a demo paused in the engine window stays
  paused when a comment starts"; unit `src/renderer/src/modules/replays/native/native-player.test.ts`
  › "pause toggles only when the engine last reported playing" (existing)
- AC3 → e2e `scripts/flows/replays-demo-comments.mjs` › "Add comment pauses the demo and opens a
  field at the current position" (existing); unit `DemoTimeline.test.tsx` › "add comment while
  playing pauses first and pins the clicked position" (updated)
- AC4 → engine mode (r1q2 and Q2PRO installations share the Q2PRO channel path, see Decisions):
  the AC1–AC3 flows above; integrated: e2e `scripts/flows/replays-integrated-timeline.mjs` › "a
  paused integrated demo stays paused when a comment starts"; unit
  `src/renderer/src/modules/replays/playback-store.test.ts` › "pausing sends the player's pause,
  never a toggle"

## Done
