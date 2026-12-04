---
id: 334
title: Mods shows loading, empty and filled states
status: done # draft -> ready -> in-progress -> done
kind: feature # feature | debt — debt counts against the profile's tech-debt-limit
created: 2026-12-02
---

## Requirement

The Mods pane under the header is blank while loading and in the fixture: no skeleton, no empty state. The header and radii also depart from the collection archetype.

Source: design review [2026-12-02 baseline](../../design/reviews/2026-12-02-baseline.md). Rules: DS-S1, DS-S2, DS-A1, DS-T6, DS-T7, DS-C2 in the [design system](../../design/README.md). Screens: Mods.

## Acceptance Criteria

- [x] **AC1** — While the mod list loads, the pane shows a skeleton in the shape of the tile grid.
- [x] **AC2** — When there are no mods, the pane shows an `EmptyState` with its one action.
- [x] **AC3** — With mods, tiles use `rounded-md` and the flame glow marks only the active item.
- [x] **AC4** — The installation is one status line under the page header, not a boxed card.
- [x] **AC5** — The detail panel's native select is the kit `Select` in a `Field`.

## Open Questions

## Decisions (Sprint)

- **"Loading" lasts until the list has arrived, and while no tile exists, until the catalog has settled too** — otherwise the empty state flashes before catalog tiles appear, which is the blank-then-jump DS-S2 forbids; once game-directory tiles exist they show while the catalog is still loading (today's behaviour).
- **The empty state's one action is a primary "Check again" that re-reads the list and the catalog** — an empty pane means no game directories and no catalog entries, and re-reading is the only remedy the view owns (a mod folder copied in, or the catalog back online); a reload keeps the empty state on screen (`useModuleQuery` keeps data), so there is no flicker.
- **Mods moves into the collection frame (`mx-auto max-w-5xl space-y-4 p-6`, `PageHeader` without `strip`)** — the design system lists Mods (catalog) under DS-A1, the review's finding #2 names the missing column, and story 336 left this layout work to 334 explicitly; the docked detail panel stays to the right of the scrolling column.
- **AC4 is already met by story 336** (the installation is the `PageHeader` status line) — 334 keeps it and proves it with the existing `page-header-geometry` flow instead of new code.
- **"The active item" on Mods is the selected tile** (the one whose detail panel is open) — Mods has no other active/default mod; the glow moves from the literal `shadow-[var(--shadow-flame)]` to the `shadow-flame` token, tiles already use `rounded-md` since story 344.
- **The version select uses the kit's default `md` size** — it sits beside the panel's `md` Install/Update buttons, and the detail pane is not a dense row.
- **The ui-verify `mods` screen waits for a settled pane with a 15 s budget** — the screen clicked and shot at once, which is why the review saw a blank pane; the catalog's fetch timeout is 10 s (`src/main/lib/content-repo.ts`) and ui-verify reaches the production catalog, so the 8 s click timeout is too short.
- **Out of scope:** ModTile's raw `<button>` (DS-C1, low; `SelectableRow`/card is a planned part), the error branch as an `EmptyState` with retry (DS-S3, not in the ACs) and title tracking (already `tracking-title`).
- **Changelog: fold into the existing `### Changed` line** "Every screen has the same page header; Mods shows its installation as one line." — one entry per feature (CLAUDE.md).

## Plan

Renderer-only story in the mods module plus its e2e coverage; no IPC change.

1. **D1 — ModsView states and frame** (`ModsView.tsx`): one scrolling column in the DS-A1 frame
   with `PageHeader` (no `strip`); branch order no installation → error → loading skeleton →
   empty state with "Check again" → tile grid. The skeleton reuses the grid's class constant so
   it has the grid's shape. New `ModsView.test.tsx`; ui-verify `mods` screen waits for a settled
   pane; `mods-view` flow clicks the empty state's action.
2. **D2 — tile glow token and detail select** (`ModTile.tsx`, `ModDetailPanel.tsx`): `shadow-flame`
   token only on the selected tile; the native version `<select>` becomes `Field` + `Select`.
3. **D3 — docs**: `docs/systems/mods-module.md`, the design doc's Mods inventory row and DS-C2
   count, the changelog line.

Order: D1, D2 (independent), D3 last. Run `page-header-geometry` after D1 — the flow selector may
not pick it for a ModsView-only diff (story 336's note).

## Deliverables

- **D1 — Mods pane shows a skeleton while loading, an empty state with one action, tiles otherwise; collection frame.**
  Archetype DS-A1 collection page; reference `#collection` (`src/renderer/design/archetypes.tsx` › `CollectionScreen`) and its live copy `src/renderer/src/views/LibraryView.tsx:56-60` (`h-full overflow-y-auto scrollbar-gutter-stable` › `mx-auto max-w-5xl space-y-4 p-6` › `PageHeader`). Need → component: title + installation status line → `PageHeader` (drop `strip`, keep the existing `subtitle` with `mods-installation-name`); loading → `Skeleton` (`components/ui/primitives`) in the tile-grid shape; empty → `EmptyState` with `actions` = one `Button variant="primary"` (DS-C9: at most one primary action).
  - `src/renderer/src/modules/mods/ModsView.tsx`: layout `<div className="flex h-full">` → left `<div className="min-h-0 min-w-0 flex-1 overflow-y-auto scrollbar-gutter-stable">` › `<div className="mx-auto max-w-5xl space-y-4 p-6">` holding `PageHeader`, the catalog notices and the pane body; `ModDetailPanel` stays the right sibling of the scroll column; dialogs unchanged. Hoist the grid class (`grid auto-rows-fr grid-cols-[repeat(auto-fill,minmax(18rem,1fr))] gap-4`) into a module constant used by both the grid and the skeleton.
  - Branch order: `!installation` → existing no-installation `EmptyState`; `failed` → existing alert; **loading** when `!ready || (tiles.length === 0 && catalog === null)` → `<div data-testid="mods-loading" role="status" aria-label={t('mods.loading')}>` with the grid constant and three placeholder cards, each a `Panel` (`overflow-hidden`) containing `Skeleton className="h-20 w-full"` (the banner) and a `p-5 space-y-2` block of `Skeleton` `h-5 w-2/3`, `h-3 w-1/3`, `h-3 w-full` (never add `rounded-*` to `Skeleton`: `cn` does not merge); **empty** when `tiles.length === 0` → existing `mods-empty` `EmptyState` plus `actions={<Button variant="primary" icon={<RefreshCw className="size-3.5" />} data-testid="mods-empty-check-again" onClick={() => { reload(); catalogQuery.reload() }}>{t('mods.empty.action')}</Button>}`; otherwise the tile grid. The catalog notices (`mods-catalog-unavailable`, `mods-catalog-as-of`) render only outside the loading state.
  - `src/renderer/src/modules/mods/locale/en.json`: `mods.loading` = "Loading mods…", `mods.empty.action` = "Check again"; update `src/renderer/src/i18n/__snapshots__/en.bundle.json` with them.
  - `scripts/lib/screens.mjs` › screen `mods`: after `click(page, 'nav-mods')`, wait (`const MODS_SETTLE_TIMEOUT_MS = 15_000`, with a one-line why: the catalog fetch may take its 10 s timeout) for `page.locator('[data-testid="mods-empty"], [data-testid^="mods-tile-"]').first()` to be visible.
  - `scripts/flows/mods-view.mjs`: in the empty-state step, assert `mods-empty-check-again` is visible and enabled, click it, and assert `mods-empty` is still visible with no `mods-tile-*` (the catalog fixture is `down`); add `mods-empty-check-again` to the selector header comment.
  - Test, new `src/renderer/src/modules/mods/ModsView.test.tsx` — mirror `src/renderer/src/modules/downloads/DownloadsView.test.tsx` (`vi.mock('./client', …)`, real `useLauncher.setState`) and seed the active installation the way `src/renderer/src/modules/servers/ServersView.test.tsx:190` does (`settings.activeInstallationId` + `installations` with `{ id, name, gameDirs: ['baseq2'] }`); mock `listMods`, `getCatalog`, `onInstallDecision` (returns an unsubscribe). Tests: › "while the mod list loads the pane shows the tile-grid skeleton, not a blank pane" (`listMods` pending: `mods-loading` present, no `mods-empty`, no tile); › "with no mods the empty state and its one action appear only once the catalog has settled" (`listMods` resolves `{ gameDirs: [], activeInstalls: [] }`, `getCatalog` pending → still `mods-loading`; resolve `{ ok: true, value: { status: 'unavailable' } }` → `mods-empty` with exactly one button, "Check again"; clicking it calls `listMods` and `getCatalog` again).
  - Verify: `npx vitest run src/renderer/src/modules/mods`, `npm run ui:flow -- mods-view`, `npm run ui:flow -- page-header-geometry` (Mods' header leaves the strip; the flow measures against the header's own padding and must stay green), `node scripts/design-scan.mjs src/renderer/src/modules/mods/ModsView.tsx` with no new hit. Flows need `build:dev` (Mods is dev-only).

- **D2 — Only the selected tile glows, from the token; the detail panel's version picker is the kit `Select` in a `Field`.**
  Need → component: choice of one version → `Field` + `Select` (`src/renderer/src/components/ui/controls.tsx`; `Select` takes `options: { value, label }[]`, default size `md`); active item glow → the `shadow-flame` utility (token `--shadow-flame` in `src/renderer/src/styles/index.css`, DS-T7).
  - `src/renderer/src/modules/mods/components/ModTile.tsx`: in the selected branch replace `shadow-[var(--shadow-flame)]` with `shadow-flame`; the unselected branch carries no `shadow-flame`; the article keeps `rounded-md`.
  - `src/renderer/src/modules/mods/components/ModDetailPanel.tsx` (~line 155): replace the `<label>` + raw `<select>` with `<Field label={t('mods.detail.installVersion')}><Select value={chosenVersion ?? catalog.pinned} onChange={(e) => setVersion(e.target.value)} data-testid="mods-detail-version-select" options={catalog.versions.map((v) => ({ value: v.version, label: v.version }))} /></Field>`; same render condition (`catalog.versions.length > 1 && !local`); no own classes on the control.
  - Tests: `src/renderer/src/modules/mods/components/ModTile.test.tsx` › "every tile is rounded-md and only the selected tile carries the flame glow" (render selected and unselected; the `article` has `rounded-md` in both, `shadow-flame` only when `selected`); `src/renderer/src/modules/mods/components/ModDetailPanel.test.tsx` › "the version to install is a labelled select, and the chosen version is what Install starts" (a catalog entry with two versions, no `local`: `getByLabelText('Version to install')` is a `SELECT`; change it to the second version, click the detail install button, `onInstall` receives that version).
  - Verify: `npx vitest run src/renderer/src/modules/mods/components`, `node scripts/design-scan.mjs src/renderer/src/modules/mods/components/ModDetailPanel.tsx src/renderer/src/modules/mods/components/ModTile.tsx` shows no DS-C2 hit and no DS-T7 hit.

- **D3 — Docs follow the screen.**
  - `docs/systems/mods-module.md`, the `ModsView.tsx` entry: the view sits in the collection column (`max-w-5xl`) and shows a tile-grid skeleton while loading and an empty state with "Check again".
  - `docs/design/README.md`: the Mods inventory row (`Mods (dev build)`) drops "hand-built header; `rounded-lg` tiles; native select in detail" and the review note, keeping only what the scan still reports (the tile's raw button); DS-C2's count in the metrics table and in the DS-C2 rule text ("Today 17 in 13 files") from a fresh `node scripts/design-scan.mjs` run.
  - `CHANGELOG.md` `## Unreleased` › `### Changed`: extend the existing line to "Every screen has the same page header; Mods shows its installation as one line, a loading skeleton and an empty state." (no new line).
  - Verify: `npm run check:docs`.

## Model Hints

All Ds default tier.

Review: → default

## Acceptance Tests

- AC1 → unit `src/renderer/src/modules/mods/ModsView.test.tsx` › "while the mod list loads the pane shows the tile-grid skeleton, not a blank pane" (D1); e2e `npm run ui:verify` screen `mods` now waits for the settled pane, so its screenshot is never the blank loading frame.
- AC2 → e2e `scripts/flows/mods-view.mjs` › flow `mods-view` (empty state with `mods-empty-check-again`, clicked, still the empty state) and unit `src/renderer/src/modules/mods/ModsView.test.tsx` › "with no mods the empty state and its one action appear only once the catalog has settled" (D1).
- AC3 → unit `src/renderer/src/modules/mods/components/ModTile.test.tsx` › "every tile is rounded-md and only the selected tile carries the flame glow" (D2).
- AC4 → e2e `scripts/flows/page-header-geometry.mjs` › flow `page-header-geometry` (existing: Mods' installation is the status line inside `page-header`, under the h1; re-run after D1's frame change).
- AC5 → unit `src/renderer/src/modules/mods/components/ModDetailPanel.test.tsx` › "the version to install is a labelled select, and the chosen version is what Install starts" (D2).

## Done

Mods now sits in the collection column; it shows a tile-grid skeleton while loading, an empty state with one "Check again" action once list and catalog have settled, `shadow-flame` on the selected tile only, and the kit `Select` in a `Field` for the version.

Change type: feat
Commit message: 334: Mods loading skeleton, empty state with Check again, flame token on selected tile, kit Select

Verification (narrow gate): typecheck, lint, `npx vitest run src/renderer/src/modules/mods src/renderer/src/i18n` green (26 mods tests); `build:dev` then `ui:verify` 62/62 screens, 0 errors, 0 axe violations; `ui:flows --affected` both shards: mods-view, page-header-geometry, mods-detail, jobs-installation-busy and the rest green, except mods-install-content-only and mod-update which failed once under parallel load and passed on their own re-run. Design scan: DS-C2 14 in 12 files, no DS-T7 hit, ModsView clean.
AC map (all passed): AC1 ModsView.test "while the mod list loads…" + ui:verify mods; AC2 flow mods-view + ModsView.test "with no mods…"; AC3 ModTile.test "every tile is rounded-md…"; AC4 flow page-header-geometry; AC5 ModDetailPanel.test "the version to install is a labelled select…". No manual residue.
Review: 1 cycle, default tier; findings fixed: prettier on design README, ModTile test pinned to the exact token class. Left: the ModDetailPanel test cannot tell Select-in-Field from label-wrapped select (the behaviour half is proven).

Decisions: added 'Check again' to keys.test.ts DUPLICATE_EXCEPTIONS (same wording as two shell keys). `ui:flow -- mods-view` reuses a fixture whose catalog cache may hold production data, so the empty state never shows; the story's flow passes via `ui:flows` (reseeded), the gate form. Verification ran in the orchestrator rather than a verify agent. check:docs reports broken relative links for stories moved to done/ (pre-existing pattern, 332/333 too).

tiers: D 2 / hard 0 · review default · cycles 1 · agents 3
