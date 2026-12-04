---
id: 332
title: Server and demo lists keep their name column
status: done # draft -> ready -> in-progress -> done
kind: feature # feature | debt — debt counts against the profile's tech-debt-limit
created: 2026-12-02
---

## Requirement

In Servers and Demos the name column collapses to zero width because the fixed-width column templates are wider than the list pane. Names are unreadable, a badge overlaps the copy button, and at 940 the list is cut off.

Source: design review [2026-12-02 baseline](../design/reviews/2026-12-02-baseline.md). Rules: DS-A2 in the [design system](../design/README.md). Screens: Servers, Demos.

## Acceptance Criteria

- [x] **AC1** — At 1280x800 and 940x620 every Servers row shows its name and address; the name column shrinks last.
- [x] **AC2** — Secondary columns (location, ping, record) hide below `lg` instead of squeezing the name.
- [x] **AC3** — The copy button and the "Waiting for an opponent" badge do not overlap.
- [x] **AC4** — Demo rows show their name and are no taller than a Servers row at 1280x800.
- [x] **AC5** — At 940 the detail pane keeps its `w-80` width and its empty state is fully visible.

## Open Questions

## Decisions (Sprint)

- **AC2's `lg` is the list's own width, not the viewport:** columns hide by a container query on the list column (`@container/list`), because the fixed filter column and detail pane make the list ~41rem at 1280 and ~20rem at 940, and a viewport breakpoint would squeeze the name again in 1024–1279 px windows.
- **"Shrinks last" = an 8rem floor:** the name column is `minmax(8rem,1fr)` and every tier's breakpoint is computed so it never goes below 128 px; that makes AC1 measurable.
- **Servers priority:** always name (+ address, badges), copy, players; next mod and map; last location and ping — all seven show at 1280, so "hide below lg" holds literally.
- **At 940 Servers also hides mod and map:** a 20rem list cannot hold them beside an 8rem name; their values stay in the detail pane.
- **Demos priority:** always checkbox and name; next map, date, mod and the favourite/rating controls (shown at 1280); last sides and duration (wider windows only): a ~36rem list cannot hold all six data columns, and date stays at 1280 because it is the natural sort; sides and duration remain in the detail pane.
- **A hidden column loses its sort header only while it is hidden:** the persisted sort and its status-line caption are unchanged, so no sort state is lost.
- **The detail pane is `w-80` at every width in both views and the watchlist (DS-A2), side by side, with the `@4xl` stacked layout removed:** one width, as the archetype and AC5 prescribe.
- **The Demos stage mode keeps its 32rem docked detail:** it is not the browser layout, no AC covers it, and the stage flows pin it.
- **The copy button becomes `IconButton size="sm"` in its own 1.75rem column right after the name, and the name cell clips (`overflow-hidden`):** a badge wider than the cell is cut at the cell edge and can never cross the button (AC3). The 28 px dense floor in CLAUDE.md's Deviations covers the size.
- **One row height for both lists, 56 px (`min-h-14`):** Servers rows grow from 48 to 56 px, the demo row's inline `minHeight: 56` becomes the class, and its badge line no longer wraps, so it stays at `DEMO_ROW_HEIGHT` (the virtualizer's constant) — AC4 becomes "demo row = 56 px ≤ Servers row".
- **DS-A2's "name column shrinks first" is corrected to "shrinks last":** AC1 is the newer requirement; the `browser` reference screen follows.
- **The detail-pane classes move to `src/renderer/src/lib/browser-layout.ts`:** the list/detail split exists twice (`ServersView`, `ReplaysView`), so it is extracted rather than written a third time.
- **Proof extends existing flows (`servers-row-markers`, `replays-detail-always-shown`) instead of adding new ones:** the first already seeds a waiting-for-opponent row, the second opens on the empty detail pane.
- **Out of scope:** `PageHeader`, `SegmentedControl`, `DataTable` sort headers, `SearchField`, the filter-bar `Checkbox` override and off-tier radii from the same review (other stories).

## Plan

Width budget (window − rail 76 − filter column 225 − detail `w-80` 320): list ≈ 658 px at 1280,
≈ 318 px at 940. Inside a row: scrollbar gutter 10 + row padding/edge 30 + gaps.

1. **Servers (D1).** `list-grid.ts` turns `SERVER_LIST_GRID` into three literal tiers on the
   list container plus a per-column visibility map that header and row both read. `ServerRow`:
   copy `sm`, name cell clips, `min-h-14`, ping cell gets a test id. `ServerListHeader` hides the
   same columns. `ServersView`: list column becomes `@container/list`, list + `w-80` detail side
   by side (list tab and watchlist), via new `lib/browser-layout.ts`. Proof: unit alignment test
   + a geometry step in `servers-row-markers.mjs` at 1280 and 940.
2. **Demos (D2).** Same shape for `DEMO_LIST_GRID`/`DemoRow`/`DemoListHeader`; the quick-controls
   cell is placed from the grid's end (column indexes shift when columns hide). `ReplaysView`
   drops the stacked `@4xl` split for list + `w-80` detail; stage mode untouched. Proof: unit
   alignment test + a geometry step in `replays-detail-always-shown.mjs`.
3. **Docs (D3).** Design README DS-A2 + inventory rows, `browser` reference screen,
   `servers-module.md`, `replays-module.md`, CHANGELOG.

Order: D1 → D2 (uses D1's `lib/browser-layout.ts`) → D3.

## Deliverables

- **D1 — The Servers list keeps its name column at every width; the detail pane sits beside it at `w-80`.**
  Archetype DS-A2 Browser, reference `src/renderer/design/archetypes.tsx` `BrowserScreen` (list
  `min-w-0 flex-1`, detail `section w-80 shrink-0 border-l`). Need → component: row actions stay
  `IconButton` (copy, `size="sm"`, `label` unchanged); status words stay `Badge`; no new control.
  Files: `src/renderer/src/modules/servers/list-grid.ts`, `ServerRow.tsx`, `ServerListHeader.tsx`,
  `ServersView.tsx`, `ServerRow.test.tsx` (all under `src/renderer/src/modules/servers/`), new
  `src/renderer/src/lib/browser-layout.ts`, `scripts/flows/servers-row-markers.mjs`.
  - New `lib/browser-layout.ts`: `export const BROWSER_DETAIL_PANE = 'w-80 shrink-0 min-h-0
    overflow-y-auto border-l border-line bg-panel/40'` (doc comment: DS-A2, the one detail-pane
    width of every browser list; story 332). D2 reuses it — do not write the classes inline.
  - `ServersView.tsx`: delete `detailSplit`; the list tab's body becomes `flex h-full min-h-0`
    with the list column (`servers-list-column`) `@container/list flex min-h-0 min-w-0 flex-1
    flex-col` and the local `DetailPane` (keep its `tabIndex={0}`) on `BROWSER_DETAIL_PANE`. The
    watchlist tab gets the same: list `min-w-0 flex-1`, `DetailPane` only while
    `watchlistDetailAddress !== null`. No `@4xl` class remains in the file.
  - `list-grid.ts`: base `grid items-center gap-x-2 border-l-2 pr-4 pl-3` plus three **literal**
    templates (Tailwind must see each string): tier 0 `grid-cols-[minmax(8rem,1fr)_1.75rem_4rem]`
    (name, copy, players); tier 1 at `@min-[29rem]/list:` adds mod, map
    (`minmax(8rem,1fr)_1.75rem_5rem_4rem_5.5rem`); tier 2 at `@min-[40rem]/list:` adds location,
    ping (`minmax(8rem,1fr)_1.75rem_6.5rem_5rem_4rem_5.5rem_3.5rem`, DOM order name, copy, location,
    mod, players, map, ping). Rule for any width change: a tier's breakpoint ≥ its fixed columns +
    gaps + 40 px (gutter and row padding) + 8rem; tier 2 must stay ≤ 40rem so all columns show at
    1280. Export `SERVER_COLUMN_VISIBILITY: Record<'location'|'mod'|'map'|'ping', string>` (e.g.
    `'hidden @min-[40rem]/list:block'`); update the file's doc comment.
  - `ServerRow.tsx`: each secondary cell takes its class from `SERVER_COLUMN_VISIBILITY`; ping cell
    gets `data-testid="servers-row-ping"`; name cell `min-w-0 overflow-hidden`; row and inner
    `role="button"` `min-h-12` → `min-h-14`; copy `IconButton` `size="md"` → `size="sm"`, still
    `col-start-2 row-start-1`. `ServerListHeader.tsx`: the location/mod/map/ping sort buttons take
    the same visibility classes.
  - Test in `ServerRow.test.tsx`: › "the header and a row hide the same columns at every list
    width" — render `ServerListHeader` and a `ServerRow`; the n-th header cell and the n-th row cell
    carry the same `hidden`/`@min-[…]` classes for every column.
  - Flow `scripts/flows/servers-row-markers.mjs`: new step after the AC6 waiting-marker step (no
    row selected yet), named "every row keeps its name, address and copy button clear at 1280x800
    and 940x620". Use `resize` from `scripts/lib/harness.mjs` (as `title-bar-min-width.mjs` does);
    at each size, for every `servers-row-*` row: name cell (first child of the `role="button"`)
    width ≥ 128 px; the address span has width > 0; row height ≥ 56 px; the list scroller's
    `scrollWidth ≤ clientWidth`; the `servers-row-copy-<A>` rect and `servers-row-waiting-<A>` rect
    do not intersect; `servers-detail-empty`'s rect lies inside the window and inside the detail
    pane, whose width is 320 ± 1 px. At 1280 `servers-row-location`/`servers-row-ping` and
    `servers-sort-location`/`servers-sort-ping` are visible; at 940 they and `servers-sort-mod`/
    `servers-sort-map` are hidden. Resize back to 1280x800 before the flow's remaining steps.
  - `node scripts/design-scan.mjs <touched renderer files>` adds no hit.

- **D2 — The Demos list keeps its name column; rows stay 56 px; the detail pane sits beside it at `w-80`.**
  Archetype DS-A2, same reference and need → component as D1 (row controls unchanged: the
  favourite `IconButton size="sm"`, the 24 px rating select covered by CLAUDE.md's deviation).
  Files: `src/renderer/src/modules/replays/list-grid.ts`, `components/DemoRow.tsx`,
  `components/DemoListHeader.tsx`, `ReplaysView.tsx`, `components/DemoListHeader.test.tsx` (all
  under `src/renderer/src/modules/replays/`), `scripts/flows/replays-detail-always-shown.mjs`.
  Reuse `BROWSER_DETAIL_PANE` from `src/renderer/src/lib/browser-layout.ts` (D1).
  - `ReplaysView.tsx`: in browse mode the list pane (`replays-list-pane`, keeps `p-5`) becomes
    `@container/list min-w-0 flex-1` beside the detail pane (`replays-detail-pane`) on
    `BROWSER_DETAIL_PANE`; delete the `@4xl` stacked grid and the `border-t @4xl:…` classes.
    **Stage mode stays as it is:** list hidden, the wrapper `w-[32rem] shrink-0` (or `hidden` with
    nothing selected), detail filling it with `border-l`. Update `detailSplit`'s doc comment or
    delete the helper if both modes no longer need it.
  - `list-grid.ts`: base `grid items-center gap-x-2 border-l-2 pr-4 pl-3`; DOM order checkbox,
    name, map, mod, sides, date, duration, quick controls. Tier 0 `grid-cols-[1.5rem_minmax(8rem,1fr)]`;
    tier 1 at `@min-[36rem]/list:` adds map, mod, date, quick controls
    (`1.5rem_minmax(8rem,1fr)_5rem_4.5rem_7rem_5rem`, measure the `dateStyle: medium, timeStyle:
    short` date and widen if it truncates); tier 2 at `@min-[48rem]/list:` adds sides and duration.
    Same breakpoint rule as D1 (container = the pane's content box, so `p-5` is already excluded);
    tier 1 must be active at 1280. Export `DEMO_COLUMN_VISIBILITY` for map, mod, sides, date,
    duration, quick; keep `DEMO_ROW_HEIGHT = 56`.
  - `DemoRow.tsx`: cells take `DEMO_COLUMN_VISIBILITY`; the quick-controls cell and its subgrid
    placeholder hide with tier 0 and the outer cell moves from `col-start-8` to an end-relative
    placement (`col-[-2/-1] row-start-1`) because hidden columns shift indexes; `style={{
    minHeight: 56 }}` → `min-h-14`; the badge line `flex-wrap` → `flex-nowrap overflow-hidden` and
    the name cell `min-w-0 overflow-hidden`, so a row never grows past 56 px. ArrowRight into a
    hidden quick control is a no-op. `DemoListHeader.tsx`: the same visibility per sort button.
  - Test in `DemoListHeader.test.tsx`: › "the header and a row hide the same columns at every list
    width" (render header + `DemoRow`, compare classes per column, as in D1).
  - Flow `scripts/flows/replays-detail-always-shown.mjs`: extend the opening step "the pane is
    beside the list and empty before any demo is chosen" with a new step after it, "demo rows keep
    their name and the pane keeps w-80 at 1280x800 and 940x620": at each size (`resize` from
    `scripts/lib/harness.mjs`) every `replays-demo-row` is 56 ± 1 px tall (the Servers row
    minimum), its `replays-demo-name` cell's parent is ≥ 128 px wide, the list does not scroll
    horizontally, `replays-detail-pane` is 320 ± 1 px wide and `replays-detail-empty`'s rect lies
    inside the window and the pane; `replays-demo-date` is visible at 1280 and hidden at 940.
    Resize back to 1280x800 before the existing width-stability steps.
  - Existing flows that read a cell now hidden at 1280 (`replays-demo-sides`,
    `replays-demo-duration`, e.g. in `replays-demo-rows.mjs`, `replays-filter-search.mjs`) read it
    without a visibility wait or from the detail pane — fixed in the flow, not the product
    (docs/UI-VERIFICATION.md#what-a-flow-may-assert). Run the stage flows (`replays-stage*.mjs`)
    to prove the stage dock is unchanged.

- **D3 — The design system and module docs describe the rule.**
  Files: `docs/design/README.md`, `src/renderer/design/archetypes.tsx`,
  `docs/systems/servers-module.md`, `docs/systems/replays-module.md`, `CHANGELOG.md`.
  - README DS-A2: replace "940 px: the same three columns; the list's name column shrinks first."
    with "940 px: the same three columns; the name column shrinks last (8rem floor) and secondary
    columns hide by the list's own width (`@container/list`), detail pane `w-80` at every width."
    Inventory rows Servers/Demos: drop the "name column collapses …" and "loses its name column
    … overlaps the copy button" notes.
  - `archetypes.tsx` `BrowserScreen`: list column `@container/list`, grid
    `grid-cols-[minmax(8rem,1fr)_4rem]` with map and mod hidden below `@min-[29rem]/list` (header
    and rows); `scripts/design-reference.test.mjs` stays green.
  - `servers-module.md` / `replays-module.md`: one sentence each — the detail pane sits beside the
    list at `w-80` (stage mode: 32rem dock), columns hide by list width via `list-grid.ts`.
  - `CHANGELOG.md` `## Unreleased` › `### Fixed`: "- Server and demo lists keep names readable at
    every window size; the detail pane stays beside the list."

## Model Hints

- D2 → deliverable-hard — `ReplaysView` shares one wrapper between browse and stage modes, and
  about ten stage flows measure that geometry: moving browse to a `w-80` side pane must leave the
  32rem stage dock and the virtualizer's 56 px row constant exactly as they are.
- Review: → default

## Acceptance Tests

- AC1 → e2e `scripts/flows/servers-row-markers.mjs` › "every row keeps its name, address and copy
  button clear at 1280x800 and 940x620"
- AC2 → e2e `scripts/flows/servers-row-markers.mjs` › "every row keeps its name, address and copy
  button clear at 1280x800 and 940x620" (location/ping) and e2e
  `scripts/flows/replays-detail-always-shown.mjs` › "demo rows keep their name and the pane keeps
  w-80 at 1280x800 and 940x620" (record/date); unit
  `src/renderer/src/modules/servers/ServerRow.test.tsx` › "the header and a row hide the same
  columns at every list width" and `src/renderer/src/modules/replays/components/DemoListHeader.test.tsx`
  › "the header and a row hide the same columns at every list width"
- AC3 → e2e `scripts/flows/servers-row-markers.mjs` › "every row keeps its name, address and copy
  button clear at 1280x800 and 940x620"
- AC4 → e2e `scripts/flows/replays-detail-always-shown.mjs` › "demo rows keep their name and the
  pane keeps w-80 at 1280x800 and 940x620" (56 px demo row) with
  `scripts/flows/servers-row-markers.mjs` › same step as AC1 (Servers row ≥ 56 px)
- AC5 → e2e `scripts/flows/servers-row-markers.mjs` › "every row keeps its name, address and copy
  button clear at 1280x800 and 940x620" and `scripts/flows/replays-detail-always-shown.mjs` ›
  "demo rows keep their name and the pane keeps w-80 at 1280x800 and 940x620"

Coverage: AC1 D1 · AC2 D1+D2 · AC3 D1 · AC4 D1 (Servers 56 px) + D2 · AC5 D1+D2. Docs: D3.

## Done

Change type: fix

Server and demo lists keep an 8rem name column at every width: columns hide by the list's own width (`@container/list`, literal tiers in each `list-grid.ts`), the detail pane is `w-80` beside the list (`lib/browser-layout.ts`), rows are 56 px, the copy button sits in its own clipped-name column. Docs, DS-A2 and the `browser` reference updated.

Commit message: 332: server/demo lists keep name column (container-query tiers, w-80 detail pane)

Verification (narrow gate): build, typecheck, lint green; `vitest --changed HEAD` 73 files green (both "the header and a row hide the same columns at every list width" tests ran); `ui:flows --affected` (shards 1/2, 2/2) ran servers-row-markers and replays-detail-always-shown green, 21 other flows red only for a missing `build:dev` and green on re-run; `ui:verify` green after `build:dev`; stage flows green. design-scan: only the pre-existing DS-C1 raw sort button (re-indented by the wrapper div).
AC → test: AC1/AC3 servers-row-markers "every row keeps its name, address and copy button clear at 1280x800 and 940x620"; AC2 same step + replays-detail-always-shown "demo rows keep their name and the pane keeps w-80 …" + the two unit tests; AC4 both flows; AC5 both flows. All passed. No manual residue.

Decisions:
- Demos breakpoints 38.25rem / 50.25rem (date column 9.25rem; "Sep 28, 2026, 5:18 PM" measures ~145 px), per the plan's breakpoint rule; badge line `whitespace-nowrap` so a badge cannot wrap in a row.
- Axe `scrollable-region-focusable` at the narrower detail pane: `tabIndex={0}` on the browse-mode Replays detail pane and on the stats table wrapper (`role="region"`, existing `replays.detail.stats.title` label) in `DemoStatsPanel.tsx`.
- `replays-detail-always-shown.mjs` left the legacy sleep allowlist (`repo-hygiene.test.mjs`); `makeDemoRow` added to `test-support/fixtures.ts`.
- Header sort buttons of hidden columns are wrapped in a div carrying the visibility classes (a `block` class on the flex button would break its layout).
Unfixed findings: on a favourited + rated demo row the quick cell (~130 px) overflows its 5rem column and overlaps the date at 1280 (the old layout had the same width; not an AC); mid tiers (29-40rem Servers, 38-50rem Demos) have no flow, only the 1280/940 widths; unit tests compare class tokens only; favourite/rating controls are not keyboard-reachable while their column is hidden (accepted decision); geometry helpers duplicated in the two flows; the AC3 copy/waiting check is guarded by `r.copy && r.waiting`.

tiers: D 3 / hard 1 · review default · cycles 1 · agents 9
