---
id: 336
title: One page header for every screen
status: done # draft -> ready -> in-progress -> done
kind: feature # feature | debt — debt counts against the profile's tech-debt-limit
created: 2026-12-02
---

## Requirement

Eight screens hand-build their `h1` header with a tracking literal. The kit gets a `PageHeader` (title, count or status line, actions) and the screens use it.

Source: design review [2026-12-02 baseline](../../design/reviews/2026-12-02-baseline.md). Rules: DS-C6, DS-T4 in the [design system](../../design/README.md). Screens: Library, Config list, Downloads, Mods, Servers, Demos, Settings, Assets.

## Acceptance Criteria

- [x] **AC1** — The kit exports `PageHeader`; the reference page shows it in place of its planned marker.
- [x] **AC2** — Library, Config list, Downloads, Mods, Servers, Demos, Settings and Assets render their header with it.
- [x] **AC3** — The design scan reports no DS-C6 hit.
- [x] **AC4** — Header title, count and actions line up at the same position on every collection page at 1280x800.

## Open Questions

None — every detail question is answered under Decisions (Sprint).

## Decisions (Sprint)

- **AC4 measures the header's own geometry, not the page column.** On each collection page the title sits at the header's left edge, the count line directly under it at the same gap, and the actions flush right on the header's bottom edge; the column's position on the page is owned by 337 (Config list frame) and 343 (Downloads/Assets width, which may keep a documented `max-w-3xl`), so a literal "same x on every page" cannot hold in this story.
- **The kit part keeps the reference's API** (`title`, `subtitle`, `actions`) plus a `strip` flag for the DS-A2 header strip — the reference is the spec, and a flag keeps the border and padding out of screen `className`s (DS-C1: `className` is layout only).
- **`PageHeader` carries `data-testid="page-header"`** — one fixed hook lets a flow find the header on every screen without per-screen ids.
- **Mods' boxed installation card becomes one status line** (`mods.view.selectedInstallation` · name, `mods-installation-name` kept) — `PageHeader` has no centre slot and the review's fix for that exact finding is "PageHeader and one status line"; this also satisfies 334 AC4 early.
- **Mods, Servers and Demos use the strip form**; Mods' move into a collection column stays with 334 — its body is a full-width list plus a side detail panel, and reshaping that is 334's layout work.
- **Assets drops its icon tile; the Planned badge and the module description form the status line** — the review's fix ("PageHeader, `text-2xl`; Planned badge in the status line"), and `PageHeader` has no icon slot.
- **Downloads keeps its description sentence as the status line** — a job count line is content work the AC does not ask for; 343 owns the Downloads polish.
- **Servers and Demos pass their whole existing control cluster as `actions`**, test ids and `data-*` attributes unchanged — 40+ flows read them.
- **One new flow, `page-header-geometry`**, proves AC2 and AC4 on the real app at 1280x800 — the header is layout, which jsdom cannot measure; `config-header-geometry` is the precedent.
- **AC1's reference half is proven by a design-reference rule** ("no part the kit exports is still planned") rather than a render test of the reference — it also guards every later planned-part move (SectionHeader, StatTile, …).
- **Changelog: one `### Changed` line** — Mods and Assets headers look different to the user; the other six are visually unchanged.

## Plan

Design system: DS-C6 (page header), DS-T4 (`tracking-title` on the title). Archetypes DS-A1 (`#collection`), DS-A2 (`#browser`), DS-A4 (`#settings`).

1. **D1 — kit part.** Move `PageHeader` from `src/renderer/design/planned.tsx` into `src/renderer/src/components/ui/PageHeader.tsx` (+ `strip`, + `data-testid`); the reference imports the kit's copy and drops its planned marker; design doc moves the part from "Planned" to the kit.
2. **D2 — column screens.** Library, Config list, Downloads, Settings, Assets render `PageHeader`; new flow `page-header-geometry` measures them.
3. **D3 — strip screens.** Mods, Demos, Servers render `PageHeader strip`; the flow extends to them; design-scan test pins zero DS-C6 hits; module docs, design doc metrics and changelog follow.

Order D1 → D2 → D3. No IPC, no main-process change, no new i18n key.

## Deliverables

- **D1 — `PageHeader` in the kit, the reference uses it.**
  Create `src/renderer/src/components/ui/PageHeader.tsx`: move the `PageHeader` function from `src/renderer/design/planned.tsx` unchanged in look (`<header>` `flex flex-wrap items-end justify-between gap-3`; `h1` `font-display text-2xl tracking-title text-ink uppercase`; status line `<p>` `flex flex-wrap items-center gap-x-2 text-xs text-ink-muted`; actions `flex flex-wrap items-center gap-2`), drop `data-planned`, add `data-testid="page-header"`, and add `strip?: boolean` which adds `border-b border-line px-5 py-4` (the DS-A2 header strip). Props: `title: string`, `subtitle?: ReactNode`, `actions?: ReactNode`, `strip?: boolean`, `className?: string` (layout only). Mirror the file shape of `components/ui/SegmentedControl.tsx` (one component per file, `cn` from `@renderer/lib/cn`).
  Remove `PageHeader` and its `PLANNED_PARTS` entry from `planned.tsx`; `src/renderer/design/DesignReference.tsx`, `archetypes.tsx` and `kit-screens.tsx` import the kit's `PageHeader`; drop `'PageHeader'` from the `planned` arrays in `DesignReference.tsx`'s `SCREENS`; the kit page shows it among the kit parts, not in the planned block. `BrowserScreen` in `archetypes.tsx` uses `strip` instead of its `className="border-b border-line px-5 py-4"`.
  `docs/design/README.md`: `PageHeader` leaves the "Planned parts" table and joins the kit table ("a view's `h1`, one status line, the view's actions; `strip` for the browser header"); the need → component row drops "(planned)"; DS-C6 becomes "— in code".
  Tests: `src/renderer/src/components/ui/PageHeader.test.tsx` › "renders the title as the page's h1 with its status line and actions" and › "the strip form draws the bottom border"; `scripts/design-reference.test.mjs` › "no part the kit exports is still listed or drawn as planned" (reads `PLANNED_PARTS` and the `export function` names of `planned.tsx`, compares against the `export function|const` names under `src/renderer/src/components/ui/`, expects an empty intersection).

- **D2 — Library, Config list, Downloads, Settings and Assets use `PageHeader`.**
  Archetype DS-A1 (`#collection` in `src/renderer/design/archetypes.tsx` › `CollectionScreen` is the reference); Settings DS-A4 (`#settings`). Need → component: the title, status line and actions → `PageHeader` (`@renderer/components/ui/PageHeader`); actions stay the screens' existing `Button`/`Menu` elements with their test ids.
  - `src/renderer/src/views/LibraryView.tsx`: header (`h1` + `library.subtitle` count + add `Menu` and revalidate `Button`) → `<PageHeader title subtitle actions>`.
  - `src/renderer/src/modules/config/components/ConfigListScreen.tsx`: same, actions = the `config-create-profile` button. Leave the outer frame (`ConfigView.tsx`) alone — story 337 owns it.
  - `src/renderer/src/modules/downloads/DownloadsView.tsx`: title + `module.downloads.description` as the status line; keep `max-w-3xl` (story 343).
  - `src/renderer/src/views/SettingsView.tsx`: the bare `h1` → `<PageHeader title={t('common.label.settings')} />`; the nav's `pt-12` offset stays aligned with the first section.
  - `src/renderer/src/views/PlannedModuleView.tsx`: replace the icon tile + `h1` + badge + description block with `<PageHeader title={t(module.titleKey)} subtitle={<><Badge tone="neutral">{t('module.planned.badge')}</Badge><span>{t(module.descriptionKey)}</span></>} />`; the rest of the view and its `max-w-2xl` frame stay (story 343).
  - `docs/systems/config-module.md`: in the file list entry for `ConfigListScreen.tsx`, note that its header is the kit `PageHeader`.
  - New flow `scripts/flows/page-header-geometry.mjs` (mirror `scripts/flows/config-header-geometry.mjs`'s step/shot/assert shape; navigate with `nav-home`/`nav-<moduleId>`/`nav-downloads`/`nav-settings` test ids from `TitleBar.tsx`), at the default 1280x800: on Library (`nav-library`), Config list (`nav-config`), Downloads (`nav-downloads`), Settings (`nav-settings`) and Assets (`nav-assets`) assert exactly one `h1` in the main pane and that it is inside `[data-testid="page-header"]`. On the collection pages (Library, Config list, Downloads, Assets) read in one `page.evaluate` the header's rect, the `h1` rect and computed `font-size`/`line-height`, the status line rect, and the actions rect, and assert: `h1` left = header left (±1 px); `h1` font-size and line-height equal on every page; status line left = `h1` left and its top − `h1` bottom equal on every page (±1 px); where actions exist, actions right = header right and actions bottom = header bottom (±1 px). Register the flow in `scripts/flows/areas.json` under the `ui-kit` area and the areas of the screens it visits.
    Tests: e2e `scripts/flows/page-header-geometry.mjs` › flow `page-header-geometry`.

- **D3 — Mods, Demos and Servers use `PageHeader strip`; no hand-built header left.**
  Archetype DS-A2 (`#browser` in `archetypes.tsx` › `BrowserScreen`: `PageHeader strip` with status line and actions). Need → component: title/status/actions → `PageHeader` (`@renderer/components/ui/PageHeader`) with `strip`.
  - `src/renderer/src/modules/mods/ModsView.tsx`: replace the three-track `<header>` and the boxed installation card with `<PageHeader strip title={t('module.mods.title')} subtitle={installation && <><span>{t('mods.view.selectedInstallation')}</span><span aria-hidden="true">·</span><span data-testid="mods-installation-name">{installation.name}</span></>} />`. `InstallationTile` import goes if unused. `scripts/flows/mods-view.mjs` reads `mods-installation-name`'s text — keep it the bare name.
  - `src/renderer/src/modules/replays/ReplaysView.tsx`: `strip`, subtitle = the scope text in a `<span data-testid="replays-scope-label">`, actions = the existing `PlaybackModeSwitch` + `Switch` + refresh `Button` group, unchanged.
  - `src/renderer/src/modules/servers/ServersToolbar.tsx`: `strip`, subtitle = the existing `StatusDot` + `servers-scan-status` span (with its `data-running`/`data-finished-at`) + `·` + `servers-sort-current`, actions = the existing right-hand column cluster, unchanged.
  - `docs/systems/mods-module.md`, `replays-module.md`, `servers-module.md`: one clause each in the view-file entry — the header is the kit `PageHeader` (Mods: the installation is its status line).
  - `docs/design/README.md` Checks table: DS-C6 row → `0 | 0`.
  - `CHANGELOG.md` `## Unreleased` › `### Changed`: "Every screen has the same page header; Mods shows its installation as one line." (fold into an existing design-baseline line of this sprint if one is there).
  - Extend `scripts/flows/page-header-geometry.mjs`: Mods, Demos (`nav-replays`) and Servers each have exactly one `h1`, inside `[data-testid="page-header"]`; Mods joins the collection-page geometry assertions of D2 (status line under the title at the same gap, same font size).
  - `scripts/design-scan.test.mjs`: new test that runs the scan over the real surface (the file list the "the surface is the renderer sources…" test already builds) and expects no `DS-C6` hit.
    Tests: e2e `scripts/flows/page-header-geometry.mjs` › flow `page-header-geometry`; unit `scripts/design-scan.test.mjs` › "the renderer has no hand-built page header".

## Model Hints

All Ds default tier.

Review: → default — the wrong-looking-right risk (a screen keeping its own `h1`, or styling the kit part through `className`) is caught by the scan test and the flow's one-`h1`-in-`page-header` assertion.

## Acceptance Tests

- AC1 → unit `src/renderer/src/components/ui/PageHeader.test.tsx` › "renders the title as the page's h1 with its status line and actions"; unit `scripts/design-reference.test.mjs` › "no part the kit exports is still listed or drawn as planned" (D1)
- AC2 → e2e `scripts/flows/page-header-geometry.mjs` › flow `page-header-geometry` — all eight screens, one `h1` inside `[data-testid="page-header"]` (D2 + D3)
- AC3 → unit `scripts/design-scan.test.mjs` › "the renderer has no hand-built page header" (D3)
- AC4 → e2e `scripts/flows/page-header-geometry.mjs` › flow `page-header-geometry` — header geometry on Library, Config list, Downloads, Assets, Mods at 1280x800 (D2 + D3; see Decisions for what "same position" measures)

## Done

Eight screens (Library, Config list, Downloads, Settings, Assets, Mods, Demos, Servers) now render the kit `PageHeader` (`strip` on Mods/Demos/Servers); the reference page shows it as a kit part and the design scan reports no DS-C6 hit. Mods shows its installation as one status line; Assets drops its icon tile.

Change type: feat
Commit message: 336: PageHeader in the kit, all eight screens use it; page-header-geometry flow
Verification: narrow gate. build, typecheck, lint, `vitest run --changed HEAD` (201), design-scan/design-reference/flow-select tests green; design scan: no hit on changed lines, DS-C6 0. e2e: `ui:flows -- --affected --shard` exceeded the 10-minute ceiling (one slice stopped, ~26 flows passed, 1 care-drift-sync-now timeout that passed on a single rerun; second slice never run). Instead run by name and passed: page-header-geometry, config-header-geometry, mods-view, mods-catalog, mods-detail, care-drift-sync-now, replays-installation-scope, replays-scope-none-selected, home-tile-states, servers-module-shell/list-states/refresh-shown/scan-settings, replays-module-shell/list-empty/playback-mode, downloads-tab/badge-count, settings-downloads-section, demo-actions-bind, home-route-roundtrip/dashboard-arrange/dashboard-keyboard. Not run: the rest of the affected selection (never observed).
AC -> test: AC1 PageHeader.test.tsx + design-reference.test.mjs passed; AC2+AC4 flow page-header-geometry passed; AC3 design-scan.test.mjs "the renderer has no hand-built page header" passed. No manual residue. Review: stage 1 PASS, no cycles.
Decisions: `ui-kit` area was at the 12-flow cap, so page-header-geometry replaced config-header-geometry there (still in 3 other areas); it is registered only under `ui-kit` and settings, so a lone change to ServersToolbar/ModsView may not select it under --affected (open point for the maintainer). Flows must run against `build:dev`: after `npm run build` (production) nav-mods is absent and every mods flow fails at its first click. Replays header actions gap changed gap-4 to gap-2 and items-end alignment (consequence of PageHeader).
tiers: D 3 / hard 0 · review default · cycles 0 · agents 6
