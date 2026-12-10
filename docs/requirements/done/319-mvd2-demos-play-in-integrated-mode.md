---
id: 319
title: MVD2 demos play in integrated mode
status: done # draft -> ready -> in-progress -> done
created: 2026-10-30
---

## Requirement

As a user I want to play MVD2 demos (multiview, e.g. from OpenTDM servers) in integrated mode
too, and switch the player there, so that I do not have to switch to engine mode for MVD2.

**Runs only on a go from [[311]]:** `spikes/311-mvd2-wasm/RESULT.md` must end with **Go**. On
**No-Go** this story is dropped and MVD2 stays in engine mode with the visible reason from
[[291]]. Its size (5 points) is re-estimated from that result.

Context:

- Capabilities per mode (`formats`) in [concept §9.2](../../concepts/integrated-demo-player.md),
  eligibility per mode in [concept §9.5](../../concepts/integrated-demo-player.md), the C bridge in
  [concept §9.3](../../concepts/integrated-demo-player.md), risk R7 in
  [concept §11](../../concepts/integrated-demo-player.md).
- Adopts the spike patches from `spikes/311-mvd2-wasm/patches/` into `engine/patches/`, in order.
- Existing seek abstraction: `src/shared/replays/demo-control.ts` (`demoSeekCommand` per
  `DemoFormat`); the native path stays unchanged. Existing engine-mode flow:
  `scripts/flows/replays-play-mvd2.mjs`.
- Constraints: `q2l_state_t` takes the MVD position from `MVD_GetDemoStatus` and the MVD pause
  state (per the spike result); the struct version goes up and `IntegratedPlayer` checks it. The
  launcher has no MVD2 roster today (`docs/systems/replays-module.md`, Limitations), so the POV
  list comes live from `cl.clientinfo[]` through the state struct (bounded, e.g. 32 names).
  `demoPlayEligibility` admits MVD2 in integrated mode once the engine artefact reports it
  (`ready.capabilities.formats`), not hard-coded.
- Not in scope: live GTV streams, network; roster detection for MVD2 in the index.
- The `CHANGELOG.md` change is folded into the integrated-mode entry ("… including MVD2 demos").
- Depends on: [[311]].

Expected manual residue: watching the fixture MVD2 (`q2dm1`, retail) integrated, switching player,
seeking.

## Acceptance Criteria

- [x] **AC1** — `npm run engine:build` exits 0 with the adopted MVD patches.
- [x] **AC2** — An MVD2 demo played in integrated mode plays in the canvas, and
      `capabilities.formats` contains `mvd2` (`npm run ui:flow -- replays-play-mvd2-integrated`,
      fake engine).
- [x] **AC3** — The earlier hint "MVD2 demos play in engine mode for now" no longer shows.
- [x] **AC4** — Pause, seek (±10 s, click seek) and speed act on a running MVD2 within the next
      frame.
- [x] **AC5** — Internally `mvdpause` / `mvdseek` run through the bridge (`q2l_set_paused` /
      `q2l_seek` recognise the format), never as a free console line from JS.
- [x] **AC6** — Choosing a player from the list makes the camera follow them, and the `pov`
      event reports name and `clientNum`.
- [x] **AC7** — `player-api.ts` has the command `{ kind: 'setPov'; clientNum: number }`
      (`npx vitest run src/shared/replays/player-api.test.ts`), and `setPov` reaches the bridge
      (`npx vitest run src/renderer/src/modules/replays/integrated/integrated-player.test.ts`).
- [x] **AC8** — In engine mode the POV capability is `false` and the control is visibly disabled
      with its reason.
- [x] **AC9** — Exporting an MVD2 meets the same golden-frame and A/V criteria as `.dm2` (engine
      lane with an MVD2 test demo on a shareware map; `npm run test:engine -- --only=mvd2`).
- [x] **AC10** — The web build opens no real sockets: the stub counts calls and expects 0 real
      opens.
- [x] **AC11** — Engine-mode MVD2 is unchanged (`npm run ui:flow -- replays-play-mvd2` green).
- [x] **AC12** — The Limitations section of `docs/systems/replays-module.md` is updated.

## Open Questions

None — the 311 spike (`spikes/311-mvd2-wasm/RESULT.md`) ended in **Go**, estimate 5 points; the
details below were decided in the sprint without the maintainer.

## Decisions (Sprint)

- **Patches keep the series numbering:** the spike's `0101`/`0102` are adopted as `0014`/`0015`
  and the new bridge work is `0016`, because `orderPatches` applies `NNNN-*.patch` in order after
  `0013` and the series has no gap convention.
- **`0015` drops the `q2l_net_server` toggle:** the web build never opens server sockets, because
  the toggle only served the spike's probe and a production path that can open sockets defeats AC10.
- **The socket counters live in the state struct** (`net_stub_calls`, `net_real_opens`), because the
  struct is already how the host reads engine facts and a second export would be one more contract.
- **State struct v2 is appended after `error`, never reordered,** so every v1 offset (and the
  `.dm2` path reading them) stays valid while `version` goes to 2.
- **The formats come from the artefact, checked once at load:** `INTEGRATED_CAPABILITIES.formats`
  declares `['dm2','mvd2']`, the engine reports a `formats` bitmask in struct v2, and
  `IntegratedPlayer` refuses an artefact whose `version` or `formats` does not cover the declared
  set (`replays.integrated.error.engineOutdated`) — eligibility runs in the list before any engine
  instance exists, so it can only read the declared capability.
- **Eligibility keeps a format check, not a format literal:** `integratedEligibility` refuses a
  format outside `integratedFormats` (default `INTEGRATED_CAPABILITIES.formats`) with the generic
  `replays.player.unavailable.formatIntegrated`, so a format the engine lacks still refuses visibly
  and `mvd2Integrated` disappears.
- **POV is a capability (`pov`), `false` in engine and R1Q2 mode:** engine mode has no live roster
  channel, and the timeline's existing "visible reason" pattern needs a feature key to hang on.
- **The POV picker is a `Menu` next to the HUD menu, disabled with a reason for a `.dm2`**
  (`replays.player.unavailable.povNeedsMvd2`), because CLAUDE.md never hides a control silently.
- **AC4's "within the next frame" means:** the command reaches the bridge in the same call and the
  struct reports `paused` / `seeking` on the next published frame; an MVD seek's position settles
  within 10 frames, because the spike measured settling over several steps, not one.
- **Percent seek on MVD runs `mvdseek` with `%` only if upstream `MVD_Seek_f` accepts it,**
  otherwise the bridge refuses it with a warning — MVD2 rows have an indexed duration, so the
  timeline's click seek sends absolute ms and never needs percent.
- **The POV list excludes the watcher's own slot** (the `[MVDSPEC]` dummy the spike's `chase` hit),
  because following a spectator shows nothing.
- **The engine lane records its own two-player MVD2 on shareware `demo1`:** the retail `q2dm1`
  fixture cannot run in the lane (R13), and POV switching and its name can only be proven with two
  real players.
- **AC9's A/V criterion for MVD2 is the per-step audio frame count of `audio-capture`,** not the
  onset-based `av-sync` case: that case reads protocol-34 frame bodies (`dm2-sounds.ts`), has no MVD2
  parser, and is itself opt-in while red.
- **No mask, no tolerance for the MVD2 golden:** the spike's nondeterministic region must be traced
  to its source and fixed (patch or capture setup); if it cannot be, D7 stops and reports AC9 as the
  blocker, because a masked golden is exactly the rigged pass this lane exists to prevent.
- **AC8's engine-mode check is a step in the existing `replays-play-mvd2` flow,** not a new flow,
  because that flow already reaches engine-mode MVD2 playback and every new flow costs every full run.

## Plan

Estimate: 5 points (spike 311). Order is the deliverable order; D6 can run in parallel with D2–D5.

1. **D1 (hard)** engine: adopt spike patches as `0014`/`0015` (toggle removed, counters), new
   `0016` — MVD-aware `q2l_set_paused`/`q2l_seek`, `q2l_set_pov`, struct v2 (formats, mvd flag,
   socket counters, bounded player list), POV name from the followed slot; layout JSON v2; static
   patch tests; `npm run engine:build` green → AC1, AC5, AC10 (static).
2. **D2** shared contract: `pov` capability + reason key, integrated formats `['dm2','mvd2']`,
   `players` event and `PlayerView.players` → AC7 (schema), AC8 (capability), AC2 (declared).
3. **D3** renderer adapter: `engine-state` v2, version/formats check, `setPov` → `_q2l_set_pov`,
   `players` events; fake engine v2 with a two-player MVD roster → AC5–AC7.
4. **D4** eligibility: format check against capabilities, main stops refusing MVD2 → AC3.
5. **D5** UI: `PovMenu` in the timeline strip with visible reasons → AC6, AC8.
6. **D6** engine lane data: record a two-player MVD2 on shareware `demo1` with native Q2PRO.
7. **D7** engine lane case `mvd2`: golden two-run + golden file, audio counts, pause/seek/follow,
   socket counters; trace and fix the nondeterminism → AC4, AC6, AC9, AC10.
8. **D8** flows + docs: new `replays-play-mvd2-integrated` flow, POV step in `replays-play-mvd2`,
   `replays-module.md` Limitations, concept §9.2/§9.3/§9.5/§17.6, CHANGELOG fold → AC2–AC4, AC6,
   AC8, AC11, AC12.

## Deliverables

- **D1 — The web engine plays, controls and reports MVD2 demos.** Files:
  `engine/patches/0014-web-q2l-state-reports-mvd-demo-playback.patch`,
  `engine/patches/0015-web-no-server-sockets-loopback-only.patch`,
  `engine/patches/0016-web-q2l-bridge-mvd-control-and-players.patch` (new),
  `engine/q2l_state_layout.json`, `scripts/engine/bridge-patch.test.mjs`.
  - Start from `spikes/311-mvd2-wasm/patches/0101-…` and `0102-…` (read `spikes/311-mvd2-wasm/RESULT.md`
    first). `0014` = `0101` unchanged in substance. `0015` = `0102` without the `q2l_net_server`
    cvar: under `__EMSCRIPTEN__`, `NET_Config(NET_SERVER)` never calls `NET_OpenServer`/`6`, and
    counts its own calls (`q2l_net_stub_calls`); `NET_OpenServer` and `NET_OpenServer6` count every
    real open under `__EMSCRIPTEN__` (`q2l_net_real_opens`), so any other path that opens one shows.
  - `0016` extends `src/unix/q2l_bridge.c` from `engine/patches/0011-…` (read it: queue/armed seek,
    `q2l_write_state`, `_Static_assert`s, `EXPORTED_FUNCTIONS` in `meson.build`):
    - Struct v2, `version = 2`, appended after `error` (offset 404) — v1 offsets unchanged:
      `uint32_t formats` (bit0 dm2, bit1 mvd2 when `USE_MVD_CLIENT`), `int32_t mvd` (1 while an MVD
      demo is the one playing, i.e. the `0014` condition), `uint32_t net_stub_calls`,
      `uint32_t net_real_opens`, `int32_t player_count`, `q2l_player_t players[32]` with
      `{ int32_t client_num; char name[32]; }`. A `_Static_assert` per new offset and the size.
    - Players: `cl.clientinfo[i]` with a non-empty name, `i < MAX_CLIENTS`, client-number order,
      at most 32, excluding the watcher's own slot (the `[MVDSPEC]` dummy). Only filled while `mvd`.
    - `pov_name` while `mvd`: the followed slot's name — the spike saw it stay stale after
      `follow 2` (hypothesis: wrong index source); find the real source (MVD target vs.
      `cl.frame.clientNum`) and fix it.
    - `q2l_set_paused`: while `mvd`, runs `mvdpause` only when the requested state differs from
      `MVD_GetDemoStatus`'s paused (it toggles); `.dm2` path unchanged.
    - `q2l_seek`: while `mvd`, the same queued request runs `mvdseek` instead of `seek` — **seconds**,
      relative with a sign (`mvdseek +30`), absolute without; percent only if upstream
      `MVD_Seek_f` accepts `%`, else `Com_WPrintf` and drop. `.dm2` path unchanged.
    - New `EMSCRIPTEN_KEEPALIVE void q2l_set_pov(int client_num)`: only while `mvd`, only a slot
      in the player list; builds `follow %d` in C and forwards it to the MVD server
      (`CL_ClientCommand`/forward, as the console `follow` did in the spike). Add `_q2l_set_pov` to
      `EXPORTED_FUNCTIONS`.
  - `engine/q2l_state_layout.json`: `version` 2, new fields and `size`.
  - Tests in `scripts/engine/bridge-patch.test.mjs` (extend the existing `describe`, read its
    helpers): the existing layout-vs-static-assert test covers v2; add "MVD pause and seek run
    inside the bridge, never as host console text" (added lines of `0016` build `mvdpause`/`mvdseek`
    only in C), "the POV follow command is built from a client number" (`follow %d`, no `char*`
    argument to `q2l_set_pov`), "the web build never opens a server socket" (`0015` has no
    `q2l_net_server`, its `__EMSCRIPTEN__` branch calls no `NET_OpenServer`).
  - Check: `npm run engine:build` exits 0 (Docker; never concurrently with another engine build).
- **D2 — The player contract knows POV and MVD2.** Files: `src/shared/replays/player-api.ts`,
  `src/shared/replays/player-api.test.ts`, `src/renderer/src/modules/replays/locale/en.json`,
  `src/renderer/src/i18n/__snapshots__/en.bundle.json`.
  - `playerCapabilitiesSchema` gets `pov: z.boolean()`; `ENGINE_MODE_CAPABILITIES.pov` and
    `R1Q2_CAPABILITIES.pov` `false`, `INTEGRATED_CAPABILITIES.pov` `true` and its `formats`
    `['dm2','mvd2']`. `PlayerFeature`/`PLAYER_FEATURES` gain `'pov'`, `UNAVAILABLE_REASON_KEYS.pov`
    = `'replays.player.unavailable.povEngineMode'` ("Choosing a player needs integrated mode.").
  - `playerEventSchema` gains `{ kind: 'players'; players: PovInfo[] }` (`.max(32)`);
    `PlayerView.players: PovInfo[]` (initial `[]`, set by `players`, reset by `loaded`).
  - Locale: `povEngineMode` and `povNeedsMvd2` ("Only MVD2 demos carry other players' views.")
    under `replays.player.unavailable`; update the bundle snapshot. Fix every compile error the new
    capability field causes in literal capability objects (tests and fakes), nothing else.
  - Tests in `player-api.test.ts`: "setPov takes a non-negative client number" (accepts 3, refuses
    -1 and 1.5), "integrated mode declares mvd2 among its formats", "engine mode cannot choose the
    point of view" (`unavailableReason(ENGINE_MODE_CAPABILITIES, 'pov')` is the key, R1Q2 too),
    "a players event replaces the roster in the view".
- **D3 — The integrated player reads struct v2 and follows a chosen player.** Files:
  `src/renderer/src/modules/replays/integrated/engine-state.ts` (+ `.test.ts`),
  `engine-module.ts`, `integrated-player.ts` (+ `.test.ts`), `fake-engine.ts` (+ `.test.ts`),
  `src/renderer/src/modules/replays/locale/en.json`.
  - `engine-state.ts`: `STATE_VERSION = 2`, `STATE_LAYOUT` mirrors `engine/q2l_state_layout.json`
    v2 (the existing drift test must stay green), `EngineState` gains `formats`, `mvd`,
    `netStubCalls`, `netRealOpens`, `players: PovInfo[]` (`player_count` bounded to 32).
  - `engine-module.ts`: `RawEngineModule._q2l_set_pov: (clientNum: number) => void`.
  - `integrated-player.ts`: in `onPlaying`, a struct whose `version !== STATE_VERSION` or whose
    `formats` lacks a format in `INTEGRATED_CAPABILITIES.formats` emits
    `{ kind: 'error', key: 'replays.integrated.error.engineOutdated' }` (locale: "The built-in engine
    is out of date. Rebuild or reinstall the launcher.") and does not start. `setPov`: `snapshot.mvd
=== 0` → `fail(POV_NEEDS_MVD2)`, unknown client → `fail(INVALID_COMMAND)`, else
    `mod._q2l_set_pov(clientNum)`. `diff` emits `players` when the roster changes (and once on
    `loaded` when non-empty); `pov` stays as today. Seek/pause code is unchanged — the bridge
    recognises the format.
  - `fake-engine.ts`: writes struct v2 (`version` 2, `formats` 3); a demo whose name ends in
    `.mvd2` sets `mvd` 1 and a roster `[{0,'FlowPlayer'},{1,'FlowRival'}]`; `_q2l_set_pov(n)` moves
    `povClient`/`povName` to that player on the next frame and counts calls on
    `globalThis.__q2lFakeEngine` (mirror its existing counters).
  - Tests: `integrated-player.test.ts` › "setPov reaches the bridge as a client number",
    "choosing a player reports the new point of view", "setPov on a dm2 is refused",
    "an engine built without MVD2 or an older struct is refused at load"; `engine-state.test.ts` ›
    "the player list is read and bounded to 32"; `fake-engine.test.ts` › "an MVD2 demo has a roster
    and follows a chosen player".
- **D4 — MVD2 is eligible in integrated mode.** Files: `src/shared/replays/demo-play.ts`
  (+ `.test.ts`), `src/main/modules/replays/integrated-session.ts` (+ `.test.ts`),
  `src/renderer/src/modules/replays/useDemoPlay.test.ts`,
  `src/renderer/src/modules/replays/locale/en.json`, `src/renderer/src/i18n/__snapshots__/en.bundle.json`.
  - `DemoPlayInput.integratedFormats?: readonly DemoFormat[]` (default
    `INTEGRATED_CAPABILITIES.formats` from `./player-api`); `integratedEligibility` refuses
    `!formats.includes(demo.format)` with `'replays.player.unavailable.formatIntegrated'` ("This demo
    format plays in engine mode.") in place of the `mvd2` literal; drop `mvd2Integrated` from the
    reason union and the locale.
  - `integrated-session.ts` (main): remove the `MVD2` refusal (l.~315) so `.mvd2`/`.mvd2.gz` rows
    are served like `.dm2`.
  - Tests: `demo-play.test.ts` › "an MVD2 demo is eligible in integrated mode", "a format the
    integrated engine lacks is refused with its reason" (pass `integratedFormats: ['dm2']`);
    `integrated-session.test.ts` › "an MVD2 demo is served to the integrated engine" (replace the
    refusal test); `useDemoPlay.test.ts` › "an MVD2 demo in integrated mode shows no reason"
    (replaces the line-276 assertion).
- **D5 — The timeline offers a player picker.** Files:
  `src/renderer/src/modules/replays/components/PovMenu.tsx` (new, + `PovMenu.test.tsx`),
  `src/renderer/src/modules/replays/components/DemoTimeline.tsx`,
  `src/renderer/src/modules/replays/locale/en.json`.
  - Design system (`docs/design/README.md`): archetype the timeline strip (DS-A2 `replays-timeline`),
    reference `HudMenu.tsx` — mirror it: `IconButton` trigger (lucide `Eye`), `Menu` from
    `components/ui/Menu` with one checked item per player (`checked` = current POV), focusable when
    unavailable, never opens then, `aria-describedby` the reason line. Unavailable reasons use the
    existing `UnavailableHint` in `DemoTimeline.tsx` (`testId="replays-timeline-pov-reason"`),
    like `replays-timeline-export-reason`. No own styling for controls.
  - Available = `capabilities.pov && playerView.players.length > 0`. Reason: `!capabilities.pov` →
    `unavailableReason(capabilities,'pov')`; else no players → `replays.player.unavailable.povNeedsMvd2`.
    Select → `player.send({ kind: 'setPov', clientNum })`; a refusal → `toastOutcomeError` as
    `HudMenu` does. Test ids: `replays-timeline-pov`, items `replays-timeline-pov-<clientNum>`.
    Label `replays.player.pov.label` ("Watch player").
  - Tests in `PovMenu.test.tsx`: "choosing a player sends setPov with its client number", "an
    unavailable picker stays focusable and shows its reason" (engine-mode capabilities and the
    empty-roster case).
- **D6 — A two-player MVD2 test demo on shareware data.** Files:
  `tests/engine/demos/two-players.mvd2` (new), `tests/engine/demos/record-two-players-*.cfg`,
  `tests/engine/demos/README.md`, `tests/engine/demos/test-demos.test.ts`.
  - Mirror `record-move-fire.cfg` and the README's "How it was recorded": native Q2PRO
    (`C:/Games/Q2Pro` as `libdir` only, never its paks), basedir = the `npm run engine:data` cache,
    scratch homedir. A local server on `demo1`, `deathmatch 1`, `sv_mvd_enable 1`, `mvdrecord` for
    ~30 s with two scripted clients named `RecMover` (moves and fires) and `RecIdle` (stands).
  - README: a section for `two-players.mvd2` (map, length, players and their client numbers, the
    commands). `test-demos.test.ts` reads its header like the others (extend only if it filters on
    `.dm2`).
- **D7 — The engine lane plays the MVD2 like a `.dm2`.** Files: `scripts/engine/test-engine.mjs`,
  `scripts/engine/golden.mjs` (+ `golden.test.mjs`), a page main under `scripts/engine/page/` if the
  case needs one (mirror `audio-capture-main.mjs`), `tests/engine/golden/two-players.swiftshader.json`,
  and an engine patch `engine/patches/0017-*.patch` only if the nondeterminism source is in the engine.
  - New case `mvd2` (`MVD2_CASE`, accepted by `--only mvd2` / `--only=mvd2`): plays
    `tests/engine/demos/two-players.mvd2` with `GOLDEN_SETUP` and `HASH_EVERY` through the same hash
    and `evaluate` path as every `.dm2` (no new compare code); two runs equal **and** equal to the
    golden; the `audio-capture` per-step frame count holds; after the run `net_stub_calls >= 1` and
    `net_real_opens === 0`; `_q2l_set_paused(1)` → struct `paused` 1 on the next frame and
    `position_ms` constant over 30 frames; `_q2l_seek(0, 10000)` → `seeking` on the next frame and
    `position_ms` +10 s ±100 ms within 10 frames, `-10000` back; `_q2l_set_speed(2)` doubles the
    advance; `_q2l_set_pov(<RecIdle>)` → `pov_client` and `pov_name` become `RecIdle`'s. Keep the
    two-play `.dm2` default run as is; the `mvd2` demo is excluded from the default golden loop
    unless the case runs (`--only`), or included — pick one and say it in the header comment.
  - **Determinism:** the spike measured frame 0 differing in a box top-left of the picture
    (`spikes/311-mvd2-wasm/RESULT.md`, `results/report.json` `firstFrameDiff`; hypothesis: text
    driven by real time — console notify lines or an MVD overlay). Find the source and remove it at
    the source (capture setup in the case, or a `0017` engine patch). **No mask, no tolerance, no
    skipped frames.** If the source is not found, stop and report AC9 as the story's blocker.
  - `golden.test.mjs` › "the mvd2 case hashes with the golden setup like every demo" (parseArgs
    accepts it; it uses `GOLDEN_SETUP`/`HASH_EVERY`). Record the golden with `--update`, reason in the
    commit message.
- **D8 — Flows and docs.** Files: `scripts/flows/replays-play-mvd2-integrated.mjs` (new),
  `scripts/flows/replays-play-mvd2.mjs`, `scripts/lib/fixture.mjs` (only if the MVD2 fixture needs
  an integrated variant), `docs/systems/replays-module.md`,
  `docs/concepts/integrated-demo-player.md`, `CHANGELOG.md`.
  - New flow (mirror `replays-play-integrated.mjs` for the integrated setup and fake engine helpers
    in `scripts/lib/fake-engine.mjs`, `replays-play-mvd2.mjs` for the MVD2 fixture
    `writeReplaysPlayMvd2Fixture`): integrated mode, select the `.mvd2`, no
    `MVD2 demos play in engine mode` text anywhere, Play → `replays-engine-canvas` visible; pause,
    `±10 s` and click seek, speed act (timeline state and fake counters change); open
    `replays-timeline-pov`, choose `replays-timeline-pov-1` → the watched player shows `FlowRival`.
  - `replays-play-mvd2.mjs`: one added step while the engine-mode demo plays —
    `replays-timeline-pov` is disabled-looking (`aria-disabled`/no menu) and
    `replays-timeline-pov-reason` shows "Choosing a player needs integrated mode." Nothing else
    changes; the flow stays green.
  - `replays-module.md` Limitations: replace "`.mvd2` does not play in integrated mode yet (story
    319)" with what holds now (MVD2 plays integrated with pause, seek, speed and a player picker;
    the roster is live from the engine, the index still has none; no GTV streams). Concept: §9.2
    formats `dm2, mvd2`, §9.3 `q2l_set_pov` + struct v2, §9.5 eligibility sentence, §17 point 6
    resolved (Go, story 319).
  - `CHANGELOG.md`: fold into the existing "Demos can play inside the launcher…" entry
    ("…, including MVD2 demos with a player picker"); no new line.

## Model Hints

- D1 → deliverable-hard: the bridge spans the MVD server and the loopback client in one process —
  a pause/seek branch keyed on the wrong condition silently breaks the `.dm2` control path every
  integrated test relies on, and the stale POV name has an unverified cause.
- Review: → default

## Acceptance Tests

- AC1 → engine build `npm run engine:build` exits 0 with `0014`–`0016` (D1); unit
  `scripts/engine/bridge-patch.test.mjs` › "the state layout file matches the C static asserts" (D1)
- AC2 → e2e `scripts/flows/replays-play-mvd2-integrated.mjs` › `replays-play-mvd2-integrated` (D8);
  unit `src/shared/replays/player-api.test.ts` › "integrated mode declares mvd2 among its formats" (D2)
- AC3 → e2e `replays-play-mvd2-integrated` (no hint text) (D8); unit
  `src/shared/replays/demo-play.test.ts` › "an MVD2 demo is eligible in integrated mode",
  `src/renderer/src/modules/replays/useDemoPlay.test.ts` › "an MVD2 demo in integrated mode shows no reason" (D4)
- AC4 → e2e `replays-play-mvd2-integrated` (pause, seek, speed steps) (D8); engine
  `npm run test:engine -- --only=mvd2` (next-frame pause/seek, settle within 10 frames) (D7)
- AC5 → unit `scripts/engine/bridge-patch.test.mjs` › "MVD pause and seek run inside the bridge,
  never as host console text" (D1)
- AC6 → e2e `replays-play-mvd2-integrated` (choose `FlowRival`) (D8); unit
  `src/renderer/src/modules/replays/integrated/integrated-player.test.ts` › "choosing a player
  reports the new point of view" (D3); engine `--only=mvd2` (`pov_name` = `RecIdle`) (D7)
- AC7 → unit `src/shared/replays/player-api.test.ts` › "setPov takes a non-negative client number"
  (D2); `src/renderer/src/modules/replays/integrated/integrated-player.test.ts` › "setPov reaches the
  bridge as a client number" (D3)
- AC8 → unit `src/shared/replays/player-api.test.ts` › "engine mode cannot choose the point of view"
  (D2); component `src/renderer/src/modules/replays/components/PovMenu.test.tsx` › "an unavailable
  picker stays focusable and shows its reason" (D5); e2e `scripts/flows/replays-play-mvd2.mjs` ›
  `replays-play-mvd2` (POV reason step) (D8)
- AC9 → engine `npm run test:engine -- --only=mvd2` (two runs equal, golden equal, audio frame
  counts) (D7); unit `scripts/engine/golden.test.mjs` › "the mvd2 case hashes with the golden setup
  like every demo" (D7)
- AC10 → engine `npm run test:engine -- --only=mvd2` (`net_stub_calls >= 1`, `net_real_opens === 0`)
  (D7); unit `scripts/engine/bridge-patch.test.mjs` › "the web build never opens a server socket" (D1)
- AC11 → e2e `scripts/flows/replays-play-mvd2.mjs` › `replays-play-mvd2` (existing, stays green) (D8)
- AC12 → docs criterion, no behaviour to test: `npm run check:docs` (links) plus the sprint
  review's systems-doc check on D8's diff of `docs/systems/replays-module.md`.
- Manual residue: watching the retail fixture `PFAU_20221127-053327_q2dm1.mvd2` integrated,
  switching player and seeking — needs retail `q2dm1` data, which the lane may not hold (R13).

## Done

MVD2 demos now play in integrated mode: engine patches 0014-0016 (MVD-aware pause/seek, `q2l_set_pov`, struct v2 with formats, roster and socket counters, no server sockets), the contract and adapter read v2 and refuse an outdated engine, eligibility checks the engine's formats, and the timeline has a player picker (disabled with a visible reason in engine mode). The engine lane has a two-player MVD2 on shareware `demo1` and an `--only mvd2` case.

Change type: feat

Commit message: `319: MVD2 demos play in integrated mode — patches 0014-0016, struct v2, setPov + PovMenu, mvd2 engine-lane case and golden (recorded with --update from two equal plays; the replay starts from a disconnected client)`

Verification (narrow gate): build, lint, typecheck, `vitest --changed HEAD` (2018 tests), design-scan, `check:docs`, `vitest run scripts/engine` green; `npm run engine:build` green (D1); `test:engine -- --only=mvd2` green (golden 59/59, self-check 59/59, audio 300/300, stub calls 1, real opens 0, pause/seek/speed/POV checks). The `ui:flows --affected` slices exceeded the agent call limit (INCONCLUSIVE), so the named flows were run singly: `replays-play-mvd2-integrated`, `replays-play-mvd2`, `replays-play-integrated` all OK. Review: default tier, 1 cycle, findings fixed (stale comments, TD-110 closed, systems doc). Full gate pending.
AC -> test: AC1 bridge-patch layout test + engine:build; AC2/AC3/AC4/AC6/AC8/AC11 flows + units as mapped; AC5, AC10 bridge-patch tests; AC7 player-api/integrated-player tests; AC9 golden.test + `--only=mvd2`; AC12 check:docs. Manual residue: retail `q2dm1` fixture watch (R13).

Decisions: the nondeterminism source (second play inherited the MVD channel, a client stuck in the MVD waiting room) was fixed in the capture page (`disconnect` + 3 steps before the replay, `mvd_default_map demo1`) with no mask, tolerance or skipped frame; speed check runs through `_q2l_frame` (`q2l_step` ignores timescale) with +-200 ms; `pov_client` is -1 while an MVD demo follows nobody; percent seek runs `mvdseek N%` (upstream accepts it); `Menu` items gained an optional `testId`; `spikes/281-engine-build/RESULT.md` patch count updated (docs test pins it); demo fixture helper gained `format: 'dm2'`. Known: the POV reason reads "Only MVD2 demos..." for an MVD2 before its roster arrives; the picker is not shown in fullscreen.

tiers: D 8 / hard 1 · review default · cycles 1 · agents 10
