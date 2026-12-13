---
id: 379
title: The watch-player picker lists only active players
status: done # draft -> ready -> in-progress -> done
kind: feature
prototypes: none
created: 2026-12-12
---

## Requirement

The "Watch player" picker of an MVD2 demo lists only players who are in the game, not spectators,
so that every choice shows someone playing.

Context:

- User feedback, 2026-12-12.
- Picker: `PovMenu.tsx` (story 319), roster from the player API (`PovInfo`).

## Acceptance Criteria

- [x] **AC1** — For an MVD2 demo with players and spectators, the picker lists exactly the players.
- [x] **AC2** — A client who joins the game mid-demo appears once they play; one who goes to
      spectate disappears.
- [x] **AC3** — If the watched player becomes a spectator, the picker shows no stale check mark.

## Open Questions

- ~~Which demo field marks a spectator reliably across mods (OpenTDM, vanilla DM)? To be found in
  refine.~~ answered → Decisions (Sprint)

## Decisions (Sprint)

- **(User)** Blocker (Docker / shareware data): install and resume — Docker Desktop and Node 24.22.1 installed, shareware data cached on 2026-12-13 (A013).

- **The spectator field is the MVD's own per-frame player state, not a name or a mod string:** the
  recording server writes a player state only for an active client (upstream `src/server/mvd.c`
  `player_is_active`: never `PM_SPECTATOR`, not a chaser in `PM_FREEZE` / `PMF_NO_PREDICTION`), so on
  playback `mvd->players[n].inuse` (minus `mvd->dummy`) is exactly "in the game" for any mod that uses
  the standard pmove types (vanilla DM, OpenTDM) — and it is the test MVD's own `follow` applies
  (`game.c`: "Player slot number %d is not active"). Today's roster comes from `cl.clientinfo`, which
  holds a name for every connected client, spectators included — that is the bug.
- **The filter lives in the engine bridge, the state struct stays version 2:** the renderer has no
  per-slot data to filter on, and the same predicate must also guard `q2l_set_pov`; no layout field
  changes.
- **Roster names come from the MVD's player slot** (`mvd->players[n].name`), the source `pov_name`
  already uses, so the picker label and the live line never disagree.
- **A watched player who turns spectator needs no launcher logic of its own:** the MVD server moves
  the follow to the next active player or stops it (`MVD_UpdateTarget`); the bridge already reports
  that target. When it stops (`pov_client -1`), the integrated player now emits `pov: null` (the `pov`
  event becomes nullable), because today it emits nothing and the live line and next/previous keep the
  gone player.
- **A new genuine recording proves it:** `two-players.mvd2` has no spectator and the demos README
  requires real recordings, so a native-Q2PRO MVD2 on shareware `demo1` with vanilla `baseq2`
  spectators is recorded; it holds four players at once mid-demo so story 380 can reuse it.
- **OpenTDM is covered by the rule, proven on vanilla:** the only OpenTDM MVD2 here
  (`shad_yin_kaktus_edlcc2026.mvd2`) is repro-only (map `kaktus` is not shareware), and OpenTDM
  spectators use the same `PM_SPECTATOR` / chasecam pmove states the recorder drops.
- **The patch takes the next free number at build time:** other S50 stories add engine patches
  before this one in build order.
- **The picker's look does not change:** only its content does, so no design-system D.

## Plan

1. **D1** record `tests/engine/demos/players-and-spectators.mvd2` with native Q2PRO (vanilla
   spectators: one throughout, one who joins, one who leaves) + README + header test.
2. **D2** engine patch: roster and `q2l_set_pov` take only the MVD's active player slots; patch-text
   unit test; the engine lane's `mvd2` case plays the new demo and checks roster, join, leave and the
   watched player → AC1–AC3 at the engine.
3. **D3** renderer: the `pov` event may be `null`; the integrated player emits it when the engine
   follows nobody; the live line and stepping drop the gone player → AC3.
4. **D4** flow step through the fake engine (roster change, join, leave, watched player leaves),
   `replays-module.md`, `CHANGELOG.md` → AC1–AC3 on the real surface.

Order D1 → D2 → D3 → D4 (D3 is independent of D1/D2 and may run beside them).

## Deliverables

- **D1 — A real MVD2 with players and spectators on shareware data.** Files:
  `tests/engine/demos/players-and-spectators.mvd2` (new),
  `tests/engine/demos/record-players-and-spectators-*.cfg` (new), `tests/engine/demos/README.md`,
  `tests/engine/demos/test-demos.test.ts`.
  - Mirror the README's "two-players.mvd2 / How it was recorded" and `record-two-players-*.cfg`:
    native Q2PRO for Windows with its game library as `libdir` only (never its paks): `C:/Games/Q2Pro`
    is gone from this machine, so use a Q2PRO installation the launcher manages here (its `q2pro.exe`
    and `baseq2/gamex86*.dll`, read-only — nothing is written into it); basedir = the
    `npm run engine:data` cache; one scratch homedir per process. If no native Q2PRO is on the
    machine, stop and report it — never synthesize or byte-edit a demo.
  - Server cfg: dedicated, `deathmatch 1`, `maxclients 8`, `sv_mvd_enable 1`, `map demo1`, wait 10 s,
    `mvdrecord players-and-spectators`, record ~40 s, `mvdstop`, `quit`. Clients join 2 s apart in
    this order, so the slots are fixed: 0 `RecMover` (plays, moves and fires like RecMover), 1
    `RecSpec` (spectator throughout: `setu spectator 1` before `connect`), 2 `RecLate` (connects as
    spectator, `setu spectator 0` ~12 s into the recording → joins the game), 3 `RecQuitter` (plays,
    `setu spectator 1` ~24 s into the recording → spectates), 4 `RecIdle` (plays, stands). Vanilla
    needs 5 s between respawns before a spectator switch takes; keep the waits above that.
  - README: a `players-and-spectators.mvd2` section — map, length, each slot with name and role, the
    **measured** demo times (in 100 ms frames) at which RecLate enters and RecQuitter leaves the game
    (read them from a playback, e.g. the D2 check's log), and the commands. Add a table row.
  - `test-demos.test.ts`: the new file in `EXPECTED_HEADERS` (`mvd2`, protocol 37, `demo1`).
- **D2 — The engine's roster holds only players in the game.** Files: `engine/patches/00NN-web-q2l-mvd-roster-holds-only-active-players.patch`
  (new, next free number), `scripts/engine/bridge-patch.test.mjs`, `scripts/engine/page/mvd2-control.js`,
  `scripts/engine/page/mvd2-control-main.mjs` (only if the demo name check needs it),
  `scripts/engine/test-engine.mjs`.
  - Patch (on top of 0016; read it first): in `src/server/mvd/client.c` add
    `bool MVD_IsActivePlayer(int slot, char *name, size_t size)` next to `MVD_GetLocalTarget`, using
    the same loopback-client lookup (`FOR_EACH_MVD` / `FOR_EACH_MVDCL`, `NET_IsLocalAddress`): true when
    `0 <= slot < mvd->maxclients`, `mvd->players[slot].inuse`, `&mvd->players[slot] != mvd->dummy` and
    the name is non-empty; copies `mvd->players[slot].name` when `name` is given. Declare it in
    `inc/server/server.h` beside `MVD_GetLocalTarget`, with the `#else` fallback `false`. In
    `src/unix/q2l_bridge.c` `q2l_is_mvd_player` becomes `MVD_IsActivePlayer(client_num, NULL, 0)`, and
    `q2l_write_players` takes the name from it instead of `cl.clientinfo`. Slot index = `follow`
    number = `pov_client`, as today. A comment states the invariant (the recorder writes a player state
    only for an active client), with `(story 379)`.
  - `bridge-patch.test.mjs` (mirror its 0016 tests, apply the new patch after `mvdPatch` in
    `bridgeAfter`): "the MVD roster takes only the MVD's active player slots" (the players loop and
    `q2l_set_pov` both go through `MVD_IsActivePlayer`, no `cl.clientinfo[...].name` read for the
    roster) and "the active-player test skips the MVD dummy and empty slots".
  - Engine lane: `test-engine.mjs` runs `mvd2-control-main.mjs` a second time with
    `Q2L_MVD2_DEMO=players-and-spectators.mvd2`; `mvd2-control.js` branches on `config.demo` to a
    roster phase, reading players as it does now. Checks (each a `check(...)` with this message): "the
    roster lists the players and none of the spectators" (at the start exactly slots 0, 3, 4 with their
    names), "a spectator who joins the game enters the roster" (after RecLate's measured join + 3 s,
    slot 2 present), "set_pov on a spectator changes nothing" (`_q2l_set_pov(1)` → `pov_client`
    unchanged), "a player who goes to spectate leaves the roster" and "the watched player is never a
    spectator" (follow slot 3 before its measured leave, play to leave + 3 s: slot 3 absent and
    `pov_client !== 3`). Reach the times by playing at speed (`_q2l_set_speed`) or `_q2l_seek`, as
    the existing phase does. The two-players case keeps its checks unchanged.
  - Prove it: `npm run engine:build`, then `npm run test:engine -- --only mvd2` (needs Docker), and
    `npx vitest run scripts/engine/bridge-patch.test.mjs`.
- **D3 — A lost watched player is reported as none.** Files: `src/shared/replays/player-api.ts`,
  `src/shared/replays/player-api.test.ts`, `src/renderer/src/modules/replays/integrated/integrated-player.ts`,
  `src/renderer/src/modules/replays/integrated/integrated-player.test.ts`,
  `src/renderer/src/modules/replays/playback-store.test.ts`.
  - `player-api.ts`: the `pov` event's `pov` becomes `povInfoSchema.nullable()` (as `loaded` already
    is); `reducePlayerView`'s `case 'pov'` needs no change. Fix every type error it causes.
  - `integrated-player.ts` `diff`: on a `povClient`/`povName` change emit
    `{ kind: 'pov', pov: povOf(s) }` also when it is `null`.
  - Tests: `integrated-player.test.ts` › "the engine following nobody is reported as no watched
    player" (struct goes from `povClient` 1 to -1 → one `pov` event with `null`);
    `player-api.test.ts` adds `{ kind: 'pov', pov: null }` to the valid events;
    `playback-store.test.ts` › "a watched player who leaves the roster leaves no checked player" (roster
    with slot 1 watched, then `players` without it and `pov: null` → `playerView.pov` null, and
    `stepPov(1)` sends the first remaining player).
- **D4 — The picker follows the roster on the real surface; docs and changelog.** Files:
  `scripts/lib/fake-engine.mjs`, `scripts/flows/replays-play-mvd2-integrated.mjs`,
  `docs/systems/replays-module.md`, `CHANGELOG.md`.
  - `fake-engine.mjs`: `setFakeRoster(page, players, pov)` — `page.evaluate` writes
    `globalThis.__q2lFakeEngine.state.players` and, when `pov` is given, `povClient`/`povName`
    (`-1`/`''` for nobody); the fake publishes it on its next frame. No change to `fake-engine.ts`.
  - Flow: after the cinema step add
    `step('the picker lists only the players the engine reports, as they join and leave')`: roster
    FlowPlayer (0), FlowRival (1) + `setFakeRoster` adds `FlowLate` (2) → open `replays-timeline-pov`,
    `replays-timeline-pov-2` visible; watch FlowRival (picker), then `setFakeRoster` to FlowPlayer and
    FlowLate with pov nobody → reopen: `replays-timeline-pov-1` absent, no item with
    `aria-checked="true"`, and `replays-live-info` no longer names FlowRival. Poll with the file's
    `poll`; update the header comment.
  - `replays-module.md` (Limitations, the `.mvd2` sentence): the roster is the players in the game —
    the MVD's active player slots — never its spectators; a watched player who spectates is replaced
    by the next player or none.
  - `CHANGELOG.md` `## Unreleased` / `### Fixed`: "- Demo playback: the MVD2 player picker lists only
    players in the game, no spectators."

## Model Hints

- D2 → deliverable-hard: new C in upstream's MVD client must use the loopback client's own MVD
  channel and the same slot numbering as `follow` and `pov_client`; a plausible wrong source
  (`cl.clientinfo`, `cl.frame` entities, a non-local channel) still passes the two-player case and the
  patch-text test, and only the real-demo lane catches it.

Review: → default

## Acceptance Tests

- AC1 → engine lane `scripts/engine/page/mvd2-control.js` (`npm run test:engine -- --only mvd2`) ›
  "the roster lists the players and none of the spectators", "set_pov on a spectator changes
  nothing"; unit `scripts/engine/bridge-patch.test.mjs` › "the MVD roster takes only the MVD's active
  player slots", "the active-player test skips the MVD dummy and empty slots"; e2e
  `scripts/flows/replays-play-mvd2-integrated.mjs` › "the picker lists only the players the engine
  reports, as they join and leave".
- AC2 → engine lane `scripts/engine/page/mvd2-control.js` › "a spectator who joins the game enters
  the roster", "a player who goes to spectate leaves the roster"; e2e
  `scripts/flows/replays-play-mvd2-integrated.mjs` › "the picker lists only the players the engine
  reports, as they join and leave".
- AC3 → engine lane `scripts/engine/page/mvd2-control.js` › "the watched player is never a
  spectator"; unit `src/renderer/src/modules/replays/integrated/integrated-player.test.ts` › "the
  engine following nobody is reported as no watched player"; unit
  `src/renderer/src/modules/replays/playback-store.test.ts` › "a watched player who leaves the roster
  leaves no checked player"; e2e `scripts/flows/replays-play-mvd2-integrated.mjs` › "the picker lists
  only the players the engine reports, as they join and leave".

## Done

Resumed in S51 with Docker and the shareware data in place. The engine's MVD roster and `q2l_set_pov` now take only the
MVD's active player slots (new patch 0020, `MVD_IsActivePlayer`); a new genuine MVD2 recording with spectators proves it on
the real engine; the `pov` event is nullable so a watched player who spectates leaves no stale check mark.

Change type: fix
Commit message: `379: MVD2 watch-player picker lists only players in the game (engine patch 0020); players-and-spectators.mvd2 recording`

Verification (narrow gate): typecheck, lint green; `vitest run --changed HEAD` 898 passed; `npm run test:engine -- --only mvd2` green
(roster `0,3,4 -> 0,2,3,4 -> 0,2,4`, pov 4) after `npm run engine:build`; `ui:flows --affected` slices: `replays-play-mvd2-integrated` green.
Red in the slices, none touching this change: `replays-zip-entries`, `replays-archive-readonly`, `replays-play-integrated` fail only at
the mandatory 7za step (`resources/bin/7za.exe` missing on this host, needs `npm run fetch:7za`, a download not done here; the
earlier "loading text never showed" failure of `replays-play-integrated` did not recur on re-run).
Review: PASS (clean agent, 1 cycle); nits fixed (quitter cfg time comment, header comment).
AC -> test: AC1 engine "roster lists the players and none of the spectators", "set_pov on a spectator changes nothing", bridge-patch tests, flow step; AC2 engine join/leave checks + flow step; AC3 engine "watched player is never a spectator", integrated-player and playback-store unit tests, flow step — all passed. No manual residue.

Decisions:

- Patch numbered 0020 (0018, 0019 existed); fallback `false` outside MVD builds.
- Engine-lane roster case starts its first check at 3.0 s because RecIdle enters at demo frames 5-15; RecLate joins at frame 123 and RecQuitter leaves at frame 281 (measured, README), not the 12 s / 24 s targets.
- RecSpec's "never has a player state" rests on `setu spectator 1` + server log, and is proven on playback by the roster never listing slot 1.
- The 7za-dependent flows are a host gap (no download without approval), not a regression.

tiers: D 4 / hard 1 · review default · cycles 1 · agents 7
