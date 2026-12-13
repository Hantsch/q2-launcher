---
id: 384
title: The server list has no gamemode filter
status: done # draft -> ready -> in-progress -> done
kind: feature
prototypes: none
created: 2026-12-12
---

## Requirement

The server list's gamemode filter does not work, so it goes: no gamemode filter in the filter
bar, and saved quick filters keep working without it.

Context:

- User feedback, 2026-12-12: "gamemode quick filter does not work, either remove it or fix it" —
  the user chose removal (A008).
- `ServerListFilterBar.tsx`, `QuickFilterChipMenu.tsx`; quick filters save mod, gamemode, map,
  ping limit and quick toggles (story 366 extended them). The gamemode column, if any, is not in
  scope.

## Acceptance Criteria

- [x] **AC1** — The Servers filter bar offers no gamemode filter, Online and LAN.
- [x] **AC2** — A quick filter saved earlier with a gamemode still loads and applies its other
      criteria; the gamemode part is ignored.
- [x] **AC3** — Saving a quick filter no longer stores a gamemode, and the "set a criterion first"
      hint no longer names gamemode.

## Open Questions

- ~~If the server data carries no reliable gamemode, remove the filter instead? (Default: fix it; the
  repro decides in refine.)~~ answered → Decisions (Sprint) → A008

## Decisions (Sprint)

- **(User)** Fix or remove the gamemode filter: remove the gamemode filter.
- A saved quick filter whose only criterion was a gamemode is dropped on load, like any other
  criteria-less entry: the existing invariant is that a quick filter always carries a criterion, and
  a chip that applies nothing would mislead.
- The legacy `gamemode` key is stripped by the quick-filter criteria schema (a preprocess that
  deletes only that key) instead of loosening `.strict()`: every other unknown key must still be
  rejected, and the same schema guards the save payload, so a stray gamemode is never stored either.
- The list filter itself is renderer `useState` and never persisted, so only quick filters need a
  legacy path; the replays gamemode filter and the server row/detail gamemode markers stay.
- The save hint names every remaining criterion, location included ("Set a mod, location, map, ping
  limit or quick toggle first."): the old text already omitted location, and AC3 rewrites the line.
- AC1's LAN half is the same `ServerListFilterBar` instance as Online (no mode-specific fields), so
  one component test proves both; the LAN flow gets one assertion step rather than a new flow.
- Flows that seed quick filters with `gamemode: null` (location, multi, ping filters) stay
  untouched: the stripped legacy key keeps them valid, and editing them is churn.

## Plan

1. Renderer first (compiles against the unchanged filter type): drop the gamemode `Select` and
   `GAMEMODE_OPTIONS` from `ServerListFilterBar.tsx`, reword `servers.quickFilter.saveNeedsCriteria`,
   update its component test, the two flows that touch the field, the systems doc and CHANGELOG.
2. Shared + main: remove `gamemode` from `ServerListFilter`/`EMPTY_SERVER_LIST_FILTER`/
   `isFilterActive`/`matchesFilter` and from `criteriaOf`/`hasCriteria`/`sameCriteria`; the
   `quickFilterCriteriaSchema` strips a legacy `gamemode` key before `.strict()` and stops
   declaring it. A legacy entry with other criteria loads without it; a gamemode-only entry has no
   criteria left and is dropped by the existing `refine(hasCriteria)`.
3. The quick-filters flow seeds its "Waiting" chip with a legacy `gamemode: 'ctf'` that would hide
   row A if it still applied, and checks a freshly saved entry in state.json carries no gamemode.

Untouched: server row/detail gamemode badges, `servers.gamemode.*` and `common.label.gamemode`
keys (still used there), list sort, the replays gamemode filter.

## Deliverables

- **D1 — The filter bar has no gamemode select (renderer, flows, docs).**
  Files: `src/renderer/src/modules/servers/ServerListFilterBar.tsx` (remove the gamemode `Field`/
  `Select`, `gamemodeOptions`, `GAMEMODE_OPTIONS` and the `ServerGamemode` import; fix the component
  doc comment that lists "mod/gamemode/map selects"), `ServerListFilterBar.test.tsx` (delete the
  "gamemode select writes the selected gamemode" test; add "the filter bar offers no gamemode
  filter" — no `servers-filter-gamemode` testid and no field labelled Gamemode; extend the existing
  "save as quick filter is disabled with a reason…" test to assert the reason does not mention
  gamemode), `src/renderer/src/modules/servers/locale/en.json`
  (`saveNeedsCriteria` → "Set a mod, location, map, ping limit or quick toggle first."), the i18n
  snapshot `src/renderer/src/i18n/__snapshots__/en.bundle.json` (regenerate),
  `scripts/flows/servers-filter-search.mjs` (replace the step "AC1: gamemode=ctf shows D only" with
  a step "the filter bar offers no gamemode filter" asserting `servers-filter-gamemode` has count 0;
  drop gamemode from the header comment and final summary), `scripts/flows/servers-lan-mode.mjs`
  (one step after switching to LAN: "the LAN filter bar offers no gamemode filter", same count-0
  assertion), `docs/systems/game-browser.md` (remove gamemode from the filter lists at ~l.419 and
  GB-L5 ~l.761; markers and sort keep it), `CHANGELOG.md` under `## Unreleased` › `### Removed`:
  "- Servers: the gamemode filter is gone — it never matched reliably."
  UI: a removal inside the existing filter column archetype (`docs/design/README.md`, reference
  `ServerListFilterBar`); no new component or token. `common.label.gamemode` and
  `servers.gamemode.*` stay — the detail header and row badges use them.
- **D2 — The filter model and quick filters forget gamemode (shared + main).**
  Files: `src/shared/servers/list-filter.ts` (remove `gamemode` from `ServerListFilter`,
  `EMPTY_SERVER_LIST_FILTER`, `isFilterActive`, `matchesFilter`, and the `ServerGamemode` import),
  `src/shared/servers/list-filter.test.ts`, `src/shared/servers/quick-filters.ts` (`criteriaOf`,
  `hasCriteria`, `sameCriteria`), `src/shared/servers/quick-filters.test.ts`,
  `src/shared/modules/servers.ts` (`quickFilterCriteriaSchema`: wrap in a `z.preprocess` that, for a
  plain object, returns a copy without the `gamemode` key, then the `.strict()` object without a
  `gamemode` field; remove `serverGamemodeSchema` if nothing else uses it — keep `ServerGamemode`
  the type, rows still use it), `src/main/modules/servers/persisted.test.ts`,
  `src/main/modules/servers/quick-filter-entries.test.ts` (drop `gamemode` from fixtures; the
  "Bad mode" `gamemode: 'bogus'` case becomes a different invalid field or goes),
  `scripts/flows/servers-quick-filters.mjs` (drop `gamemode` from `NO_CRITERIA`; seed `seed-waiting`
  with a legacy `gamemode: 'ctf'` next to `waitingForOpponent: true` — row A is opentdm, gamemode
  unknown, so it only shows if the gamemode part is ignored; add a step after "AC7: a chip whose mod
  no row carries…" named "a quick filter saved with a gamemode still applies its other criteria":
  click the Waiting chip, assert the visible rows are exactly server A (one known player), then
  clear; in the "save as Base duels" step assert the saved state.json entry's criteria has no
  `gamemode` key).
  New tests: persisted — "a legacy quick filter with a gamemode loads without it and keeps its other
  criteria"; persisted — "a quick filter whose only criterion was a gamemode is dropped";
  quick-filters — "criteria carry no gamemode" (`criteriaOf` of a filter → no `gamemode` key);
  servers.ts schema (in `persisted.test.ts` or the existing schema test next to it) — "a save
  payload with a gamemode is stored without it" (`quickFiltersSave` payload schema parse drops it).

## Model Hints

- D1 → default.
- D2 → default.
- Review: → default

## Acceptance Tests

- AC1 → component `src/renderer/src/modules/servers/ServerListFilterBar.test.tsx` › "the filter bar
  offers no gamemode filter" (one component for Online and LAN); e2e
  `scripts/flows/servers-filter-search.mjs` › step "the filter bar offers no gamemode filter"
  (Online); e2e `scripts/flows/servers-lan-mode.mjs` › step "the LAN filter bar offers no gamemode
  filter". (D1)
- AC2 → unit `src/main/modules/servers/persisted.test.ts` › "a legacy quick filter with a gamemode
  loads without it and keeps its other criteria" and › "a quick filter whose only criterion was a
  gamemode is dropped"; e2e `scripts/flows/servers-quick-filters.mjs` › step "a quick filter saved
  with a gamemode still applies its other criteria" (legacy `gamemode: 'ctf'` seed; applying it
  still shows row A). (D2)
- AC3 → unit `src/shared/servers/quick-filters.test.ts` › "criteria carry no gamemode"; unit
  `src/main/modules/servers/persisted.test.ts` › "a save payload with a gamemode is stored without
  it"; component `ServerListFilterBar.test.tsx` › "save as quick filter is disabled with a reason
  without criteria or at the cap" (reason has no gamemode); e2e
  `scripts/flows/servers-quick-filters.mjs` › step "AC2: save as \"Base duels\" -> the chip
  appears, pressed, and state.json holds it" (saved criteria has no gamemode key). (D1 hint, D2
  storage)

## Done

Removed the gamemode filter from the server list filter bar (Online and LAN share the component) and
from the shared filter model and quick-filter criteria. A legacy quick filter with a gamemode loads
without it and keeps its other criteria; a gamemode-only one is dropped; saving stores no gamemode.

Change type: fix
Commit message: 384: remove the server list gamemode filter, legacy quick filters ignore it

Verification: narrow gate. build, typecheck, lint green; design scan: one pre-existing hit on an
untouched line (ServerListFilterBar.tsx:63). Unit/component: `vitest run --changed HEAD` 211 files /
2247 tests green. e2e: `ui:flows -- --affected <3 flows> --shard 1/2 and 2/2` green after one fix (below).
Review: default tier, PASS, no findings fixed.
AC1: ServerListFilterBar.test.tsx "the filter bar offers no gamemode filter"; flows servers-filter-search + servers-lan-mode count-0 steps - passed.
AC2: persisted.test.ts legacy-load and gamemode-only-dropped tests; flow servers-quick-filters step - passed.
AC3: quick-filters.test.ts "criteria carry no gamemode"; persisted.test.ts save-payload test; component save-reason test; flow Base duels step - passed.
No manual residue.

Decisions:

- The new quick-filters flow step cleared the filter state the rename/delete steps expect (Ghost mod pressed); it re-presses the Ghost chip afterwards.
- Env note: local Node 22 cannot start vitest's renderer (jsdom/undici) workers; the suite was run under Electron's Node 24.22.1 (`ELECTRON_RUN_AS_NODE=1 electron vitest.mjs`), where it is green.

tiers: D 2 / hard 0 · review default · cycles 0 · agents 4
