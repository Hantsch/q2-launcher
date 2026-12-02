---
id: 292
title: One player API for both playback modes
status: done # draft -> ready -> in-progress -> done
created: 2026-10-30
---

## Requirement

As the launcher's developer I want the demo player's commands, events and capabilities as one
transport-independent, validated contract, so that the UI, the integrated adapter and the native
adapter speak the same language, and new transports (worker, IPC) stay possible without UI
changes.

Context:

- [concept §9.1](../concepts/integrated-demo-player.md) (API types), [concept §9.2](../concepts/integrated-demo-player.md) (capabilities per mode).
- Reused, not duplicated: `src/shared/replays/timeline.ts` (`SPEED_STEPS`, `JUMP_STEP_S`,
  `PAGE_STEP_S`, `reducePlaybackView`, `PlaybackView`, `formatPlaybackPosition`),
  `src/shared/replays/demo-control.ts` (`SeekTarget` in seconds, `demoSeekCommand` — the native
  adapter rounds to seconds through it), `src/shared/replays/console-line.ts` (free console line
  check, reused via `.refine`). `PlayerMode` from [[287]] (`src/shared/replays/player-mode.ts`).
- `checkLine` lives in main today (`playback-channel/protocol.ts`); the renderer-side adapter needs
  the same rule, so it comes to `src/shared/` if `console-line.ts` does not already cover it.
- `src/shared` stays pure (no node, DOM, electron; `src/architecture.test.ts`). `reducePlayerView`
  sits next to `reducePlaybackView`; the old reducer is removed only in [[297]] once it has no
  caller. No transport runtime code here.
- Not in scope: adapters ([[296]], [[295]]), UI changes ([[297]]), export types ([[302]]).
- Depends on: —

## Acceptance Criteria

- [x] **AC1** — `src/shared/replays/player-api.ts` exports types and zod schemas for
      `PlayerCommand`, `PlayerEvent`, `PlayerCapabilities`, `HudOptions`, `PovInfo`, `HudStats`,
      the ms-based `SeekTarget` and the `DemoPlayer` interface as in concept §9.1.
- [x] **AC2** — `PlayerMode` is re-exported from `player-mode.ts`, not redefined.
- [x] **AC3** — `playerCommandSchema` rejects a speed outside `SPEED_STEPS`, `step` with 2, a
      negative absolute position, a percent above 100 and a console line with control characters,
      and accepts valid commands (table test).
- [x] **AC4** — `reducePlayerView(prev, event)` folds a sequence of `PlayerEvent`s into a
      `PlayerView` with `positionMs`, `durationMs`, `paused`, `seeking`, `ended`, `speed`, `map`,
      `pov` and `error`.
- [x] **AC5** — `paused` in the view comes from `paused` events; the still-position inference
      applies only when an adapter reports no pause state.
- [x] **AC6** — `ENGINE_MODE_CAPABILITIES`, `R1Q2_CAPABILITIES` and `INTEGRATED_CAPABILITIES`
      match the table in concept §9.2 (snapshot test).
- [x] **AC7** — `unavailableReason(capabilities, feature)` returns an i18n key
      `replays.player.unavailable.<feature><Mode>` for a missing feature, and every such key exists
      in `src/renderer/src/modules/replays/locale/en.json` (test compares the key list).
- [x] **AC8** — `player-api.ts` imports no node, DOM or electron module (`src/architecture.test.ts`
      green); `npm run typecheck` and `npm run lint` are green.

## Open Questions

## Decisions (Sprint)

- **`checkLine` moves to `src/shared/replays/console-line.ts`**, unchanged (same
  `replays.playback.error.invalidCommand` key); `consoleLineSchema` is a different, stricter rule
  (the user's console field), so it does not "already cover" the channel guard — and [[296]] AC7
  relies on `checkLine` from shared.
- **The `console` command's `line` is checked with `validateConsoleLine(...).ok` via `.refine`**
  (not `consoleLineSchema`, whose `.transform` would split the schema's input and output types);
  this is today's authority for a user line (`playback-console.ts`), printable ASCII, one line, ≤255.
- **The ms `SeekTarget` keeps its name** (AC1, concept §9.1) next to the seconds-based one in
  `demo-control.ts`; the native adapter imports one of them under an alias.
- **`setSpeed.value` is a literal union derived from `SPEED_STEPS`** (typed
  `(typeof SPEED_STEPS)[number]`), so a new speed step needs no second edit.
- **`setVolume` reuses `replaysPlaybackVolumeSchema`'s fields** (int 0–100 + muted) instead of a new
  rule, so both modes accept the same volume.
- **Remaining numeric bounds:** `relative.ms` is a finite integer, `absolute.ms` and `startAtMs` are
  integers ≥ 0, `percent` is 0–100 (fractions allowed), `setPov.clientNum` an integer ≥ 0, `load` ids
  are non-empty strings (as in `ipc-schemas.ts`), every object is a `z.strictObject` like
  `timelineActionSchema`; `setHud.options` is a strict partial of `HudOptions`.
- **`PlayerCapabilities` stays exactly as in §9.1** (no `pause`/`console` field): §9.2 has
  seek/speed/pause as one row, so pause, console and position availability follow `seek` — the
  doc comment on the interface says so for [[297]].
- **`ENGINE_MODE_CAPABILITIES` is the Q2PRO column**; `R1Q2_CAPABILITIES` is all false with
  `formats: ['dm2']`; `INTEGRATED_CAPABILITIES` is all true with `formats: ['dm2']` (MVD2 after
  [[319]]) — consistent with [[295]] AC7/AC8 and [[296]] AC8.
- **The `<Mode>` in an unavailable key names the mode that lacks the feature, fixed per feature:**
  `step`/`export` → `…EngineMode` (also true for R1Q2: only integrated has them), `seek`/`speed`/
  `volume`/`hud` → `…R1q2` (only R1Q2 lacks them); so `unavailableReason` needs no mode inference
  and returns `null` for a present feature.
- **This story adds all six keys to `en.json`** (`stepEngineMode`, `exportEngineMode`, `seekR1q2`,
  `speedR1q2`, `volumeR1q2`, `hudR1q2`), because AC7's test needs them; [[295]] AC13 is then
  already met.
- **`reducePlayerView` lives in `player-api.ts`, not `timeline.ts`**: `player-api.ts` imports
  `SPEED_STEPS` from `timeline.ts`, so the reducer in `timeline.ts` would create an import cycle;
  same folder satisfies "next to". `timeline.ts` exports `STILL_SAMPLES_FOR_PAUSE` for reuse.
- **View semantics:** `ended` is set by `finished` and by `ended`, cleared by `loaded` and by
  `seeking { active: true }` (a seek back from the last frame plays again); `durationMs` keeps the
  last positive value, a `null` never wipes it; `error` is cleared by `loaded`; `hud`, `ready` and
  `loading` do not change the view (not in AC4's field list).
- **AC6 is a hand-written expected table, not a file snapshot**: a regenerated snapshot would only
  mirror the code, the table is copied from §9.2.
- **No changelog entry**: nothing user-visible changes (internal contract).

## Plan

1. **D1 — `checkLine` to shared.** Move the function and its tests from
   `src/main/modules/replays/playback-channel/protocol.ts` to `src/shared/replays/console-line.ts`;
   main's two channels import it from `@shared/replays/console-line`. Behaviour unchanged.
2. **D2 — the contract.** New `src/shared/replays/player-api.ts`: zod schemas + inferred types for
   commands, events, HUD options, POV, HUD stats, seek target, capabilities; the `DemoPlayer`
   interface; re-export of `PlayerMode`/`playerModeSchema`; the three capability constants;
   `PlayerFeature` + `unavailableReason`; six new locale keys; replays systems doc lists the file.
3. **D3 — the view reducer.** `PlayerView` + `reducePlayerView(prev, event)` in `player-api.ts`,
   reusing `STILL_SAMPLES_FOR_PAUSE` (exported from `timeline.ts`).

Order D1 → D2 → D3 (D2 uses `validateConsoleLine`; D3 extends D2's file). No caller exists yet —
adapters are [[295]]/[[296]], UI is [[297]]. Purity is enforced by the existing
`src/architecture.test.ts` (shared imports no node/electron/renderer).

## Deliverables

- **D1 — `checkLine` lives in shared.** Move `checkLine(line: string): Outcome<void>` (non-empty,
  no char < 0x20 or 0x7f, else `fail('replays.playback.error.invalidCommand')`) with its doc comment
  verbatim from `src/main/modules/replays/playback-channel/protocol.ts` into
  `src/shared/replays/console-line.ts` (import `fail`, `ok`, `Outcome` from `@shared/types` — check
  how other shared files import them, e.g. relative `../types`). Delete it from `protocol.ts`;
  `linux-channel.ts` and `windows-channel.ts` (same folder) import it from
  `@shared/replays/console-line`. Move the `describe('checkLine', …)` block from
  `protocol.test.ts` to `src/shared/replays/console-line.test.ts` unchanged. No re-export from
  `protocol.ts`. Acceptance: `npx vitest run src/shared/replays/console-line.test.ts
  src/main/modules/replays/playback-channel` green, `npm run typecheck` green.

- **D2 — `player-api.ts`: commands, events, capabilities, reasons.** New file
  `src/shared/replays/player-api.ts` (pure: zod and other `src/shared` imports only), types and
  names exactly as concept §9.1 (`docs/concepts/integrated-demo-player.md` lines 491–566):
  - `export { PlayerMode, playerModeSchema } from './player-mode'` (named re-export, no
    `export *`; never redefine the union).
  - Schemas, each with `type X = z.infer<typeof xSchema>`: `seekTargetSchema` (ms; relative ms
    finite int, absolute ms int ≥ 0, percent 0–100), `hudOptionsSchema` (`draw2d` 0|1|2, booleans),
    `povInfoSchema` (`clientNum` int ≥ 0, `name`), `hudStatsSchema` (four numbers),
    `playerCapabilitiesSchema` (`formats` array of `demoFormatSchema` from
    `src/shared/modules/replays.ts`), `playerCommandSchema` and `playerEventSchema` as
    `z.discriminatedUnion('kind', [...])` of `z.strictObject`s. Command rules: `setSpeed.value` a
    literal union built from `SPEED_STEPS` (`src/shared/replays/timeline.ts`), `step.frames` 1|-1,
    `setVolume` = fields of `replaysPlaybackVolumeSchema` (`src/shared/modules/replays.ts`),
    `setHud.options` = `hudOptionsSchema.partial()` strict, `load` ids `z.string().min(1)` and
    `startAtMs` optional int ≥ 0, `setPov.clientNum` int ≥ 0, `console.line` =
    `z.string().refine((l) => validateConsoleLine(l).ok)` (`console-line.ts`). Event `error`:
    `key` non-empty string, `params` optional `Record<string, string>`.
  - `interface DemoPlayer` as §9.1 (`send` returns `Outcome<void>` from `@shared/types`).
  - Doc comment on `PlayerCapabilities`: pause, console and position follow `seek` (§9.2 row).
  - `ENGINE_MODE_CAPABILITIES` (seek/speed/volume/hud true, step/export false, formats
    `['dm2','mvd2']`), `R1Q2_CAPABILITIES` (all false, `['dm2']`), `INTEGRATED_CAPABILITIES` (all
    true, `['dm2']`), each `as const satisfies PlayerCapabilities`, frozen.
  - `type PlayerFeature = 'seek'|'speed'|'step'|'volume'|'hud'|'export'`, `PLAYER_FEATURES`, and
    `UNAVAILABLE_REASON_KEYS` as a visible literal map (pattern: `CONSOLE_LINE_ERROR_KEYS` in
    `console-line.ts`): step → `replays.player.unavailable.stepEngineMode`, export →
    `…exportEngineMode`, seek/speed/volume/hud → `…seekR1q2` / `…speedR1q2` / `…volumeR1q2` /
    `…hudR1q2`. `unavailableReason(capabilities, feature): string | null` returns the key when the
    feature is false, else `null`.
  - `src/renderer/src/modules/replays/locale/en.json`, under `replays.player.unavailable`, add:
    `stepEngineMode` "Frame steps are only available in integrated mode.", `exportEngineMode`
    "Export is only available in integrated mode.", `seekR1q2` "Not available in R1Q2: seeking needs
    Q2PRO.", `speedR1q2` "Not available in R1Q2: playback speed needs Q2PRO.", `volumeR1q2` "Not
    available in R1Q2: demo volume needs Q2PRO.", `hudR1q2` "Not available in R1Q2: HUD options need
    Q2PRO."
  - `docs/systems/replays-module.md`: add `player-api.ts` to the **Shared** `replays/` list with
    a few words ("the transport-independent player contract").
  - Tests in new `src/shared/replays/player-api.test.ts`: the AC3 table (`it.each`, rejects + accepts),
    the AC6 capability table (hand-written expected objects from §9.2, `toEqual`), and AC7: for every
    constant × `PLAYER_FEATURES`, each non-null key matches `replays.player.unavailable.<feature>…`
    and resolves to a non-empty string in the `en` bundle (pattern: `stringAt` in
    `src/shared/launch/userinfo.test.ts`, importing `../../renderer/src/i18n/bundle`), and a present
    feature returns `null`.

- **D3 — `reducePlayerView`.** In `src/shared/replays/player-api.ts`: `type PlayerView =
  { positionMs; durationMs: number | null; paused; seeking; ended; speed; map: string | null;
  pov: PovInfo | null; error: { key; params? } | null; stillCount: number; pauseReported: boolean }`,
  `INITIAL_PLAYER_VIEW` (0, null, false, false, false, 1, null, null, null, 0, false) and
  `reducePlayerView(prev: PlayerView | null, event: PlayerEvent): PlayerView` (null prev = initial;
  pure, returns a new object). Rules: `position` sets `positionMs`, `durationMs` only when positive,
  `stillCount` +1 if unchanged else 0, and — only while `pauseReported` is false — `paused =
  stillCount >= STILL_SAMPLES_FOR_PAUSE`; `paused` event sets `paused` and `pauseReported: true`;
  `seeking` sets `seeking` and on `active: true` clears `ended`; `speed` sets `speed`; `loaded` sets
  `map`, positive `durationMs`, `pov`, clears `ended` and `error`; `map`/`pov` set theirs;
  `finished` and `ended` set `ended: true`; `error` sets `{ key, params }`; `ready`, `loading`,
  `hud` return `prev` unchanged. In `src/shared/replays/timeline.ts` only add `export` to
  `STILL_SAMPLES_FOR_PAUSE`; `reducePlaybackView` stays untouched (removed in [[297]]). Tests in
  `src/shared/replays/player-api.test.ts`: a folded sequence (`events.reduce(reducePlayerView,
  null)`) covering every view field, and the pause pair: still positions infer pause without
  `paused` events; after `{ kind: 'paused', paused: false }` still positions keep `paused: false`.

## Model Hints

- All Ds default tier.

Review: → default

## Acceptance Tests

- AC1 → unit `src/shared/replays/player-api.test.ts` › "a valid command of every kind parses" (D2;
  the types themselves are proven by `npm run typecheck`)
- AC2 → unit `src/shared/replays/player-api.test.ts` › "player-api re-exports the player mode from
  player-mode" (D2; asserts `playerModeSchema` is the same object as in `player-mode.ts`)
- AC3 → unit `src/shared/replays/player-api.test.ts` › "playerCommandSchema rejects out-of-range
  commands" + "a valid command of every kind parses" (D2, `it.each` tables)
- AC4 → unit `src/shared/replays/player-api.test.ts` › "a sequence of player events folds into the
  view" (D3)
- AC5 → unit `src/shared/replays/player-api.test.ts` › "a reported pause state wins over a still
  position" + "a still position reads as paused when no pause state is reported" (D3)
- AC6 → unit `src/shared/replays/player-api.test.ts` › "the capability sets match the mode table"
  (D2)
- AC7 → unit `src/shared/replays/player-api.test.ts` › "every unavailable reason is a translated
  key" + "a present feature has no unavailable reason" (D2)
- AC8 → unit `src/architecture.test.ts` › "src/shared imports no node:, electron, main, renderer or
  preload module" (existing) plus `npm run typecheck` and `npm run lint` in `/build`'s verify (D2)

## Done

Summary: `src/shared/replays/player-api.ts` is the transport-independent player contract (commands, events, capabilities, HUD/POV types, `DemoPlayer`, three capability sets, `unavailableReason`, `reducePlayerView`). `checkLine` moved to shared; six unavailable-reason keys added to `en.json`.

Change type: refactor

Commit message: `292: player-api contract — commands/events/capabilities schemas, reducePlayerView, checkLine to shared`

Decisions:
- `en.bundle.json` snapshot regenerated (`vitest -u`, bundle.test.ts only): it pins the merged English bundle and the six new keys are the only change.
- Review 1 PASS; test-strength findings fixed (event schema parse table, `loaded` map/pov observable, `paused: true` report sticks) — tests only, none weakened.
- `ENGINE_MODE_CAPABILITIES`/`R1Q2`/`INTEGRATED` and key/mode suffix per Decisions (Sprint); no changelog entry (internal contract).

Verification (narrow gate; full regression gate pending at sprint end): `npm run build`, `typecheck`, `lint` green; `npx vitest run --changed HEAD` green after the snapshot update; after the review fix `vitest run src/shared/replays src/architecture.test.ts src/renderer/src/i18n src/main/modules/replays` 1030 passed. No e2e criterion mapped; `ui:flows` not run. Docker checks: not run (unavailable).
AC → test: AC1 "a valid command of every kind parses" + "a valid event of every kind parses"; AC2 "player-api re-exports the player mode from player-mode"; AC3 "playerCommandSchema rejects out-of-range commands"; AC4 "a sequence of player events folds into the view"; AC5 "a reported pause state wins over a still position" + "a still position reads as paused when no pause state is reported"; AC6 "the capability sets match the mode table"; AC7 "every unavailable reason is a translated key" + "a present feature has no unavailable reason"; AC8 `src/architecture.test.ts` shared-purity test + typecheck + lint — all passed. No manual residue.

tiers: D 3 / hard 0 · review default · cycles 1 · agents 7
