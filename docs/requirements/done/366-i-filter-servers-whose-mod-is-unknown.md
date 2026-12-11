---
id: 366
title: I filter servers whose mod is unknown
status: done # draft -> ready -> in-progress -> done
kind: feature
created: 2026-12-10
---

## Requirement

Servers whose mod the launcher cannot tell show "-" in the Mod column. I want an "Unknown" choice
in the Mod filter to see those servers, alone or together with other mods.

Context:

- User feedback, 2026-12-10.
- The Mod filter is multi-select, any-of (story 248); quick filters store the sets (story 197).
  The Location filter already has an Unknown entry (`ServerListFilterBar.tsx`).

## Acceptance Criteria

- [x] **AC1** — The Mod filter offers an Unknown entry whose label matches the "-" in the list.
- [x] **AC2** — Unknown alone shows only the servers shown with "-".
- [x] **AC3** — Unknown together with other mods shows servers matching any of them.
- [x] **AC4** — A quick filter saves Unknown and restores it, also after a restart.
- [x] **AC5** — AC1–AC4 hold in the Online and the LAN list.

## Open Questions

## Decisions (Sprint)

- **Token: the empty string `''` is the Unknown mod token** (`UNKNOWN_MOD` in `list-filter.ts`) — the scanner never yields `''` as a mod (`scan-service.ts` maps an empty `gamename` to `undefined`), `orDash` already renders `''` and `undefined` as the same dash, and the persisted criteria schema (`z.array(z.string())`) stores it without a schema change.
- **Unknown matches `mod === undefined || mod === ''`, including unreachable/dead rows** — AC2 says "the servers shown with '-'", and those rows show the dash too.
- **Label is `common.label.unknown`**, the key the Location filter's Unknown entry uses — one word for one concept across the filter rail.
- **Offered like the Location Unknown: last in the list, only when a row has no mod or when it is selected** — a choice that matches nothing is noise, and a selected one must stay visible so it can be unchecked.
- **AC4 "after a restart" is proven by a seeded `state.json` chip (criteria `mod: [""]`) plus the persisted-state loader test** — a seeded state file is exactly what a previous session wrote, so no app relaunch step is needed.
- **AC5 needs no LAN-specific code**: the bar and `filterServers` are mode-agnostic (one `filter` in `ServersView` over `entries` of the active mode); one step in the existing LAN flow proves it on the real surface instead of a new flow.

## Plan

1. `src/shared/servers/list-filter.ts`: export `UNKNOWN_MOD = ''`; `matchesFilter` lets a row with
   `mod` undefined or `''` pass when `UNKNOWN_MOD` is in `f.mod` (any-of with the named mods);
   `filterOptions` appends `UNKNOWN_MOD` last to `mods` when any row has no mod (`distinctSorted`
   keeps skipping `''`). Quick-filter code (`quick-filters.ts`, schema) needs no change — `['']`
   already round-trips; a loader test pins it.
2. `ServerListFilterBar.tsx`: the Mod `MultiSelect` gets `MultiSelectOption`s — `UNKNOWN_MOD` labelled
   `common.label.unknown`, kept last, added when selected but absent (mirror `locationChoices`).
3. e2e: `servers-multi-filter` gets a fifth responder E with an empty `gamename` plus a seeded chip
   `Unknown mod`; `servers-lan-mode` gets one step in LAN mode.
4. Docs: `docs/systems/servers-module.md` (mod filter offers Unknown; token `''`), `CHANGELOG.md`.

## Deliverables

- **D1 — Unknown mod in the shared filter engine.** Files: `src/shared/servers/list-filter.ts`,
  `src/shared/servers/list-filter.test.ts`, `src/main/modules/servers/persisted.test.ts`,
  `docs/systems/servers-module.md`. Export `UNKNOWN_MOD = ''` (doc comment: the token for "the
  launcher cannot tell the mod"; a row matches it when `mod` is `undefined` or `''`, the rows `orDash`
  shows as a dash). In `matchesFilter` the mod check becomes any-of over `f.mod` where `UNKNOWN_MOD`
  matches an unknown mod and every other value keeps `equalsIgnoreCase`. `filterOptions(rows).mods`
  = the distinct sorted named mods, then `UNKNOWN_MOD` last iff some row's mod is unknown. Tests in
  `list-filter.test.ts` (extend the "each filter applied alone" describe): "the unknown mod keeps only
  rows without a mod", "the unknown mod together with a named mod keeps rows matching either",
  "filter options list Unknown last only when a row has no mod". In `persisted.test.ts`: "a quick
  filter with the unknown mod loads back with it" (`parseServersState` keeps `mod: ['']`). Update
  `servers-module.md`: the scope line (mod filter also offers Unknown) and the `quickFilters` entry
  (the unknown-mod token is `''`).
- **D2 — Unknown in the Mod filter, on the real surface.** Files:
  `src/renderer/src/modules/servers/ServerListFilterBar.tsx`, `ServerListFilterBar.test.tsx` (same
  dir), `scripts/flows/servers-multi-filter.mjs`, `scripts/flows/servers-lan-mode.mjs`, `CHANGELOG.md`.
  UI: archetype = the servers filter rail (existing); component = `MultiSelect` (design system "a
  choice of many"); reference = the Location filter's Unknown entry in the same file
  (`locationChoices`). Build `modChoices` with `useMemo`: `options.mods` mapped to
  `{ value, label }`, `UNKNOWN_MOD` (import from `@shared/servers/list-filter`) labelled
  `t('common.label.unknown')`, always last; if `filter.mod` contains `UNKNOWN_MOD` and `options.mods`
  lacks it, append it (a selected choice stays uncheckable). No new styling, no new i18n key.
  Renderer test: "the mod filter offers Unknown last and checking it writes the unknown token".
  Flow `servers-multi-filter.mjs`: add responder E (`mod: ''` → empty `gamename`, map `q2dm8`,
  deathmatch) to `setup`, `responders` and `visibleLabels`; update every full-list expectation to
  include E. Seed a chip `{ id: 'seed-unknown-mod', name: 'Unknown mod', criteria: { ...NO_CRITERIA,
mod: [''] } }`. New steps (literal `step()` names): "the mod filter offers Unknown last" (options end with
  `Unknown`); "Unknown alone shows only the server without a mod" (→ `['E']`); "Unknown with ctf
  shows servers matching either" (→ `['D','E']`); "a quick filter saves Unknown and restores it"
  (save as `Unknown or CTF`, `state.json` criteria.mod sorted equals `['', 'ctf']`, clear, apply the
  chip → Unknown and ctf checked, rows `['D','E']`); "a stored Unknown chip restores Unknown"
  (clear, apply seeded `Unknown mod` → Unknown checked, rows `['E']`).
  Flow `servers-lan-mode.mjs`: one step "the Unknown mod choice applies to the LAN list" after the
  LAN search step — in Online mode set the Mod
  filter to `['Unknown']` (the dead manual server shows a dash), switch to LAN: the LAN row (baseq2)
  is hidden (no-match panel); add `baseq2`: the LAN row shows; clear filters. CHANGELOG under
  `## Unreleased` / `### Added`: "- **Servers** — The Mod filter offers Unknown for servers whose mod
  the launcher cannot tell."

## Model Hints

Review: → default

## Acceptance Tests

- AC1 → e2e `scripts/flows/servers-multi-filter.mjs` › step "the mod filter offers Unknown last"; unit `src/renderer/src/modules/servers/ServerListFilterBar.test.tsx` › "the mod filter offers Unknown last and checking it writes the unknown token"; unit `src/shared/servers/list-filter.test.ts` › "the mod filter options offer Unknown" › "Unknown is listed last, and only when a row has no mod"
- AC2 → e2e `scripts/flows/servers-multi-filter.mjs` › step "Unknown alone shows only the server without a mod"; unit `src/shared/servers/list-filter.test.ts` › "the unknown mod keeps only rows without a mod"
- AC3 → e2e `scripts/flows/servers-multi-filter.mjs` › step "Unknown with ctf shows servers matching either"; unit `src/shared/servers/list-filter.test.ts` › "the unknown mod together with a named mod keeps rows matching either"
- AC4 → e2e `scripts/flows/servers-multi-filter.mjs` › steps "a quick filter saves Unknown and restores it" and "a stored Unknown chip restores Unknown"; unit `src/main/modules/servers/persisted.test.ts` › "a quick filter with the unknown mod loads back with it"
- AC5 → e2e `scripts/flows/servers-lan-mode.mjs` › step "the Unknown mod choice applies to the LAN list" (Online is AC1–AC4's flow)

## Done

The Servers Mod filter offers an "Unknown" choice (last, only while a server without a mod is listed or Unknown is selected) for servers shown with "-", alone or any-of with named mods; quick filters store it as the mod token `''` and restore it. The filter engine (`UNKNOWN_MOD` in `list-filter.ts`) is mode-agnostic, so Online and LAN behave the same.

Change type: feat

Commit message: `366: filter servers by unknown mod (Unknown choice in the Mod filter, alone or with other mods, saved in quick filters, Online and LAN)`

Decisions:

- The entry is labelled with `common.label.unknown` ("Unknown"), the Location filter's key, not a literal "-": it stands for the rows that show "-".
- `distinctSorted` now skips `''` as well as `undefined`, so a row with an empty map name no longer yields a nameless Map option (a side effect, accepted: such an option selected nothing useful).
- The `servers-lan-mode` step proves AC5 on the LAN row only (named mod hidden under Unknown, shown with Unknown+baseq2); a mod-less LAN row and a quick filter in LAN are covered by the shared engine, not a separate flow (per the sprint decision).
- Not fixed (nit): `useMemo` in the bar never holds because `ServersView` passes a fresh `filterOptions(entries)` each render; `list-sort.ts` still treats `''` as a known mod (unreachable, the scanner maps empty to `undefined`); the option-texts read in the flow resembles `servers-location-filter.mjs`'s local `optionTexts` (not a verbatim copy).
- The AC1 test line named a non-existent unit test; the line now names the real one.

Verification (narrow gate, `node_modules` is the Windows install, so commands ran through `cmd.exe`): build, typecheck, lint, prettier, design-scan green (one DS-C1 hit at `ServerListFilterBar.tsx:69` on an untouched line). `npx vitest run --changed HEAD`: 44 files / 564 tests green. `npm run ui:flows -- --affected scripts/flows/servers-multi-filter.mjs scripts/flows/servers-lan-mode.mjs --parallel=4 --shard=k/8`, k = 1..8: 29 flows green, both named flows among them. Clean-agent review: PASS, one cycle; the fixes (D3) were re-verified with the servers vitest folders (428 tests), typecheck, lint, prettier and both flows, not with the 8 slices. Full regression gate pending (the sprint's).

AC to test as verified: AC1 flow step "the mod filter offers Unknown last" + `ServerListFilterBar.test.tsx` "the mod filter offers Unknown last and checking it writes the unknown token" + `list-filter.test.ts` "Unknown is listed last, and only when a row has no mod"; AC2 flow step "Unknown alone shows only the server without a mod" + `list-filter.test.ts` "the unknown mod keeps only rows without a mod"; AC3 flow step "Unknown with ctf shows servers matching either" + `list-filter.test.ts` "the unknown mod together with a named mod keeps rows matching either"; AC4 flow steps "a quick filter saves Unknown and restores it" and "a stored Unknown chip restores Unknown" + `persisted.test.ts` "a quick filter with the unknown mod loads back with it"; AC5 `servers-lan-mode` step "the Unknown mod choice applies to the LAN list". No manual residue.

tiers: D 3 / hard 0 · review default · cycles 1 · agents 5
