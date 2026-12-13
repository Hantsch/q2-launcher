---
id: 380
title: Next and previous player visit every player
status: done # draft -> ready -> in-progress -> done
kind: feature
prototypes: none
created: 2026-12-12
---

## Requirement

Pressing "next player" repeatedly visits every player once before it comes back to the first;
"previous" does the same in reverse. I never have to go backwards to reach a player I skipped.

Context:

- User feedback, 2026-12-12: "sometimes I have to cycle back to get to earlier players".
- `adjacentPov` in `src/renderer/src/modules/replays/pov-cycle.ts` orders by client number; the
  roster it gets may change between presses or include spectators ([[379]]), or `current` may not
  match the engine's actual POV.

## Acceptance Criteria

- [x] **AC1** — With N players, N presses of next from any start watch every player exactly once
      and return to the start.
- [x] **AC2** — The same for previous, in reverse order.
- [x] **AC3** — The order is the one the picker shows.
- [x] **AC4** — It holds on `tests/engine/demos/two-players.mvd2` and on a fixture with at least four
      players, in the real integrated player.

## Open Questions

## Decisions (Sprint)

- **(User)** Blocker (Docker / shareware data): install and resume — Docker Desktop and Node 24.22.1 installed, shareware data cached on 2026-12-13 (A014).

- **One order, defined once:** `povOrder(players)` in `pov-cycle.ts` (ascending client number,
  the engine's own roster order) is what both the picker renders and `adjacentPov` walks, so AC3
  cannot drift when [[379]] filters the roster.
- **A watched player who left the roster resumes in place:** next goes to the first player after
  his client number, previous to the last one before it (wrapping) — today it jumps to the first or
  last, which is exactly "cycling back" once [[379]] drops a player who went to spectate.
- **The cycle still steps from the engine-reported POV** (story 357's rule): a press during a
  pending switch repeats the request instead of skipping a player; AC1 counts presses that each wait
  for the switch.
- **AC4 is proven twice:** the app path (buttons → store → bridge) by the existing MVD2 flow on the
  fake engine with a four-player roster set by the flow, and the real engine by the engine lane's
  `mvd2` case, which drives the cycle with the launcher's own `adjacentPov` bundled into the page —
  the real-engine flow harness does not exist and is not built here.
- **The four-player fixture is recorded, never synthesized**, with native Q2PRO exactly as
  `two-players.mvd2` was (the README's procedure): the engine lane exists to play genuine
  recordings. It needs no golden of its own; only the control checks play it.
- **No new flow:** the cycle walk is a step of `replays-play-mvd2-integrated.mjs` and uses the
  previous/next buttons, not the keys, because [[381]] moves the keys later in this sprint.

## Plan

Cause: `adjacentPov` sorts on its own while the picker shows the roster as given, and a watched
player missing from the roster (spectator dropped by [[379]], disconnect, stale POV) restarts the
cycle at the first/last player. The real engine's behaviour over more than two players is
unproven: `mvd2-control.js` checks one `set_pov` on two players.

1. D1 — `pov-cycle.ts`: `povOrder` + resume-in-place; `PovMenu` renders `povOrder`; unit tests;
   systems doc + changelog.
2. D2 — the MVD2 integrated flow walks a full next and previous cycle over four fake players,
   and checks the picker's order equals the visited order.
3. D3 — record `four-players.mvd2` on shareware `demo1` with native Q2PRO (4 clients).
4. D4 — the engine lane's `mvd2` control case runs on both MVD2 demos and walks the full cycle
   with the bundled `adjacentPov`; a real-engine failure is fixed at its cause (bridge patch).

Order: D1 → D2; D3 → D4 (D3 can run beside D1/D2).

## Deliverables

- **D1 — One cycle order, resume in place.** Files:
  `src/renderer/src/modules/replays/pov-cycle.ts`, `pov-cycle.test.ts`,
  `src/renderer/src/modules/replays/components/PovMenu.tsx`, `PovMenu.test.tsx`,
  `docs/systems/replays-module.md`, `CHANGELOG.md`.
  - Export `povOrder(players: PovInfo[]): PovInfo[]` — a sorted copy by `clientNum`, never mutating.
    `adjacentPov` walks `povOrder(players)`. When `current` is null: next = first, previous = last
    (unchanged). When `current` is not in the roster: next = the first player with a larger
    `clientNum`, else the first; previous = the last with a smaller one, else the last. Update the
    comment of `adjacentPov` (invariant: same order as the picker).
  - `PovMenu` builds its items from `povOrder(players)` (no other change).
  - Tests in `pov-cycle.test.ts` (rewrite the existing "no watched player" case for the new
    unknown-current rule): "N presses of next from any start visit every player once and return"
    (roster of 4 with gaps, out of order, every start), "N presses of previous visit them in reverse
    and return", "a watched player missing from the roster resumes at his place in the order".
    In `PovMenu.test.tsx`: "the picker lists players in the order next visits them".
  - `docs/systems/replays-module.md`: in the `PovMenu` line, say the buttons/keys step in the
    picker's order and a player who left resumes in place.
  - `CHANGELOG.md` `## Unreleased` → `### Fixed`: "Next and previous player visit every player in
    the picker's order." Keep the keys `[`/`]` untouched.
- **D2 — The MVD2 flow walks a whole cycle.** Files: `scripts/flows/replays-play-mvd2-integrated.mjs`,
  `scripts/lib/fake-engine.mjs`.
  - Helper `setFakePlayers(page, players)` in `scripts/lib/fake-engine.mjs`: after the demo plays,
    assigns `globalThis.__q2lFakeEngine.state.players` (the fake publishes it on its next frame).
    Mirror the shape of `setFakeDemoLength`/`setFakeFailOn` there.
  - New step at the end of the flow, before cinema (keep every existing step): "next and previous
    visit every player once in the picker's order". Set four players out of client order, e.g.
    `[{5,'FlowE'},{0,'FlowPlayer'},{3,'FlowC'},{1,'FlowRival'}]`; open the picker and read the
    `replays-timeline-pov-<n>` item order; Escape. Then from the watched player press
    `replays-timeline-pov-next` 4 times, each waiting (with the file's `switchesTo`) for the next
    expected player; assert the visited list equals the picker's order rotated to the start and the
    fourth press is back at the start. Same with `replays-timeline-pov-previous` in reverse.
- **D3 — A four-player MVD2 test demo.** Files: `tests/engine/demos/four-players.mvd2` (new),
  `tests/engine/demos/record-four-players-*.cfg` (new: server + 4 clients),
  `tests/engine/demos/README.md`, `tests/engine/demos/test-demos.test.ts`.
  - Mirror `record-two-players-*.cfg` and the README's `two-players.mvd2` procedure: native Q2PRO
    (an installed Q2PRO as `libdir`, or the Windows Q2PRO client package the launcher's bootstrap
    downloads — never its paks), basedir = the `npm run engine:data` cache, one scratch homedir per
    process. Server: `demo1`, `deathmatch 1`, `maxclients 8`, `sv_mvd_enable 1`, ~30 s
    `mvdrecord four-players`. Four clients `RecA`..`RecD` joining ~2 s apart (slots 0-3); at least
    one moves and fires, the rest may stand.
  - README: a `four-players.mvd2` section (map, length, players with client numbers, commands).
    `test-demos.test.ts`: header check like `two-players.mvd2` (format mvd2, protocol 37, `demo1`,
    the four names).
  - No Q2PRO runnable on the build machine → stop and report; never write or edit a demo by hand.
- **D4 — The real engine walks the whole cycle.** Files: `scripts/engine/page/mvd2-control.js`,
  `scripts/engine/page/mvd2-control-main.mjs`, `scripts/engine/test-engine.mjs`,
  `scripts/engine/golden.mjs` (+ `golden.test.mjs` if a constant changes); only if the engine is
  the cause: `engine/patches/0016-*.patch` or a new `0018-*.patch` + `scripts/engine/bridge-patch.test.mjs`.
  - `test-engine.mjs`: the `mvd2` case's control run plays `two-players.mvd2` and then
    `four-players.mvd2` (golden stays two-players only). Bundle
    `src/renderer/src/modules/replays/pov-cycle.ts` with esbuild (as `bundleCodec` does, `@shared`
    alias) and serve it to the page (`extraFiles` in `mvd2-control-main.mjs`); the page imports
    `adjacentPov` from it — never a copy of the cycle in page JS.
  - `mvd2-control.js`: the two-player name checks apply to `two-players` only; for any MVD2, a
    cycle check: from each player as start (via `_q2l_set_pov`), press next N times — each press
    `_q2l_set_pov(adjacentPov(read().players, read().pov, 1))`, then step until `pov_client`
    changes (bounded, e.g. 20 steps, a failure names the press) — and assert the visited client
    numbers are every roster player exactly once and the Nth press is back at the start; the same
    with previous in reverse. Summary line names the demo.
  - If the check fails on the real engine, find the cause (roster vs. follow target index, a
    follow refused, `pov_client` lagging or -1) and fix it there, with its patch test; do not
    loosen the check.

## Model Hints

- D4 → deliverable-hard: the first run of a multi-player cycle on the real engine may expose a
  bridge/MVD-server mismatch (roster from `cl.clientinfo` vs. follow target `mvd->players` index)
  that must be fixed in the C patch without breaking the `two-players` golden and existing
  control checks.
- Review: → default

## Acceptance Tests

- AC1 → unit `src/renderer/src/modules/replays/pov-cycle.test.ts` › "N presses of next from any
  start visit every player once and return"; e2e `scripts/flows/replays-play-mvd2-integrated.mjs`
  › step "next and previous visit every player once in the picker's order"
- AC2 → unit `src/renderer/src/modules/replays/pov-cycle.test.ts` › "N presses of previous visit
  them in reverse and return"; same flow step
- AC3 → component `src/renderer/src/modules/replays/components/PovMenu.test.tsx` › "the picker
  lists players in the order next visits them"; same flow step (picker order = visited order)
- AC4 → engine `npm run test:engine -- --only mvd2` › `mvd2-control` cycle check on
  `two-players.mvd2` and `four-players.mvd2` (D4, fixture D3); app path by the flow step above
  (`scripts/flows/replays-play-mvd2-integrated.mjs`, four players)

## Done

Fixed next/previous so they walk one defined order (`povOrder`, ascending client number) that the picker also renders; a watched
player who left the roster resumes in place. The MVD2 flow walks a full cycle over four fake players, a four-player recording
(`four-players.mvd2`, native Q2PRO) was added, and the engine lane walks the cycle on the real engine with the bundled `adjacentPov`.

Change type: fix
Commit message: `380: next/previous visit every player in the picker's order (povOrder, resume in place); four-players.mvd2; engine-lane cycle check`

Verification (narrow gate): typecheck, lint green; `npx vitest run --changed HEAD` 449 tests green; `npm run ui:flows -- --affected scripts/flows/replays-play-mvd2-integrated.mjs --parallel=4` shards 1/2 and 2/2 green (replays-clip-record flaked once on the clip length in shard 2, passed on the harness retry; unrelated files); `npm run test:engine -- --only mvd2` green. Review 1 (default tier): PASS.
AC → test: AC1 pov-cycle.test.ts + flow step, AC2 pov-cycle.test.ts + flow step, AC3 PovMenu.test.tsx + flow step, AC4 mvd2-control cycle on two-players and four-players + flow step; all ran and passed. No manual residue.

Decisions:

- Review finding (next-cycle unit test asserted only the visited set) fixed: it now asserts the exact forward sequence.
- No engine patch needed: the real engine's roster and `pov_client` follow the cycle on 2 and 4 players without a bridge change.
- Flow step sits at the very end (after cinema), since a four-player roster would break the cinema step's `2` key expectation; existing steps untouched.
- Four-player recording starts at 15 s server time so all four clients are in the header.

tiers: D 4 / hard 1 · review default · cycles 1 · agents 7
