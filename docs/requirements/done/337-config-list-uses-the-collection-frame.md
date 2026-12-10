---
id: 337
title: The config list uses the collection page frame
status: done # draft -> ready -> in-progress -> done
kind: feature # feature | debt — debt counts against the profile's tech-debt-limit
created: 2026-12-02
---

## Requirement

The config list shares the editor's wide `max-w-[92rem]` frame, so its title sits elsewhere than on Library and Downloads, and its profiles are rows in one panel instead of items.

Source: design review [2026-12-02 baseline](../../design/reviews/2026-12-02-baseline.md). Rules: DS-A1, DS-N3, DS-T5 in the [design system](../../design/README.md). Screens: Config list.

## Acceptance Criteria

- [x] **AC1** — The config list sits in an `mx-auto max-w-5xl p-6 space-y-4` frame; the profile editor keeps the wide frame.
- [x] **AC2** — Profiles are `SelectableRow`s or item panels with the active one marked per DS-A1.
- [x] **AC3** — Both panels on the screen use `Panel p-5` with a section header.

## Open Questions

## Decisions (Sprint)

- **Triage: clear and ready, not trivial.** It moves two planned kit parts, reshapes a screen and adds a flow.
- **`SelectableRow`s, not item panels.** AC3 keeps a profiles panel with its own header, and the design map says "a list of things to pick → `SelectableRow` in a `divide-y` list"; the rows carry no actions of their own.
- **"Active" = the default profile of the rail's active installation** (`settings.activeInstallationId`, assignment with `isDefault`). It is the profile PLAY launches with and the only "active" notion a profile has; with no active installation or no default, no row is marked.
- **The mark is the row's selected state plus a flame `Badge` "Active".** DS-N3 makes a chosen list row a flame bar + tint, and DS-A1 adds a badge word so the state is never colour alone.
- **`SectionHeader` and `SelectableRow` move into the kit first (D1), into `primitives.tsx`.** The design system forbids screen one-offs for a planned part; `primitives.tsx` already holds `Panel` and `SectionLabel`, the parts they sit beside.
- **The kit `SelectableRow` passes other button attributes through.** The rows keep `data-testid="config-profile-row"`, which four existing flows click.
- **Section titles reuse existing copy:** "Profiles" (`config.list.label`) and "By installation" (`config.assignment.byInstallation`). Only the badge word is new copy.
- **The installations header moves out of `InstallationProfilesPanel` into the screen's `Panel`.** The panel component then only renders rows, and the screen owns both headers the same way.
- **The empty state stays one `Panel` with `EmptyState`, inside the new frame.** Its `mt-6` goes because `space-y-4` now spaces the blocks (DS-T5).
- **No shared frame component in this story.** The frame is one class string and this is its second copy (Library is the first). Story 343 brings the third copy, so its refine extracts the frame.
- **One new flow, `collection-frame`, named after the archetype.** Story 343 adds Downloads and Assets as steps of it instead of a flow of its own (DS-A1 screens share one position claim).
- **The flow measures geometry on purpose.** This story is about the frame, which is the exception in UI-VERIFICATION's "what a flow may assert".
- **Changelog: one `### Changed` line.** The screen visibly changes and gains the active marker.

## Plan

1. **Kit (D1).** Move `SectionHeader` and `SelectableRow` from `src/renderer/design/planned.tsx`
   into `src/renderer/src/components/ui/primitives.tsx`, drop them from `PLANNED_PARTS` and the
   reference's planned lists, and point the reference imports and `docs/design/README.md` at the kit.
2. **Frame (D2).** `ConfigView.tsx` gives the list screen `mx-auto max-w-5xl space-y-4 p-6`
   (Library's frame). The detail screen keeps `max-w-[92rem] px-8` with its `pt-2`/`pb-*` budget.
   New flow `scripts/flows/collection-frame.mjs` proves the header position and the editor width.
3. **List (D3).** `ConfigListScreen.tsx`: two `Panel p-5` blocks, each opening with `SectionHeader`.
   Profiles are `SelectableRow`s in a `divide-y` list, and the active installation's default
   profile is selected and badged. `InstallationProfilesPanel` drops its own `SectionLabel`. New
   locale key, unit tests, flow steps, systems doc and changelog.

Order D1 → D2 → D3: D3 uses D1's kit parts and adds steps to D2's flow.

## Deliverables

**D1 — `SectionHeader` and `SelectableRow` join the kit.**
Files: `src/renderer/src/components/ui/primitives.tsx`, `src/renderer/design/planned.tsx`,
`src/renderer/design/archetypes.tsx`, `src/renderer/design/kit-screens.tsx`,
`src/renderer/design/DesignReference.tsx`, `docs/design/README.md`.

- Move both functions from `planned.tsx` into `primitives.tsx` without changing their look. Drop
  their `data-planned` attributes. `SelectableRow` takes `...rest: ButtonHTMLAttributes<HTMLButtonElement>`
  (minus `onClick`/`children`) and spreads it on the `<button>` so a caller can set `data-testid`.
  Keep `aria-current={selected ? 'true' : undefined}`. The global `:focus-visible` ring applies as
  for every kit button; do not add a second one.
- `planned.tsx`: remove both from `PLANNED_PARTS` and delete the functions. `archetypes.tsx` and
  `kit-screens.tsx` import them from `../src/components/ui/primitives`. In `kit-screens.tsx`, the
  "Parts the kit is missing" block stops drawing them and they show in the kit's own block where
  `Panel`/`SectionLabel` are shown. `DesignReference.tsx`: remove `'SelectableRow'`/`'SectionHeader'`
  from every screen's `planned` list.
- `docs/design/README.md`: move both rows from "Planned parts" into the kit table. In the map,
  drop "(planned)" from "a panel/section title" and "a list of things to pick". Leave the
  inventory's "Replaces" callers as they are, except Config list: its raw row buttons are now gone.
- Acceptance: the existing `scripts/design-reference.test.mjs` › "no part the kit exports is still
  listed or drawn as planned" passes, and `npm run typecheck` and `npm run design:scan -- <files>` are green.

**D2 — the config list takes the collection frame; the editor keeps the wide one.**
Files: `src/renderer/src/modules/config/ConfigView.tsx`, new `scripts/flows/collection-frame.mjs`.

- `ConfigView.tsx` (~line 211): the inner frame becomes per screen. `screen === 'list'` →
  `mx-auto max-w-5xl space-y-4 p-6`, exactly `src/renderer/src/views/LibraryView.tsx:57`'s frame.
  `screen === 'detail'` → unchanged `mx-auto max-w-[92rem] px-8` + `pt-2` + the raw-fill/`pb-8`
  branch. Update the comment there: the `pt-2` budget belongs to the detail screen only. The
  outer scroll container is already Library's (`h-full overflow-y-auto scrollbar-gutter-stable`);
  leave it.
- `ConfigListScreen.tsx`: the empty-state `Panel` loses `mt-6`, because the frame's `space-y-4` spaces it now.
- New flow `scripts/flows/collection-frame.mjs`. Mirror `scripts/flows/config-unassigned-warning.mjs`'s
  shape: a `TIMEOUT_MS`, `step()` names, no `waitForTimeout`, and a header comment listing selectors.
  Steps:
  1. `"the config list's header sits where Library's does"`: click `nav-library`, read
     `page-header`'s `boundingBox()`. Click `nav-config`, wait for a `config-profile-row`, then
     read `page-header` again. `x`, `y` and `width` must be equal within 1 px.
  2. `"the profile editor keeps the wide frame"`: click the row with text `Plain Profile`, wait for
     `config-profile-header`. Its `boundingBox().width` must be greater than the list's
     `page-header` width plus 64 px (at 1280 the list column is 976 px and the editor ≈1130 px).
     `shot()` once per step.
- Acceptance: `npm run ui:flow -- collection-frame` passes. Before the change, step 1 fails on `x`/`width`.

**D3 — profiles are `SelectableRow`s with the active one marked; both panels are `Panel p-5` + `SectionHeader`.**
Files: `src/renderer/src/modules/config/components/ConfigListScreen.tsx`,
`src/renderer/src/modules/config/InstallationProfilesPanel.tsx`,
`src/renderer/src/modules/config/locale/en.json`, `src/renderer/src/i18n/__snapshots__/en.bundle.json`,
`src/renderer/src/modules/config/components/ConfigListScreen.test.tsx`, `scripts/flows/collection-frame.mjs`,
`docs/systems/config-module.md`, `CHANGELOG.md`.

- Archetype DS-A1 (reference `#collection`, `src/renderer/design/archetypes.tsx`). For panel +
  header spacing, mirror the reference's settings block (`<Panel className="space-y-4 p-5"><SectionHeader …/>`,
  `archetypes.tsx` ~line 388). Need → component: panel title → `SectionHeader`, from
  `components/ui/primitives` after D1. List to pick → `SelectableRow` in `<ul className="divide-y divide-line">`.
  Status word → `Badge`. Every class is a token. No `rounded-*` or padding overrides on `SelectableRow`.
- Profiles panel: `<Panel data-testid="config-profiles-panel" className="space-y-4 p-5">` with
  `SectionHeader title={t('config.list.label')}`. Each `<li>` holds a
  `SelectableRow data-testid="config-profile-row" selected={isActive} onSelect={() => onOpen(profile.id)}`.
  Children stay as today: name (truncate) + "Updated: …" line, the `Not assigned` warning `Badge`
  (`config-profile-unassigned`), and the `ChevronRight`. When active, add
  `<Badge tone="flame" testId="config-profile-active">{t('config.list.activeMarker')}</Badge>`
  before the chevron.
- `isActive`: read `useLauncher((s) => s.settings.activeInstallationId)` (`src/renderer/src/store/useLauncher.ts`).
  A profile is active when one of its `assignments` has `installationId === activeInstallationId && isDefault`.
  A null id marks nothing, and so does an assignment with `isDefault: false`.
- Installations panel: `<Panel data-testid="config-installations-panel" className="space-y-4 p-5">`
  with `SectionHeader title={t('config.assignment.byInstallation')}`, then `<InstallationProfilesPanel …/>`.
  In `InstallationProfilesPanel.tsx`, delete its `SectionLabel` (and that import if it is now unused).
  Rows and behaviour stay.
- Locale: `config.list.activeMarker: "Active"` in `modules/config/locale/en.json`. Update the bundle
  snapshot (`npx vitest run src/renderer/src/i18n -u`, then check that the diff is only this key).
- Tests in `ConfigListScreen.test.tsx`. The file already mocks `InstallationProfilesPanel` and
  `globalThis.q2`, so both headers render from the screen itself. Set the active id with
  `useLauncher.setState` and reset it in `beforeEach`.
  - `"the active installation's default profile is the one marked active"`: profile A is the
    default for the active id, and profile B is assigned to it but not as default. Only A's row has
    `aria-current="true"` and `config-profile-active` with text "Active".
  - `"no profile is marked active without an active installation"`.
  - `"both list panels open with a section heading"`: `getAllByRole('heading', { level: 2 })` names
    are "Profiles" and "By installation".
- Add to `scripts/flows/collection-frame.mjs`, after step 1 and before opening the editor:
  - `"the active installation's default profile is marked"`: the `config-profile-row` with text
    `Plain Profile` has `aria-current="true"` and contains `config-profile-active`. It is the only
    row with `aria-current`, because the fixture's active installation `fixture-install-favorite`
    has Plain Profile as its default.
  - `"both panels pad at the panel step"`: `config-profiles-panel` and `config-installations-panel`
    each have computed `padding-top`/`padding-left` of `20px`, and each contains one `h2`.
- `docs/systems/config-module.md` (~line 83): the list is a DS-A1 collection page in Library's
  frame. Its rows are kit `SelectableRow`s, and the active installation's default profile is
  marked "Active".
- `CHANGELOG.md`, `## Unreleased` › `### Changed`: `- The config list lines up with Library and marks the active installation's profile.`

## Model Hints

All three Ds on the default tier. The work is a kit move, a class split and a screen built from
existing kit parts, with no IPC or state logic.

Review: → default

## Acceptance Tests

- AC1 → e2e `scripts/flows/collection-frame.mjs` › "the config list's header sits where Library's does" + "the profile editor keeps the wide frame" (D2)
- AC2 → unit `src/renderer/src/modules/config/components/ConfigListScreen.test.tsx` › "the active installation's default profile is the one marked active" + "no profile is marked active without an active installation"; e2e `scripts/flows/collection-frame.mjs` › "the active installation's default profile is marked" (D3; kit move guarded by `scripts/design-reference.test.mjs` › "no part the kit exports is still listed or drawn as planned", D1)
- AC3 → unit `src/renderer/src/modules/config/components/ConfigListScreen.test.tsx` › "both list panels open with a section heading"; e2e `scripts/flows/collection-frame.mjs` › "both panels pad at the panel step" (D3)

Coverage: AC1 → D2 · AC2 → D1 + D3 · AC3 → D1 + D3. Every criterion has a deliverable and a named test.

## Done

Summary: `SectionHeader` and `SelectableRow` moved into the kit (`primitives.tsx`); the config list now sits in Library's `max-w-5xl` frame while the editor keeps the wide one; profiles are `SelectableRow`s with the active installation's default profile badged "Active"; both panels are `Panel p-5` with a `SectionHeader`. New flow `collection-frame`.

Change type: feat

Commit message: `337: config list uses the collection frame, SelectableRow profiles with Active marker, SectionHeader/SelectableRow in kit`

Verification (narrow gate): build, lint, typecheck green; `npx vitest run --changed HEAD` 1745 tests green; design-reference + architecture tests green; `ui:flows --affected scripts/flows/collection-frame.mjs --shard=1/2,2/2` 22/22 each green; `ui:verify` green (0 axe violations). Review stage 1 (sonnet): PASS; one finding (story prefix in flow header comment) fixed. AC1 → flow steps "header sits where Library's does" + "editor keeps the wide frame" passed; AC2 → two unit tests + flow step "default profile is marked" + design-reference test passed; AC3 → unit "both list panels open with a section heading" + flow "both panels pad at the panel step" passed. No manual residue.

Decisions: design-scan DS-T5 on `max-w-[92rem]` (ConfigView.tsx) is the unchanged wide editor frame the story mandates, reported not blocking. DS-T8 hit in primitives.tsx:91 is untouched code. `SectionHeader`/`SelectableRow` are drawn in the kit's `PageHeader`/`EmptyState` block of the reference, not the tokens block. `config-original-configs-restore` flaked once in D3 but passed in the gate. Also fixed prettier and relative links in done/332-334.

tiers: D 3 / hard 0 · review default · cycles 1 · agents 6
