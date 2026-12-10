---
id: 358
title: Adding a comment to a paused demo keeps it paused
status: done # draft -> ready -> in-progress -> done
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

- [x] **AC1** — A demo paused by the timeline button → Add comment → the demo stays paused and the
      comment field opens at the paused time.
- [x] **AC2** — A demo paused in the engine window (bound pause key) → Add comment → the demo stays
      paused.
- [x] **AC3** — A playing demo → Add comment → the demo pauses and the field opens (unchanged).
- [x] **AC4** — AC1–AC3 hold in engine mode on an r1q2 and on a Q2PRO installation, and in
      integrated mode.

## Open Questions

## Decisions (Sprint)

- **Add comment sends an idempotent pause, never a toggle.** It goes through the player's `pause`
  command: the native adapter toggles only when the engine's last readback (`P $cl_paused`, every
  250 ms) reported playing, the integrated adapter calls `_q2l_set_paused(1)`. Reason: a toggle
  decided from the strip's display can resume the demo whenever display and engine disagree, and no
  display fix closes the readback race.
- **358 and 362 share the suspicion, not the fix.** 362 makes the strip _show_ the engine's state;
  358 stops the comment's pause from _depending_ on the shown state. Reason: 358's criteria are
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

- [x] **D1 — Add comment pauses idempotently (renderer).**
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

- [x] **D2 — Flows prove it on the real surface.**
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

- [x] **D3 — A flow that fails on the old behaviour.** (added in the build: D2's two engine steps pass on
      the old code too, because the strip already reads Play by the time the flow clicks.)
      Files: `scripts/flows/replays-comment-pause-stale.mjs` (new), `scripts/lib/replays-copy-in.mjs`
      (`waitForFrozen`, `expectFrozen`, `commentFieldS` moved from D2's flow), `scripts/flows/replays-demo-comments.mjs`.
  - The strip's resume is pending while the engine is paused again in its own window and no readback can be
    read (stub logfile hold): Add comment must send nothing; the stub's command log is the witness.

## Model Hints

D1, D2, D3 → default tier (a bounded swap of one call onto an existing, tested idempotent command).

Review: → default

## Acceptance Tests

- AC1 → e2e `scripts/flows/replays-demo-comments.mjs` › "a demo paused with the timeline button
  stays paused when a comment starts"; unit `src/renderer/src/modules/replays/components/DemoTimeline.test.tsx`
  › "add comment on a demo the engine reports paused sends nothing and opens the field at the paused time"
- AC2 → e2e `scripts/flows/replays-comment-pause-stale.mjs` › "Add comment on that demo runs no command
  and opens the field" (fails on the old toggle-from-strip code), and `scripts/flows/replays-demo-comments.mjs`
  › "a demo paused in the engine window stays paused when a comment starts"; unit `src/renderer/src/modules/replays/native/native-player.test.ts`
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

Add comment no longer decides from the strip's pause guess: `startComment()` sends the player's idempotent `pause` through a new
store action `pause()` (native adapter toggles only when the engine's last readback says playing, integrated sets paused), so a paused
demo stays paused and a playing one still pauses. The unit test and a new stale-readback flow fail on the old code; one changelog line.

Change type: fix

Commit message: `358: Add comment sends the player's idempotent pause, a paused demo stays paused`

Decisions made in the build:

- D2's two native flow steps (`replays-demo-comments`) pass on the old code too: by the time the flow clicks, the strip already reads Play. So D3 was added: `scripts/flows/replays-comment-pause-stale.mjs` holds the stub's logfile (readbacks and ACKs) while the strip's resume is pending and the engine is paused again by `!pause`; Add comment must add no command. Run against the old `startComment` it failed (extra toggle), restored byte-for-byte after. `waitForFrozen`, `expectFrozen`, `commentFieldS` moved into `scripts/lib/replays-copy-in.mjs`.
- The key lever line is `!pause` (runs ahead of the Windows control loop that starves a queued press), not `pause` as in the plan; counts follow the real log (timeline pause = `pause` + `stopsound`).
- The new flow is Windows-only (Linux readbacks are `pos` lines over stdout, which the logfile hold cannot hold); on Linux it ends with one log line, the unit test covers the logic there (review finding, D4).
- AC4's integrated step and D2's native steps are regression guards, not discriminators (integrated `paused` is already the player's own view). The r1q2 half is argued in Decisions, not tested.
- Left as is: `pause()`'s direct (no-player) fallback and its "pausing without a session sends nothing" test are unreachable in practice but spec'd by the story's Decisions and mirror `sendTimeline`'s defensive direct path; the D3 and D2 open-demo boilerplate repeats the repo's usual flow shape (no shared helper owns it).

Verification, narrow gate (`node_modules` is the Windows install, commands ran through `cmd.exe`): build, typecheck, lint, design scan (DemoTimeline.tsx, 0 hits): green. `npx vitest run --changed HEAD`: 23 files, 370 tests green; `npx vitest run scripts`: 513 passed; `native-player.test.ts` alone 24/24. e2e-story `npm run ui:flows -- --affected scripts/flows/replays-demo-comments.mjs scripts/flows/replays-integrated-timeline.mjs scripts/flows/replays-comment-pause-stale.mjs --parallel=4 --shard=k/8`, k = 1..8: 90/90 flows OK, no flaky confirmation. After the review fix (one flow file) the changed flow, `npm run lint` and `vitest run scripts` were re-run green; the 8 slices were not repeated.
AC to test: AC1 `DemoTimeline.test.tsx` "add comment on a demo the engine reports paused sends nothing and opens the field at the paused time" + `replays-demo-comments` timeline-pause step; AC2 `replays-comment-pause-stale` "Add comment on that demo runs no command and opens the field" + `replays-demo-comments` engine-window step + existing `native-player.test.ts`; AC3 `replays-demo-comments` "Add comment pauses the demo and opens a field at the current position" + `DemoTimeline.test.tsx` "add comment while playing pauses first and pins the clicked position"; AC4 `replays-integrated-timeline` "a paused integrated demo stays paused when a comment starts" + `playback-store.test.ts` "pausing sends the player's pause, never a toggle" - all ran and passed. Manual residue: a real r1q2/Q2PRO binary instead of the stub.
Review stage 1 (default): PASS. One medium fixed (Linux guard); the lows above left or noted.

tiers: D 4 / hard 0 · review default · cycles 1 · agents 6
