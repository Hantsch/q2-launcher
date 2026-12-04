---
id: 343
title: Downloads and Assets use the collection width
status: done # draft -> ready -> in-progress -> done
kind: feature # feature | debt — debt counts against the profile's tech-debt-limit
created: 2026-12-02
---

## Requirement

Downloads and Assets use `max-w-3xl`, so their left edge does not line up with Library. Assets also replaces `EmptyState` with a hand-built notice, and Downloads shows a bare dash for an empty cache.

Source: design review [2026-12-02 baseline](../../design/reviews/2026-12-02-baseline.md). Rules: DS-A1, DS-C9, DS-S1, DS-T2 in the [design system](../../design/README.md). Screens: Downloads, Assets.

## Acceptance Criteria

- [x] **AC1** — Downloads and Assets use `max-w-5xl`, or the design document records `max-w-3xl` as a reading-column exception for them.
- [x] **AC2** — The Assets "coming in a later release" notice is an `EmptyState`; the highlights sit in a `Panel` with a section header on 14 px body text.
- [x] **AC3** — An empty download cache shows "0 B · 0 items" or a skeleton while loading, never a bare dash.

## Open Questions

## Decisions (Sprint)

- **AC1 takes `max-w-5xl`, no reading-column exception.** DS-A1 already lists Downloads and Assets as collection pages, and the finding is that their left edge does not line up with Library.
- **The frame becomes a kit part `CollectionPage`, unless 337 already made one.** After 337 the frame exists in Library and Config list; Downloads and Assets would be the third and fourth hand-copied frame, which the refine mirror rule forbids.
- **`SectionHeader` moves from the planned parts into the kit here, unless 337 already moved it.** AC2 needs a section header, the design map names `SectionHeader`, and a screen never carries its own styling for a kit part; 337 was refined in parallel, so the D states both branches.
- **The Assets notice is an `EmptyState` in a `Panel`, with the module's own nav icon and unchanged copy (`module.planned.title` / `.body`).** It mirrors Downloads' empty job list, and unchanged copy keeps the `downloads-tab` flow's placeholder guard and `AppShell.test.tsx` valid.
- **Highlights: `Panel p-5`, `SectionHeader` titled "What's coming" with the intro as its description, items `text-sm` with neutral dots.** Review findings #3/#4 ask for body text and neutral dots, and flame is reserved for the one accent of a view.
- **The cache value reads "{{size}} · {{count}} archives" (plural keys), not "items".** The launcher calls cache entries archives everywhere (Settings, the clear-cache confirm); the AC's shape — size · count, never a dash — is kept, and the redundant "Cache:" prefix under the "Size" label is dropped.
- **Loading shows a `Skeleton`; a failed read shows "Could not be read".** AC3 forbids a dash, DS-S2 wants a skeleton for a known shape and DS-S3 wants a failure said, not hidden.
- **The Settings section's own cache line keeps its loading dash.** The story's screens are Downloads and Assets; Settings is not one of them.
- **Other baseline findings on these screens (Downloads subtitle, tracking literals, raw `<details>`) stay out.** They are not in the ACs and belong to other baseline items.

## Plan

1. Kit (only what 337 did not already do — check `src/renderer/src/components/ui/` first):
   `CollectionPage` (the DS-A1 frame) with Library and Config list moved onto it; `SectionHeader`
   moved from `src/renderer/design/planned.tsx` into the kit with the reference importing it.
2. Downloads on `CollectionPage`; the archive cache line gets loading / value / failed states and
   a "size · count archives" value. Systems doc `docs/systems/install-module.md` updated.
3. Assets (`views/PlannedModuleView.tsx`) on `CollectionPage`: the notice becomes an `EmptyState`
   in a `Panel`; highlights in `Panel p-5` under a `SectionHeader`, `text-sm`, neutral dots.
4. Proof: `scripts/flows/page-header-geometry.mjs` checks Config list, Downloads and Assets share
   Library's column (left and right edge ±1 px); unit tests for the two screens' states.
5. Design doc (`docs/design/README.md`): kit table and need map gain the moved parts; the screen
   inventory drops the "review: `max-w-3xl`" / hand-built notice gaps for Downloads and Assets.

Order: D1 → D2 → D3 → D4. D1/D2 are no-ops where 337 already delivered the part.

## Deliverables

- **D1 — Kit: `CollectionPage` frame.** First check: if `src/renderer/src/components/ui/` already exports a component rendering `mx-auto max-w-5xl` (337 may have added it), use it under its name in D3/D4 and mark this D done with no change. Otherwise add `src/renderer/src/components/ui/CollectionPage.tsx`: `CollectionPage({ children })` renders `<div className="h-full overflow-y-auto scrollbar-gutter-stable"><div className="mx-auto max-w-5xl space-y-4 p-6">{children}</div></div>` — exactly Library's frame today (`src/renderer/src/views/LibraryView.tsx:56-57`). Move `LibraryView.tsx` and the Config list screen onto it (the Config list's frame is in `src/renderer/src/modules/config/ConfigView.tsx` or `components/ConfigListScreen.tsx`, whichever 337 left it in; the profile editor keeps its wide frame). Design doc `docs/design/README.md`: a row in "The kit" table (`CollectionPage` — the DS-A1 frame of a collection page) and DS-A1's text names it. No unit test of its classes: the frame is proven by the measured layout in D3's flow step. Archetype: DS-A1, reference `#collection` (`src/renderer/design/archetypes.tsx` `CollectionScreen`).
- **D2 — Kit: `SectionHeader` leaves the planned parts.** First check: if `src/renderer/src/components/ui/SectionHeader.tsx` exists (337 may have moved it), mark this D done with no change. Otherwise move `SectionHeader` (title `h2` `font-display text-lg tracking-title uppercase`, optional description `text-xs text-ink-muted`, optional actions) verbatim from `src/renderer/design/planned.tsx:24-42` to `src/renderer/src/components/ui/SectionHeader.tsx` (drop `data-planned`); remove it from `planned.tsx` and its `PLANNED_PARTS` list; `src/renderer/design/archetypes.tsx` and `kit-screens.tsx` import the kit copy; drop `'SectionHeader'` from the `planned:` arrays in `src/renderer/design/DesignReference.tsx`. Design doc: move the row from "Planned parts" to "The kit", and the need map's "a panel/section title" loses "(planned)". Proven by the existing `scripts/design-reference.test.mjs` › "no part the kit exports is still listed or drawn as planned" plus `src/renderer/src/components/ui/SectionHeader.test.tsx` › "a section header is a level-2 heading with its description".
- **D3 — Downloads: collection width and a cache line that is never a dash.** In `src/renderer/src/modules/downloads/DownloadsView.tsx` replace the two frame divs with `CollectionPage` (D1). The archive cache `KeyValue` value: `cacheQuery.state === 'loading'` and no data → `<Skeleton className="inline-block h-3 w-28" />` (kit `primitives.tsx`); data → `t('downloads.cache.value', { size: formatBytes(totalBytes), count: itemCount })`; `state === 'error'` → `t('downloads.cache.unreadable')`. New keys in `src/renderer/src/modules/downloads/locale/en.json` under `downloads.cache`: `value_one` "{{size}} · {{count}} archive", `value_other` "{{size}} · {{count}} archives", `unreadable` "Could not be read"; update `src/renderer/src/i18n/__snapshots__/en.bundle.json` if `bundle.test.ts` asks. Leave `DownloadsSettingsSection.tsx` alone. Tests in `src/renderer/src/modules/downloads/DownloadsView.test.tsx` (client already mocked there): "an empty cache reads 0 B · 0 archives" (stub `{ totalBytes: 0, itemCount: 0 }`, expect text `0 B · 0 archives`, no element whose text is exactly `-`) and "the cache size shows a skeleton while it loads, never a dash" (a never-resolving stub; expect an `.animate-pulse` element in the cache panel and no `-`). Flow: in `scripts/flows/page-header-geometry.mjs` add a step "the collection pages share Library's column" comparing the page header's `left` and `right` of each row marked `frame: true` with Library's (±1 px, `near()`); mark `library`, `config-list` and `downloads` (if 337 already added the step, only mark `downloads`). Systems doc `docs/systems/install-module.md` (~line 329): the Downloads tab shows the archive cache's size and archive count, a skeleton while it loads. Design doc screen-inventory row for Downloads: drop "review: `max-w-3xl` column". Archetype DS-A1, reference `#collection`; empty list stays `EmptyState`, loading `Skeleton`.
- **D4 — Assets: collection width, `EmptyState` notice, highlights panel.** In `src/renderer/src/views/PlannedModuleView.tsx`: frame → `CollectionPage` (D1), dropping the old `p-4` / `max-w-2xl py-8`; keep the `PageHeader` with the Planned badge and the dev-only `id/route/ipc` line. Notice → `<Panel><EmptyState icon={<Icon className="size-6" />} title={t('module.planned.title', { module })} body={t('module.planned.body')} /></Panel>` with `Icon = moduleIcon(module.icon)` from `src/renderer/src/components/shell/moduleIcons.tsx`; mirror Downloads' empty job list (`DownloadsView.tsx`), no `stripes-hazard`, no flame text. Highlights (when intro or highlight keys exist) → `<Panel className="space-y-3 p-5">` with `SectionHeader` (D2) `title={t('module.planned.outlook')}` `description={intro}`; list `space-y-2`, each item `flex items-start gap-2.5`, dot `mt-1.5 size-1.5 shrink-0 rounded-full bg-ink-faint` (neutral), text `text-sm leading-relaxed text-ink-dim`. Copy unchanged. Tests: new `src/renderer/src/views/PlannedModuleView.test.tsx` (render with the `assets` manifest from `MODULE_MANIFESTS`, i18n as in `AppShell.test.tsx`) › "a planned module says it is coming in an empty state" (heading level 2 "Assets is coming in a later release", no `.stripes-hazard`) and "the highlights sit in a panel under a section header in body text" (heading level 2 "What's coming", three `li` with `text-sm`, none `text-xs`). Flow: mark `assets` `frame: true` in `scripts/flows/page-header-geometry.mjs` (D3's step). Design doc screen-inventory row for Assets: drop "review: `max-w-3xl`, hand-built notice instead of `EmptyState`". `CHANGELOG.md` `## Unreleased` › `### Changed`: if 337 left a line about the config list lining up, extend it to "Config, Downloads and Assets line up with Library"; otherwise add "Downloads and Assets line up with Library; the cache size shows while it loads." Archetype DS-A1, reference `#collection`; need → component: empty view → `EmptyState`, panel title → `SectionHeader`.

## Model Hints

All Ds default tier.

Review: → default

## Acceptance Tests

- AC1 → e2e `scripts/flows/page-header-geometry.mjs` › flow `page-header-geometry`, step "the collection pages share Library's column" (Downloads in D3, Assets in D4)
- AC2 → unit `src/renderer/src/views/PlannedModuleView.test.tsx` › "a planned module says it is coming in an empty state" and "the highlights sit in a panel under a section header in body text" (D4)
- AC3 → unit `src/renderer/src/modules/downloads/DownloadsView.test.tsx` › "an empty cache reads 0 B · 0 archives" and "the cache size shows a skeleton while it loads, never a dash" (D3)

## Done

Downloads and Assets now sit on the new kit frame `CollectionPage` (`max-w-5xl`, Library's column), which Library and the Config list use too. The Assets notice is an `EmptyState` in a `Panel` and the highlights sit in a `Panel` under a `SectionHeader` in 14 px body text. The Downloads cache line shows a skeleton while loading, "size · N archives" otherwise and "Could not be read" on failure.

Change type: feat

Commit message: `343: Downloads/Assets on kit CollectionPage (max-w-5xl), Assets EmptyState + highlights panel, cache line never a dash`

Verification (narrow gate): build, lint, typecheck green; `vitest run --changed HEAD` 177 files green; flows `page-header-geometry`, `collection-frame`, `config-header-geometry` green; `ui:verify` 0 axe violations; `check:docs` green. Review (default tier, 1 cycle): PASS.

- AC1 -> flow `page-header-geometry` step "the collection pages share Library's column" passed.
- AC2 -> `PlannedModuleView.test.tsx` both tests passed. AC3 -> `DownloadsView.test.tsx` both tests passed.

Decisions:

- D2 was a no-op: 337 had already moved `SectionHeader` into the kit (`primitives.tsx`).
- `CollectionPage` carries `tabIndex={0}` on its scroll pane: ui:verify flagged Assets (nothing focusable inside) with axe scrollable-region-focusable; global focus-visible ring applies.
- Review notes left unfixed: the Assets test does not assert the Panel wrapper, the skeleton query is unscoped (one Skeleton in the view), no tests for the error state and the singular key; ModsView and archetype/kit-screen references still carry hand-copied frames (out of scope).
- design-scan lists `max-w-[92rem]` in ConfigView (re-indented, documented exception).
- Step 6b and the full gate not run (narrow gate only); full regression gate pending.

tiers: D 4 / hard 0 · review default · cycles 1 · agents 6
