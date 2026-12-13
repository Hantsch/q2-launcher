---
id: 371
title: Demos play only in the integrated player
status: done # draft -> ready -> in-progress -> done
kind: feature
prototypes: none
created: 2026-12-12
---

## Requirement

Demos always play inside the launcher. The separate engine window and the switch between engine
and integrated playback are gone from the Demos screen, so that there is one way to watch a demo.

Context:

- User feedback, 2026-12-12 (two items: "disable engine window, only integrated" and "hide the
  engine switching option, use integrated as default").
- Today `playback-mode-store.ts` keeps an engine/integrated choice; engine mode starts the
  installation's executable (Demo browser, S28-S29). Integrated playback covers dm2, MVD2 and r1q2
  installations since S44/S49.
- Linux: integrated playback works there too, so nothing becomes unavailable per platform.

## Acceptance Criteria

- [x] **AC1** — The Demos screen shows no engine/integrated switch anywhere (timeline, settings,
      cinema).
- [x] **AC2** — Playing a demo always opens it in the integrated player, also for a user whose saved
      choice was engine mode.
- [x] **AC3** — No playback action of the Demos screen starts an external engine window.
- [x] **AC4** — Texts that explained an engine-mode limitation no longer appear.

## Open Questions

- ~~Remove the engine-mode code path entirely, or keep it unreachable behind no UI? (Default: remove
  the UI and the persisted choice; remove dead code in the same story where it is cheap.)~~ answered → Decisions (Sprint) → A002

## Decisions (Sprint)

- **(User)** How much of engine mode goes: the UI and the persisted choice; dead code removed where cheap.
- What goes: the mode switch (header + Settings), `playback-mode-store`, `playInEngineMode` and the stage's "Play in engine mode" offer, the engine branch of `useDemoPlay`, the `playbackMode.read/set` channels and the persisted `playbackMode` field; that is the cheap, self-contained part of the decision above.
- What stays: main's `demo.play` launch path, the native engine adapter, engine-session branches in the timeline/cinema/control availability and the `PlayerMode` type (HUD options are still keyed by it); removing them touches main, channels and X11/stage code and is not cheap, so D3 records it as one tech-debt row.
- A legacy `playbackMode: "engine"` in the state file is dropped on load, not migrated, because nothing reads it any more.
- Integrated refusals that ended with "Play it in engine mode" (`dataTooLarge`, `gameDirOutside`, `missingData`, `outOfMemory`) keep their first sentence only, and `formatIntegrated` is reworded to "This demo format can't be played in the launcher.", because AC4 forbids pointing at a mode that no longer exists.
- Engine-session-only reasons (`stepEngineMode`, `povEngineMode`, `clipEngineMode`, `liveInfoEngineMode`, `exportEngineMode`) stay as keys: their branches are unreachable now and go with the tech-debt row, which satisfies AC4 (they cannot appear).
- Flow triage: a flow whose assertions are about the engine process (launch line, command log, `vid_geometry`, window placement, X11/Wayland, copy-in, channel quit) is retired; a flow whose behaviour exists in integrated playback is converted to the integrated fixture; the list is fixed in D4-D6 so the implementer does not re-decide coverage.
- The smoke-tier `replays-play-q2pro` is replaced by `replays-play-integrated` as the smoke entry, because the core play path is now integrated.
- `replays-playback-mode` (the switch flow) is replaced by one new flow `replays-integrated-only` that walks AC1-AC3, instead of adding a flow next to it.
- `replays-volume` is converted, not retired, because `replays-play-integrated` does not assert mute.
- No platform-unavailability text is added: integrated playback works on Windows and Linux (requirement context).

## Plan

1. Renderer (D1): `useDemoPlay` always plays integrated — no mode read, no stage measuring, no
   `playDemo` call; the switch and its store are deleted; the header and Settings lose it; the
   action bar loses the Q2PRO note.
2. Renderer (D2): the stage loses the "Play in engine mode" offer; locale texts that point at engine
   mode are reworded or removed (AC4).
3. Contract + main (D3): `playbackMode.read/set` channels, schemas, handlers and the persisted field
   go; a stored `engine` is dropped on load; systems doc + tech-debt row.
4. Flows (D4): new `replays-integrated-only` replaces `replays-playback-mode`; selectors/areas/
   allowlist updated.
5. Flows (D5): engine-only flows retired, smoke tier moved to `replays-play-integrated`.
6. Flows (D6, D7): flows whose behaviour exists in integrated mode move to the integrated fixture.

Order: D1 → D2 → D3 (typecheck needs the renderer off the channels first) → D4 → D5 → D6 → D7.
CHANGELOG: one line under Unreleased, in D2 ("Demos always play inside the launcher; the engine
window option is gone.").

## Deliverables

- **D1 — The Demos screen plays only in the integrated player (renderer).**
  - `src/renderer/src/modules/replays/useDemoPlay.ts`: drop the `usePlaybackModeStore` read/load,
    the engine branch of `run` (stage arming/measuring, `playDemo`, `setStageReason` on placement,
    `busy` for it), `playInEngineMode` and its interface entry; `demoPlayEligibility` is always
    called with `mode: 'integrated'`; play begins the integrated session exactly as today's
    integrated branch. Remove now-unused constants/imports.
  - Delete `components/PlaybackModeSwitch.tsx`, `components/PlaybackModeSwitch.test.tsx`,
    `playback-mode-store.ts`, `playback-mode-store.test.ts`.
  - `ReplaysView.tsx`: remove the header `PlaybackModeSwitch`, `playerMode` (pass
    `mode="integrated"` to `DemoStage` or let D2 drop the prop), `playInEngineMode`, and the
    `replays.play.withInstallationQ2pro` reason on the View action.
  - `ReplaysSettingsSection.tsx`: remove `PlaybackSettings`.
  - `client.ts`: remove `readPlaybackMode` / `setPlaybackMode` (the channels themselves go in D3).
  - Tests: `useDemoPlay.test.ts` › "a play always starts an integrated session and never calls
    demo.play" (mock `playDemo`, assert not called, session `kind === 'integrated'`);
    `ReplaysView.test.tsx` › "the Demos header and Settings show no playback mode switch" (no
    `replays-playback-mode-*` / `replays-settings-playback-mode-*` test id). Fix other renderer
    tests that seeded the mode store (`DemoDetailPanel.test.tsx`, `DemoStage.test.tsx`,
    `ActionBar.test.tsx` if they reference it).
- **D2 — No engine-mode offer or text (renderer).**
  - `components/DemoStage.tsx`: remove `onPlayInEngineMode`, the `replays-stage-play-engine`
    button and the `stageEngineModeOffer` read; `mode` defaults to / is `'integrated'` (keep the
    prop only if other callers need it; `useStageReport(..., mode === 'engine')` becomes `false`).
  - `playback-store.ts`: remove `stageEngineModeOffer` and the second parameter of
    `setStageReason` (callers at the integrated refusals pass only the reason).
  - `locale/en.json` (+ `src/renderer/src/i18n/__snapshots__/en.bundle.json` regenerated by its
    test): delete `replays.player.mode.*`, `replays.integrated.playInEngineMode`,
    `replays.play.withInstallationQ2pro`; reword `replays.integrated.error.dataTooLarge`,
    `gameDirOutside`, `missingData`, `outOfMemory` to their first sentence only;
    `replays.player.unavailable.formatIntegrated` → "This demo format can't be played in the
    launcher." Keep every key still referenced by code (main's engine path, engine-session
    branches).
  - `CHANGELOG.md` under `## Unreleased`: one line, "Demos always play inside the launcher; the
    engine window option is gone."
  - Tests: `DemoStage.test.tsx` › "an integrated refusal shows its reason without an engine-mode
    button"; a test in the replays locale test file (create `locale/en.test.ts` next to
    `en.json` if none exists) › "no Demos text points the user to engine mode" — no value of the
    replays locale matches `/engine mode|engine window/i`.
- **D3 — The persisted playback mode and its channels are gone (shared + main + docs).**
  - `src/shared/modules/replays.ts`: remove `playbackModeRead`/`playbackModeSet` from
    `REPLAYS_HANDLERS`, their input schemas, schema-map entries and handler types (fix
    `replays.test.ts` if it lists them). `src/shared/replays/player-mode.ts`: remove
    `DEFAULT_PLAYER_MODE` and `playerModeSchema` if nothing else uses them (`PLAYER_MODES` /
    `PlayerMode` stay — HUD options are keyed by them).
  - `src/main/modules/replays/persisted.ts`: drop `playbackMode` from the state type, the parse,
    `setPlaybackMode` and the default; an incoming `playbackMode` is ignored (not written back).
    `src/main/modules/replays/index.ts`: remove the two handlers and the import.
  - State fixtures: remove `"playbackMode"` from `src/main/modules/__fixtures__/state/v1-v4
.expected.json` and `v5-full.expected.json` (keep the `"bogus"` input in `v5-full.json` — it
    now proves an unknown legacy value loads).
  - Tests: `persisted.test.ts` › "a stored engine playback mode is dropped on load" (raw
    `playbackMode: 'engine'` → parsed state has no `playbackMode`); remove the playbackMode cases
    from `index.test.ts`.
  - `docs/systems/replays-module.md`: playback is integrated-only from the Demos screen; drop the
    `playbackMode` state/channel lines and the `PlaybackModeSwitch`/`playback-mode-store` file
    mentions; say the engine launch path in main is unreachable from the UI (TD row).
    `docs/systems/demo-browser.md` line ~117: integrated is the only playback.
  - `docs/TECH-DEBT.md`: one row (next id, S50, replays, low): "Story 371 left main's `demo.play`
    engine launch, the native adapter, stage placement/X11 code and engine-session branches in
    timeline/cinema/control availability unreachable from the UI; remove them."
- **D4 — Flow `replays-integrated-only` replaces `replays-playback-mode`.**
  - Create `scripts/flows/replays-integrated-only.mjs`; delete `scripts/flows/replays-playback-mode.mjs`.
    Mirror the setup of `scripts/flows/replays-play-integrated.mjs` (integrated fixture via
    `writeReplaysIntegratedPlayFixture` / `replaysIntegratedEngineDir`), but after writing the
    fixture set `state.replays.playbackMode = 'engine'` in the state file (a legacy user), and also
    `writeFakeEngine` + `Q2L_UI_ENGINE_COMMAND_LOG` as in today's `replays-playback-mode.mjs`
    setup so a launched engine process would leave a trace.
  - Steps: open Demos — no element `[data-testid^="replays-playback-mode"]`; open Settings >
    Demos — no `[data-testid^="replays-settings-playback-mode"]`; back to Demos, select a demo,
    View — the integrated canvas/loading appears (`replays-integrated-loading` or the canvas test
    id used by `replays-play-integrated`); enter cinema — no playback-mode control inside it;
    stop; the engine command log file does not exist or is empty (no external process started).
  - `scripts/flows/areas.json`, `scripts/flow-wait-allowlist.json`, `scripts/flow-select.test.mjs`:
    replace `replays-playback-mode` with `replays-integrated-only`.
- **D5 — Engine-only flows retired.**
  - Delete from `scripts/flows/`: `replays-play-q2pro`, `replays-play-r1q2`, `replays-play-mvd2`,
    `replays-play-detected-q2pro`, `replays-stop`, `replays-stage`, `replays-stage-unavailable`,
    `replays-stage-x11-unreachable`, `replays-stage-follow`, `replays-stage-overlays`,
    `replays-stage-view-leave`, `replays-cinema`, `replays-cinema-enter`,
    `replays-cinema-fullscreen`, `replays-cinema-unavailable`, `replays-cinema-comments`,
    `replays-timeline`, `replays-timeline-optimistic`, `replays-timeline-burst`,
    `replays-pause-silent`, `replays-fullscreen`, `replays-comment-pause-stale`, `replays-copy-in`,
    `replays-copy-in-not-writable` (all `.mjs`). Their user-level equivalents are already walked by
    `replays-play-integrated`, `replays-play-mvd2-integrated`, `replays-integrated-r1q2`,
    `replays-integrated-canvas`, `replays-integrated-cinema`, `replays-integrated-timeline`.
  - Remove them from `scripts/flows/areas.json` (the `smoke` tier entry `replays-play-q2pro`
    becomes `replays-play-integrated`), `scripts/flows/quarantine.json`,
    `scripts/flow-wait-allowlist.json`, `scripts/flow-select.test.mjs` and any doc listing them
    (`grep -rn` the names in `scripts/ docs/UI-VERIFICATION.md`). Fixture helpers in
    `scripts/lib/fixture/replays-play.mjs` used only by deleted flows may go (only where no other
    flow imports them).
  - Test: `node --test scripts/flow-select.test.mjs` (or the project's runner for it) stays green;
    `npm run ui:flows -- --tier=smoke` selects `replays-play-integrated`.
- **D6 — Launcher-side play flows run on the integrated fixture.**
  - Convert `scripts/flows/replays-mod-warning.mjs`, `scripts/flows/replays-mod-install.mjs`,
    `scripts/flows/action-bar-view.mjs` to the integrated fixture (setup as in
    `replays-play-integrated.mjs`, with the mod-missing demo/installation their current fixture
    builds); replace "engine launched"/command-log assertions with the integrated session starting
    (loading/canvas test id). Behaviour asserted otherwise unchanged.
- **D7 — Comments, console and volume flows run on the integrated fixture.**
  - Convert `scripts/flows/replays-demo-comments.mjs`, `replays-demo-comments-archive.mjs`,
    `replays-console-command.mjs`, `replays-volume.mjs` to the integrated fixture. Replace
    command-log assertions with fake-engine state (`window.__q2lEngineConsole()` for console — the
    fake engine knows only `set`, `exec`, `demo`, `disconnect`, `game`, so the flow sends `set …`;
    position/paused from the session for comments; the slider gain + mute + remembered level for
    volume, no `s_volume`/q2config checks). Drop the external cinema-overlay part of
    `replays-demo-comments-archive` (cinema is the integrated layer now; keep a read-only check
    there only if the integrated cinema shows comments).

## Model Hints

- All Ds default tier: D1-D3 are deletions along a fixed list, D4-D7 follow a triage already decided in this file.
- Review: → default

## Acceptance Tests

- AC1 → e2e `scripts/flows/replays-integrated-only.mjs` › "replays-integrated-only" (header,
  Settings, cinema have no switch); unit `src/renderer/src/modules/replays/ReplaysView.test.tsx` ›
  "the Demos header and Settings show no playback mode switch"
- AC2 → e2e `scripts/flows/replays-integrated-only.mjs` › "replays-integrated-only" (state seeded
  with `playbackMode: engine`, View plays integrated); unit
  `src/main/modules/replays/persisted.test.ts` › "a stored engine playback mode is dropped on load"
- AC3 → e2e `scripts/flows/replays-integrated-only.mjs` › "replays-integrated-only" (engine command
  log stays empty); unit `src/renderer/src/modules/replays/useDemoPlay.test.ts` › "a play always
  starts an integrated session and never calls demo.play"
- AC4 → unit `src/renderer/src/modules/replays/locale/en.test.ts` › "no Demos text points the user
  to engine mode"; unit `src/renderer/src/modules/replays/components/DemoStage.test.tsx` › "an
  integrated refusal shows its reason without an engine-mode button"

Coverage: AC1 → D1 (+D4 flow); AC2 → D1, D3 (+D4); AC3 → D1 (+D4); AC4 → D2. D5-D7 keep the
existing suite green after engine mode is unreachable.

## Done

Demos always play in the integrated player: the engine/integrated switch (header, Settings), `playback-mode-store`, the "Play in engine mode" offer, the `playbackMode.read/set` channels and the persisted field are gone (a stored `engine` is ignored on load). Engine-only flows are retired, the rest run on the integrated fixture, and `replays-integrated-only` walks AC1-AC3.

Change type: feat

Commit message: `371: demos play only in the integrated player, engine switch and playbackMode removed`

Verification (narrow gate): build, typecheck, lint green; `vitest run --changed HEAD` and `vitest run scripts` green except the environmental `source-tarball.test.mjs` EPERM; e2e by flow name (the `--affected <files>` form reads files as flow names, so named): 22 flows green incl. `replays-integrated-only`, `replays-play-integrated`, the converted flows, `replays-integrated-r1q2` / `-errors` (fixed after the engine-offer id went). Review stage 1: PASS, findings fixed (dead `busy`/`error`, stale docs, orphaned comment, listener leak).
AC → test: AC1 `replays-integrated-only` flow + `ReplaysView.test.tsx` (Demos header) and `ReplaysSettingsSection.test.tsx` (Settings half), passed; AC2 flow + `persisted.test.ts` "a stored engine playback mode is dropped on load", passed; AC3 flow (engine command log empty) + `useDemoPlay.test.ts` "a play always starts an integrated session and never calls demo.play", passed; AC4 `locale/en.test.ts` + `DemoStage.test.tsx` refusal test, passed. No manual residue.

Decisions:

- Five flows beyond the plan (`replays-hud-options`, `-integrated-cinema`, `-integrated-timeline`, `-play-integrated`, `-play-mvd2-integrated`) clicked the removed switch ids: toggle steps dropped; `replays-integrated-r1q2` / `-errors` asserted the engine offer: replaced by an "offer absent" check.
- Dropped assertions where the integrated player has no equivalent: "play anyway on a missing mod folder is refused" (integrated doesn't refuse), `s_volume`/q2config checks, exact command counts. `replays-stage` area row repointed at `replays-play-integrated`; ui-flows.yml core step and the pinned-flow list updated.
- Tests in this gate that an earlier S50 story left red were fixed: areas.json `ipc-contract` row 13 -> 12 flows (story 370's `update-start-prompt` stays covered by the update row); two CRLF files converted to LF; deleted tests removed from the git index (`git rm --cached`, as repo-hygiene reads `git ls-files`).
- `useStageReport` is left dead in the renderer (unreachable `false` call); main-side leftovers are TD-128.
- Design scan hit `[32rem]` at ReplaysView.tsx:856 is an untouched line, not blocking.

tiers: D 7 / hard 0 · review default · cycles 1 · agents 13
