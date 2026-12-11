---
id: 365
title: I set launch parameters per installation
status: done # draft -> ready -> in-progress -> done
kind: feature
created: 2026-12-10
---

## Requirement

Each installation gets a text field for extra launch parameters (for example
`+set rate 25000 +exec mine.cfg`). They are saved with the installation and added to every launch
of it — Play and Join alike.

Context:

- User feedback, 2026-12-10; "every launch" confirmed by the user.
- The model exists without a UI: `Installation.launchArgs` (`src/shared/types/installation.ts`),
  `installations:update` accepts it (≤ 64 arguments, ≤ 500 characters each,
  `src/shared/ipc-schemas.ts`), and `buildLaunchArgs` already adds it to every launch, after the
  engine and mod switches and before `+map` / `+connect` (`src/main/services/launch-plan.ts`).

## Acceptance Criteria

- [x] **AC1** — The installation's settings in Library show a "Launch parameters" text field with
      the current value.
- [x] **AC2** — Saving stores the value for that installation only; it is still there after a
      restart.
- [x] **AC3** — Play and Join of that installation start the game with those parameters.
- [x] **AC4** — A quoted value stays one argument (`+set name "a b"`); unbalanced quotes or input
      over the limits is refused with a visible reason and nothing is saved.
- [x] **AC5** — An empty field adds no parameters.

## Open Questions

## Decisions (Sprint)

- Launch parameters apply to normal launches only, not to engine-mode demo playback (which builds its own arguments). Default taken without a clarify round.
- Demo launches (`launch.start(…, { demo })` and `{ playback }`) stop carrying `installation.launchArgs`; today `buildLaunchArgs` adds them to every launch, so honouring the decision above is a main change, not only UI.
- Quoting: double quotes only, no backslash escapes; a quote toggles quoting and is not part of the argument, `""` is an empty argument — Windows paths keep their backslashes and Q2 console quoting is double-quote only.
- The text is parsed in the renderer by one pure helper in `src/shared/launch/launch-params.ts`; the 64 / 500 limits move there as constants that `ipc-schemas.ts` uses too, so field and IPC schema cannot drift.
- The field shows the stored arguments re-joined with an argument quoted when it is empty or contains whitespace, so `+set name "a b"` reads back as typed.
- Explicit Save (button, Enter in the field), disabled while the text equals the stored value — AC2 speaks of "saving", and a per-keystroke write would store half-typed input.
- With Steam as the chosen runner the field stays usable but shows a visible hint that Steam starts the game without these parameters — Steam's hand-off carries no arguments, and CLAUDE.md forbids a silent omission.
- The section sits in the Library installation row after the Runner section, same `border-t` section shape — that row is "the installation's settings in Library".
- AC2's restart is proven at unit level (persisted-state round trip), not by relaunching the app in a flow — the flow harness has no relaunch helper and the persisted schema is the thing that survives a restart.

## Plan

1. **Shared parser** — `src/shared/launch/launch-params.ts`: `parseLaunchParams(text)` → args or an
   i18n error key, `formatLaunchParams(args)` → display text, and the limit constants
   `ipc-schemas.ts` switches to.
2. **Main** — demo/playback launches omit `installation.launchArgs`; Play, Join and the `launch:plan`
   preview keep them (`launch-plan.ts`, `launch.ts`).
3. **Renderer** — `LaunchParamsSection` in each Library installation row: label, `Input`, Save, hint
   or error under the field, Steam hint; saves through `updateInstallation({ id, launchArgs })`.
4. **e2e** — one new flow `installation-launch-params` walks Library → save → Play → Join →
   refused input → empty field, reading the "launching" log line.

Order D1 → D2 → D3; D2 and D3 only share D1.

## Deliverables

- **D1 — Launch-parameter text ⇄ argument list (shared, pure).** New
  `src/shared/launch/launch-params.ts` (sibling of `src/shared/launch/userinfo.ts`; no node/DOM):
  - `LAUNCH_ARGS_MAX_COUNT = 64`, `LAUNCH_ARG_MAX_LENGTH = 500`; `src/shared/ipc-schemas.ts`
    line ~111 (`launchArgs: z.array(z.string().max(500)).max(64)`) uses them instead of literals.
  - `parseLaunchParams(text: string)` → `{ ok: true, args: string[] } | { ok: false, key, params? }`.
    Splits on whitespace; `"` toggles quoting and is dropped; `""` yields an empty argument; no
    escapes (backslashes literal). Whitespace-only → `[]`. Refusals, as i18n keys:
    `installations.launchParams.error.unbalancedQuote`, `…error.tooMany` `{ max }`,
    `…error.tooLong` `{ max }`.
  - `formatLaunchParams(args)` → joined with single spaces; an argument that is empty or contains
    whitespace is wrapped in `"…"`. `parseLaunchParams(formatLaunchParams(a))` returns `a` for any
    `a` without `"`.
  - Tests in `src/shared/launch/launch-params.test.ts`: "a quoted value stays one argument",
    "an unbalanced quote is refused", "more than 64 arguments or one over 500 characters is
    refused", "whitespace-only text yields no arguments", "formatting and parsing round-trip".

- **D2 — Demo launches leave the installation's launch parameters out (main).** Files:
  `src/main/services/launch-plan.ts` (`buildLaunchArgs` gets an option to skip
  `installation.launchArgs`; default keeps today's behaviour), `src/main/services/launch.ts`
  (`startReserved` passes it when `demo || playback`; `plan()` — also the `launch:plan` preview —
  keeps the args for an ordinary call), tests in `src/main/services/launch.test.ts`:
  "a demo or playback launch does not carry the installation's launch parameters" and
  "Play and Join carry the installation's launch parameters" (one `start` each, assert on the
  spawned args, Join's land before `+connect`). Persistence tests:
  `src/main/services/installations.test.ts` › "launch parameters are stored for that installation
  only" (two installations, update one, other unchanged); `src/main/lib/schemas.persisted-state.test.ts`
  › "launch parameters survive a persisted-state round trip".

- **D3 — "Launch parameters" in the Library installation row (renderer) + its flow.**
  Archetype DS-A1 collection page, reference `#collection` (Library) in `docs/design/README.md`.
  Need → component: section heading → `SectionLabel`; the text field with hint/error below →
  `Field` + `Input size="sm"` (`components/ui/controls.tsx`); Save → `Button size="sm"`
  (`components/ui/Button.tsx`); error under the field in `danger` via `Field`'s `error` (DS-S3).
  No raw `<input>`/`<button>`.
  - New `src/renderer/src/components/installations/LaunchParamsSection.tsx`, section shape of
    `RunnerSection.tsx` (`space-y-2 border-t border-line pt-3`); draft initialised from
    `formatLaunchParams(installation.launchArgs)` and reset when that changes; Save/Enter runs
    `parseLaunchParams` (D1) — refusal shows the translated reason and calls nothing; success
    calls `useLauncher.updateInstallation({ id, launchArgs })`. Save disabled while the draft
    equals the stored text. Hint text: "Added to every Play and Join of this installation."
    When `installation.runner === STEAM_RUNNER_CHOICE`: visible text "Steam starts the game
    without these parameters." Test ids: `installation-launch-params` (input),
    `installation-launch-params-save`, `installation-launch-params-error`,
    `installation-launch-params-steam`.
  - `src/renderer/src/views/LibraryView.tsx`: render it after `<RunnerSection>` (~line 407).
  - `src/renderer/src/i18n/locales/en.shell.json`: label, hint, save, Steam hint, the three D1
    error keys.
  - `CHANGELOG.md` `## Unreleased` → `### Added`: "Library: set launch parameters per
    installation, added to every Play and Join."
  - Component test `LaunchParamsSection.test.tsx`: "shows the stored parameters as typed",
    "refused input shows its reason and saves nothing", "Steam as runner shows that Steam
    ignores the parameters".
  - New flow `scripts/flows/installation-launch-params.mjs` (fixture `writeJoinFixture` with one
    loopback responder, setup/teardown as in `scripts/flows/servers-actionbar-join.mjs`; launch
    lines via `launchLines`/`nextLaunchLine` from `scripts/lib/flow-common.mjs` — no own poll
    loop, no sleeps). Steps, in order: "the field shows the stored value" (empty) → type
    `+set rate 25000 +set name "a b"`, Save → "Play starts the game with the parameters"
    (Library Play; line contains `+set rate 25000`) → "Join starts the game with the parameters"
    (Servers, select the server, Join; `+set rate 25000` before `+connect`) → "an unbalanced
    quote is refused and nothing is saved" (error visible; `installations:list` still has the
    saved args) → "an emptied field launches without parameters" (clear, Save, Play; no
    `+set rate`).

## Model Hints

All Ds default tier.

Review: → default

## Acceptance Tests

- AC1 → e2e `scripts/flows/installation-launch-params.mjs` › flow `installation-launch-params`, step "the field shows the stored value"; unit `src/renderer/src/components/installations/LaunchParamsSection.test.tsx` › "shows the stored parameters as typed" (D3)
- AC2 → unit `src/main/services/installations.test.ts` › "launch parameters are stored for that installation only" and `src/main/lib/schemas.persisted-state.test.ts` › "launch parameters survive a persisted-state round trip" (D2); the save itself through the real surface in the flow's Play step (D3)
- AC3 → e2e `scripts/flows/installation-launch-params.mjs` › flow `installation-launch-params`, steps "Play starts the game with the parameters" and "Join starts the game with the parameters" (D3); unit `src/main/services/launch.test.ts` › "Play and Join carry the installation's launch parameters" and "a demo or playback launch does not carry the installation's launch parameters" (D2, the Sprint decision)
- AC4 → unit `src/shared/launch/launch-params.test.ts` › "a quoted value stays one argument", "an unbalanced quote is refused", "more than 64 arguments or one over 500 characters is refused" (D1); e2e `scripts/flows/installation-launch-params.mjs` › step "an unbalanced quote is refused and nothing is saved" and unit `LaunchParamsSection.test.tsx` › "refused input shows its reason and saves nothing" (D3); unit `src/shared/ipc-schemas.test.ts` › "an installation update with more than 64 launch arguments or one over 500 characters is refused" (the IPC backstop, added in review)
- AC5 → unit `src/shared/launch/launch-params.test.ts` › "whitespace-only text yields no arguments" (D1); e2e `scripts/flows/installation-launch-params.mjs` › step "an emptied field launches without parameters" (D3)

## Done

Library installation rows got a "Launch parameters" field (`LaunchParamsSection`, after the Runner section). The shared pure parser `parseLaunchParams` / `formatLaunchParams` (`src/shared/launch/launch-params.ts`, limits shared with `ipc-schemas.ts`) turns the text into arguments; Save/Enter stores them through `updateInstallation`, a refusal shows its reason and saves nothing. Play, Join and the `launch:plan` preview carry the arguments, demo/playback launches omit them (`omitLaunchParams`).

Change type: feat

Commit message: `365: set launch parameters per installation (Library field, every Play and Join, demos excluded)`

Decisions:

- Save reuses `common.action.save` (a separate key tripped the i18n no-duplicate-value test). The Steam hint is a plain `<p>` with the `Field` hint classes: the kit has no standalone hint component and no sanctioned monospace prop (the `numeric` class was dropped).
- A saved value is re-displayed in canonical form (`formatLaunchParams`), so text that normalises to the stored arguments leaves Save disabled. `RunnerSection`'s command preview now depends on `JSON.stringify(launchArgs)` and refreshes after a Save.
- The flow lives in a new `launch-params` area in `scripts/flows/areas.json`: `launch` and `installations` are at the 12-flow cap.
- The copy-in flows' stand-in client lingered through `installation.launchArgs` (`cmd.exe /c ping`); demo launches no longer carry them, so the fixture (`writeReplaysCopyInFixture`) now uses the existing `stub-engine` with `lifetimeMs` 3000, on Linux too (not run there).
- Enter-saves is tested via `keyDown` Enter plus a click on the form's submit button (jsdom has no implicit submit; `DateRangePicker.test.tsx` precedent).
- `docs/ARCHITECTURE.md` "Launching" now states that `launchArgs` pass verbatim as the arguments they were parsed into. Open for the maintainer: ARCHITECTURE.md also says r1q2's early parser treats quotes as ordinary characters, so a quoted value with spaces is one argument for the launcher but may not group inside the game.
- Not fixed (low): the Steam hint shows even when a refused Steam hand-off falls back to a normal launch that carries the arguments; Save has no busy state (as in `EngineSection`); `withParams` re-spells the `launchArgs` fixture of `withEngines` (scoped in another describe). Raw `<button>` hits at `LibraryView.tsx:188` and `RunnerSection.tsx:218` are untouched lines (DS-C1, listed by the design scan).
- One review cycle; the fixes (D4, D5) and the copy-in fixture fix (D6) were re-verified but not re-reviewed.

Verification (narrow gate, run three times: initial, after review fixes, after D6): build, typecheck, lint, prettier, design-scan green; `npx vitest run --changed HEAD` 209 files / 2219 tests green; `npm run ui:flows -- --affected scripts/flows/installation-launch-params.mjs --parallel=4 --shard=k/8`, k=1..8: 193 flows green incl. `installation-launch-params`, `runner-choice-compact` and the three `replays-copy-in*` flows (the second round had `replays-copy-in` red once; cause was D2's demo exclusion removing the stub's linger args, fixed in D6, 3 solo runs per copy-in flow green). Clean-agent review: PASS, findings fixed or listed above. Full regression gate pending (sprint's).

Open for the sprint gate: `scripts/test-kit.test.mjs` "no test file exceeds 1,500 lines" is red on `src/main/modules/replays/index.test.ts` (1548 lines, grown by story 356, untouched here); same note as story 364.

AC -> test as verified: AC1 flow step "the field shows the stored value" (leaves and re-enters Library, field shows the stored text) + `LaunchParamsSection.test.tsx` "shows the stored parameters as typed"; AC2 `installations.test.ts` + `schemas.persisted-state.test.ts` + the flow's Play step; AC3 flow steps "Play starts the game with the parameters", "Join starts the game with the parameters" + `launch.test.ts` (Play and Join; demo/playback exclusion); AC4 `launch-params.test.ts` (three tests) + `ipc-schemas.test.ts` + flow step "an unbalanced quote is refused and nothing is saved" + `LaunchParamsSection.test.tsx` "refused input shows its reason and saves nothing"; AC5 `launch-params.test.ts` "whitespace-only text yields no arguments" + flow step "an emptied field launches without parameters". All passed. AC2's restart is proven at unit level (persisted-state round trip), per the Sprint decision. No `manual residue`.

tiers: D 6 / hard 0 · review default · cycles 1 · agents 10
