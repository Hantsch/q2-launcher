---
id: 363
title: A demo plays in integrated mode on an r1q2 installation
status: done # draft -> ready -> in-progress -> done
kind: feature
created: 2026-12-10
---

## Requirement

With an r1q2 installation active, a demo does not play in integrated mode. It should play there
like on any installation that holds the demo's game data, or say exactly what is missing.

Context:

- User feedback, 2026-12-10. Repro from the user (untracked):
  `tests/engine/demos/shad-qw_DS04_q2duel5_20261209-201950.dm2` — protocol 34, game dir `opentdm`,
  map `q2duel5` (a custom map, not in `pak0.pak`). The user described it as "an mvd2 on q2dm1";
  refine confirms which demo fails. Also untracked: `shad_yin_kaktus_edlcc2026.mvd2` (MVD2,
  `opentdm`, map `kaktus`).
- Integrated mode serves the installation's data from `src/main/modules/replays/integrated-session.ts`:
  pack files `pak*.pak` / `*.pkz`, `baseq2/pak0.pak` required, a size limit. Candidates for
  refine: maps as loose `.bsp` files or in packs not named `pak*`, the `opentdm` game dir, the size
  limit, an r1q2-specific folder layout.
- Both files are third-party recordings on custom maps; the engine lane plays shareware data only
  (`tests/engine/demos/README.md`). Refine decides on a fixture that reproduces the cause instead.

## Acceptance Criteria

- [x] **AC1** — On an r1q2 installation that holds the demo's map and mod, the repro demo plays in
      integrated mode: picture on the stage, the timeline moves.
- [x] **AC2** — When something the demo needs is missing, Play is refused with a visible reason that
      names it (for example the map), never a blank stage.
- [x] **AC3** — The same demo with the same data on a Q2PRO installation behaves the same.

## Open Questions

## Decisions (Sprint)

- **Cause found by inspection, not by running the repro.** On the maintainer's machine `C:\Games\R1Q2`
  (and `C:\Games\Q2Pro`) hold the shareware `pak0.pak` (maps `demo1`–`demo3` only), R1Q2 has no
  `opentdm` folder, and no installation holds `q2duel5`, `kaktus` or `q2dm1`. The gaps in
  `integrated-session.ts` that match "doesn't play": loose `baseq2` asset folders are not served,
  packs not named `pak*` are not served, a missing mod folder refuses after the user acknowledged the
  mod warning, and a missing map is only found by the engine. All four are fixed; none depends on
  the engine kind, which is why AC3 holds by construction.
- **Loose asset folders of `baseq2` are served, like the game dir's.** Native Q2PRO reads them
  (`maps/`, `env/`, `textures/` in `baseq2` is where custom maps and skies usually live).
- **Every `*.pak` is served, not only `pak*.pak`.** Q2PRO's search path loads all `.pak`
  (concept §8.5); map packs carry other names.
- **A loose `.bsp` is served only for the demo's own map** (when the header names one). Keeps a
  large `maps/` folder from pushing an installation over the 1 GiB cap; other maps are never loaded
  by that demo.
- **A missing mod folder no longer refuses Play in integrated mode.** A demo needs no game library;
  the eligibility's acknowledgeable "mod missing" warning stays the user's gate. A missing `baseq2`
  still refuses.
- **Main checks the demo's map before the engine starts.** `maps/<map>.bsp` among the served loose
  files or inside a served `.pak`/`.pkz` → play; in none of them → refused with
  `replays.integrated.error.missingData`, `file: maps/<map>.bsp` (the existing text the engine-side
  path already shows, so no new i18n key); a pack the launcher cannot read and no hit elsewhere →
  inconclusive, play, and the engine's own `missingData` stays the fallback. Reason: an unreadable
  pack may still be readable by the engine, so refusing would block a playable demo.
- **The header's map name is only compared, never joined into a path;** a null or unsafe name
  (`isSafeGameName`) skips the check.
- **The 1 GiB cap is unchanged.** Serving `baseq2`'s loose folders can bring a large hi-res texture
  folder over it; the refusal is visible (`dataTooLarge`) and a cap change is a separate decision.
- **No engine-lane fixture; the two third-party repro demos are not committed.** They need custom
  maps the engine lane cannot ship (shareware only). The cause sits in main's manifest, so it is
  reproduced by `integrated-session.test.ts`'s temp-dir installs and by a flow fixture with a minimal
  valid PAK and the fixture demo (`test.dm2`: game dir `opentdm`, map `q2rdm2`).
- **The "map in a pack" shape is extracted, not copied a third time.** `mods/map-presence.ts`
  already reads `.pak`/`.pkz` for one entry; it moves to `src/main/lib/pack-entry.ts` with a
  three-way result, and modules do not import each other.

## Plan

1. D1 — extract `packHoldsEntry` (pak directory, then pkz via 7-Zip) into `src/main/lib/`; `map-presence`
   uses it.
2. D2 — `integrated-session.ts`: widen the manifest (every `*.pak`, `baseq2` loose asset folders,
   `.bsp` filtered to the demo's map), drop the mod-folder refusal, add the map pre-check; systems doc
   and changelog.
3. D3 — flow fixture (active R1Q2 install, minimal real PAK, no `opentdm` folder, `play-tdm.dm2`) and
   flow `replays-integrated-r1q2`: refused naming the map, then plays once the map is loose in
   `baseq2/maps`.

Order D1 → D2 → D3. No renderer change: a prepare failure already reaches the stage reason
(`replays-integrated-errors` proves it for `pak0.pak`).

## Deliverables

- **D1 — one helper answers "does this pack hold this entry".** New `src/main/lib/pack-entry.ts`:
  `packHoldsEntry(path: string, target: string, zipDeps: ZipDeps): Promise<boolean | null>` —
  `target` is a lower-case `/`-separated entry (`maps/q2dm1.bsp`); `.pak` via `readPakDirectory`
  (`src/main/lib/pak-directory.ts`), `.pkz` via `listZipEntries` (`src/main/lib/zip-entries.ts`,
  folders ignored); entry names compared after `\`→`/`, ASCII-case-insensitive (`asciiLower` from
  `src/main/lib/game-dir-fs.ts`); `null` when the pack cannot be read (`ok: false`, extractor
  missing) or the extension is neither. `src/main/modules/mods/map-presence.ts` replaces its own
  pak/pkz loops and `isMapEntry` with it (`null` counts as "not here", behaviour unchanged; pkz
  still last). Tests in `src/main/lib/pack-entry.test.ts`: "a pak holding the entry in another case
  answers true", "a pak without it answers false", "a pack that is not a PACK answers null" (write
  real PAK bytes in a temp dir — header `PACK`, dir offset, dir length, 64-byte entries; mirror
  `pak-directory.test.ts`). Existing `map-presence.test.ts` must stay green unchanged.
- **D2 — integrated mode serves what native Q2PRO reads and refuses a missing map by name.** File
  `src/main/modules/replays/integrated-session.ts` (tests in `integrated-session.test.ts`):
  - `PACK_FILE` becomes every `*.pak` and `*.pkz` (case-insensitive), in `baseq2` and the game dir.
  - Loose files of the asset folders (`ASSET_FOLDERS`) are collected from `baseq2` too, not only from
    the game dir, through the same `add()` (realpath inside the root, `dev`/`ino`/size pin, a link
    out of the root refuses with `gameDirOutside`) — the story-289/329 guarantees must hold for the
    new folders. Game dir before `baseq2` is not needed: vpaths differ by prefix.
  - A loose file whose name ends in `.bsp` is served only when its file name equals
    `<map>.bsp` (ASCII-case-insensitive), where `map` is the demo row's `map` (`DiscoveredDemo.map`,
    already stripped of `maps/` and `.bsp`); when `map` is null or fails `isSafeGameName`
    (`src/shared/mods/server-local-content.ts`) every `.bsp` is served as today.
  - Remove the `GAME_DIR_MISSING` refusal for a non-`baseq2` game dir (keep it for `baseq2`); with no
    mod folder only `baseq2` data is served and the demo vpath stays `<gamedir>/demos/_launcher/…`.
  - Map check, after the `pak0.pak` check and before the size check, only for a safe non-null map:
    target `maps/<map>.bsp`; found if any served vpath equals `baseq2/<target>` or `<gameKey>/<target>`,
    else ask `packHoldsEntry` (D1) for every served `.pak` (in vpath order) and then every `.pkz`,
    reading the pinned `realPath`, stop at the first `true`. No `true` and at least one `null` →
    inconclusive, continue. All `false` → `fail('replays.integrated.error.missingData',
{ file: 'maps/<map>.bsp' })`. Zip deps come from `context.zipDeps` (`DiscoverContext`).
  - Tests (temp-dir installs as in the file's existing setup; a PAK writer helper local to the test):
    "a loose map in baseq2, an env sky and a pack not named pak are served; a missing mod folder does
    not refuse"; "loose maps other than the demo's are not served"; "a map in no loose folder and no
    readable pack is refused naming maps/<map>.bsp"; "a map inside a served pak plays"; "an unreadable
    pack makes the map check inconclusive and does not refuse"; "a baseq2 asset folder linked outside
    the installation is refused"; "an r1q2 and a q2pro installation with the same data get the same
    manifest and the same refusal" (`it.each` over `engineKind`). Update the existing manifest test
    whose `other.pak` is now served, and its vpath list.
  - `docs/systems/replays-module.md`: the `integratedPrepare` handler line and the Limitations line
    (manifest: every `.pak`/`.pkz`, loose asset folders of `baseq2` and the game dir, loose `.bsp`
    only for the demo's map, a missing mod folder is not refused, the map pre-check and its
    inconclusive case).
  - `CHANGELOG.md` under `## Unreleased` → `### Fixed`: "Integrated playback finds maps in baseq2 and
    any pack, and names a missing map."
- **D3 — a flow plays an opentdm demo on an R1Q2 installation.** Fixture in
  `scripts/lib/fixture/replays-play.mjs`: `REPLAYS_INTEGRATED_R1Q2_VARIANT = 'replays-integrated-r1q2'`
  and `writeReplaysIntegratedR1q2Fixture()` built on `writeReplaysIntegratedFixture()` (reuse, don't
  copy): sets `settings.activeInstallationId` to `REPLAYS_PLAY_R1Q2_ID`, overwrites the R1Q2 root's
  `baseq2/pak0.pak` with a minimal valid PAK holding only `maps/demo1.bsp` (a small
  `writeMinimalPak(path, entries)` helper in the same file), copies `docs/fixtures/demos/test.dm2`
  as `baseq2/demos/play-tdm.dm2` into the R1Q2 root (game dir `opentdm`, map `q2rdm2`), and creates
  no `opentdm` folder; returns `env` and `r1q2Root`. Register the variant in `scripts/lib/fixture.mjs`
  (export + writer map) and `scripts/lib/fixture.d.mts`. Flow `scripts/flows/replays-integrated-r1q2.mjs`
  (mirror `replays-integrated-errors.mjs` for `playDemo`/`expectReason`/`expectPlaying` and the
  locale-text `fill`; mod dialog selectors from `replays-mod-warning.mjs`:
  `replays-mod-missing-dialog`, `replays-mod-missing-confirm`), steps:
  1. "a demo whose map is nowhere names the map and offers engine mode": select `play-tdm.dm2`, Play,
     confirm the mod-missing dialog, stage reason reads `missingData` filled with
     `maps/q2rdm2.bsp`, `replays-stage-play-engine` visible; shot.
  2. "the demo plays once its map is in baseq2/maps": write `<r1q2Root>/baseq2/maps/q2rdm2.bsp`
     (any bytes — the fake engine renders), Play again (confirm the dialog if it shows), the reason
     detaches, frames keep arriving and the fake engine's `positionMs` advances; shot.

## Model Hints

- D2 → deliverable-hard: it widens the set of files main lets the in-app engine read (a security
  boundary pinned by stories 289/329) to `baseq2`'s loose folders and every pack, and adds a
  three-way map check where treating an unreadable pack as "absent" would silently refuse playable
  demos.
- Review: → default

## Acceptance Tests

- AC1 → e2e `scripts/flows/replays-integrated-r1q2.mjs` › "the demo plays once its map is in
  baseq2/maps"; unit `src/main/modules/replays/integrated-session.test.ts` › "a loose map in baseq2,
  an env sky and a pack not named pak are served; a missing mod folder does not refuse" and "a map
  inside a served pak plays".
- AC2 → e2e `scripts/flows/replays-integrated-r1q2.mjs` › "a demo whose map is nowhere names the map
  and offers engine mode"; unit `src/main/modules/replays/integrated-session.test.ts` › "a map in no
  loose folder and no readable pack is refused naming maps/<map>.bsp" and "an unreadable pack makes
  the map check inconclusive and does not refuse"; unit `src/main/lib/pack-entry.test.ts` › "a pack
  that is not a PACK answers null".
- AC3 → unit `src/main/modules/replays/integrated-session.test.ts` › "an r1q2 and a q2pro
  installation with the same data get the same manifest and the same refusal".

Hardening units in `integrated-session.test.ts` (review): game-dir loose map, check order pak0 / map / size, nested or foreign-folder `.bsp`.

Coverage: AC1 ← D2 (+D1 for packs), D3; AC2 ← D1, D2, D3; AC3 ← D2.

## Done

Integrated mode now serves what native Q2PRO reads: every `*.pak`/`*.pkz`, `baseq2`'s loose asset folders and a loose `.bsp` only for the demo's map; a
missing mod folder no longer refuses. Main checks `maps/<map>.bsp` (loose or in a readable pack) before the engine starts and refuses with `missingData`
naming it; an unreadable pack leaves the check inconclusive. `packHoldsEntry` (`src/main/lib/pack-entry.ts`) is shared with `map-presence`.

Change type: fix

Commit message: `363: integrated playback serves baseq2 loose folders and every pack, refuses a missing map by name`

Decisions (build): a linked top-level asset folder pointing outside the root is now refused with `gameDirOutside` (game dir too; it was skipped
silently, which made the baseq2 guarantee impossible); PAK writer shared as `src/test-support/pak.ts`; `writeReplaysIntegratedFixture` takes an optional
`variant`; `scripts/lib/replays-integrated-stage.mjs` extracted from `replays-integrated-errors.mjs`; `areas.json` got the new flow, `pack-entry.ts` and
the rows story 357 left unmapped (`flow-select.test.mjs` was red on `pov-cycle.ts`, `usePovKeys.ts`). Left unfixed (low): `writeMinimalPak` is a
single-entry sibling of `buildPack` in `servers-detail-local-content.mjs`; a large HD pack in `baseq2` can hit the unchanged 1 GiB cap (visible
`dataTooLarge`); a linked asset folder's refusal names the mod folder.

Verification, narrow gate (`cmd.exe`, Windows `node_modules`): build, typecheck, lint green; `npx vitest run --changed HEAD` 18 files / 195 tests green;
e2e-story `npm run ui:flows -- --affected scripts/flows/replays-integrated-r1q2.mjs --parallel=4 --shard=k/8`, k = 1..8: 180 flows OK, no flaky
confirmation (`replays-play-integrated`, `replays-integrated-errors` first time). Review stage 1 PASS; fixed: tests for the game-dir loose map, check order
and nested `.bsp` (mutation-checked), a stale systems-doc line, area rows, two copied shapes. After the fixes: units, lint, typecheck, build and the three
integrated flows green; the 8 slices were not repeated. AC to test (all ran and passed): AC1 flow step "the demo plays once its map is in baseq2/maps" +
two units; AC2 flow step "a demo whose map is nowhere names the map and offers engine mode" + two units + `pack-entry.test.ts` null case; AC3 the
r1q2/q2pro unit. Manual residue: playback of the third-party repro demos on a real binary (custom maps; the engine lane ships shareware data only).

tiers: D 4 / hard 1 · review default · cycles 1 · agents 8
