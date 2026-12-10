---
id: 340
title: Cvar and bind rows are calm
status: done # draft -> ready -> in-progress -> done
kind: feature # feature | debt — debt counts against the profile's tech-debt-limit
created: 2026-12-02
---

## Requirement

In the config profile, cvar rows overlap (slider, value input, number), controls rows show up to four icon buttons with an always-visible red delete, and bound keys are solid flame blocks.

Source: design review [2026-12-02 baseline](../../design/reviews/2026-12-02-baseline.md). Rules: DS-T9, DS-C1, DS-C4, DS-N3, DS-A3 in the [design system](../../design/README.md). Screens: Config profile.

## Acceptance Criteria

- [x] **AC1** — A cvar row is the label and cvar name on the left and one `sm` control on the right; slider, input and value do not overlap at 1280x800 and 940x620.
- [x] **AC2** — Controls rows show the same set of action icons; the delete action appears on hover and focus or inside a `Menu`.
- [x] **AC3** — A bound key slot uses the neutral selected look, not a flame fill.
- [x] **AC4** — The Settings tab groups its info blocks as hints under one section header, filter and rows.

## Open Questions

## Decisions (Sprint)

- A slider cvar keeps slider plus number field (story 021), but as one kit `Slider size="sm"` (range + 28px number readout in one fixed-width box) — AC1 lists slider and input as coexisting, and DS-C2 wants the raw range input inside the kit.
- The 108px value column goes: the control already shows the current value, and the default/range ("= default", "default · range") and "not on <engine>" text move into the left meta line next to the cvar name — that removes the duplicate "3" from the review and keeps story 021's facts readable.
- The right column is one fixed width (`w-56`) for every kind, so controls line up and nothing can grow into the label at 940 px.
- Rows keep the local `ToggleControl` (bare switch) — no AC asks for it and a label-less kit `Switch` is a separate kit change.
- AC2 is met with the Menu branch: an action row's Edit, Rename and Remove move into the existing row kebab (`ControlsRowMenu`), so every row shows the same set (hover reset + kebab) — the category rail already renames through its kebab (`ControlsCategoryMenu`), so this is the established pattern.
- Remove becomes a `danger` menu item; the kit `Menu` gains an optional `danger` flag (danger text/icon), the kit-level way instead of row-local styling.
- The kebab's label changes from "Move … menu" to a generic "Actions for {{name}}" key, since it now holds more than moves.
- Menu items keep the `action-edit-<id>` test id, so flows only add an "open the menu" step.
- AC3: the primary bound slot gets the DS-N3 selected look (flame-900 tint ~30%, flame-200 text, flame-800 border) instead of the flame gradient fill; secondary bound slots stay neutral as today.
- BindSlot's `createPortal` (DS-C4 in the review) stays: it targets an in-grid sub-row, not an overlay, and no AC asks for it.
- AC4: the Settings tab becomes one `Panel p-5` with a `SectionHeader` (title, saved status + "add section" as actions), then one toolbar (filter, count, engine-scope select), the switches with their hints, then rows; the engine-scope explanations and the legend become `text-xs text-ink-muted` hint lines instead of boxed blocks.
- All four ACs are proven by one new flow `config-rows-calm` (one user-facing surface, the profile editor); each D adds its own step, so the test lives with the D that implements it.

## Plan

Reference: DS-A3 `#editor` (`src/renderer/design/archetypes.tsx` `EditorScreen`, rows at :341-358): `Panel p-5`, `SectionHeader` with the add action, filter, switch, rows of label + cvar name left and one `sm` control right.

1. D1 kit: `Slider` in `controls.tsx`; `danger` flag on `MenuItem`. Design doc's kit table / DS-C2 count updated.
2. D2 cvar rows: two-column grid, the kit `Slider`, value facts into the meta line. New flow `config-rows-calm` with the geometry step at 1280x800 and 940x620.
3. D3 Settings tab: one panel, section header, toolbar, hints. Flow step for the order.
4. D4 Controls rows: Edit/Rename/Remove into the row kebab; three flows open the menu first; systems doc line.
5. D5 primary bound slot: neutral selected look in `controls-grid.css`; flow step; changelog line.

Order D1 → D2 → D3, D4, D5 (D3–D5 are independent of each other; D4 needs D1).

## Deliverables

- [x] **D1 — Kit: `Slider` and a danger menu item.** In `src/renderer/src/components/ui/controls.tsx` add `Slider` (props: `min`, `max`, `step`, `value`, `onChange(value: string)`, `disabled`, `id`, `aria-labelledby`, `size: 'sm'|'md'` default `md`, `className` for layout). It renders one inline-flex box: the native `<input type="range">` (`accent-flame-500`, `min-w-0 flex-1`) and a `w-16` kit `Input type="number"` at the same size, labelled by a translated "current value" label (reuse `config.cvar.currentValue` → move it to `common.label.currentValue` if `common` has none). The box never overflows its own width (`min-w-0` on every child). In `src/renderer/src/components/ui/Menu.tsx` add optional `danger?: boolean` to `MenuItem`: label and icon in `text-danger`, hover tint `bg-danger/10`; nothing else changes. Tests: `controls.test.tsx` › "the slider and its number field report the same value"; `Menu.test.tsx` › "a danger item is marked as danger and still selects". Update `docs/design/README.md`: `Slider` in the kit table (need: a bounded number with a slider), `Menu` row mentions the danger item, DS-C2's raw-input count drops the cvar rows.
- [x] **D2 — Cvar rows: label left, one `sm` control right.** `src/renderer/src/modules/config/components/CvarRow.tsx`: `ROW_GRID` becomes `grid-cols-[minmax(0,1fr)_14rem]` (two columns) for both `CvarRow` and `PlainCvarRow`; the right cell holds exactly one control (choice `Select sm`, number/text `Input sm`, toggle `ToggleControl` right-aligned, slider the kit `Slider size="sm"` from D1 replacing the raw range + `w-16` input). The 108px value column is removed: its value-detail text (`= default`, `default · range`, `notOnEngine`, `noFacts` for plain rows) moves into the left block's meta line after the cvar name (`text-2xs text-ink-faint numeric`, truncating, `title` kept); the current-value repeat is dropped. Flag sub-rows span `col-span-2`. Edited border + `PencilLine` glyph unchanged. Tests: `CvarRow.test.tsx` › "a slider cvar renders one slider control and no separate value readout" and › "a changed cvar names its default and range beside the cvar name". New flow `scripts/flows/config-rows-calm.mjs` (mirror the open-profile steps and `resize` use of `scripts/flows/kit-control-sizes.mjs` / `config-header-geometry.mjs`): Plain Profile → Settings; for the **`sensitivity`** row explicitly, plus every visible cvar row, assert at 1280x800 and again after `resize(app, {width: 940, height: 620})` that the range, the number field and the label block have pairwise non-intersecting bounding boxes and every control lies inside its row's box; `shot` both widths.
- [x] **D3 — Settings tab: one section header, filter, rows.** `src/renderer/src/modules/config/SettingsTab.tsx` (+ `components/EngineScopeSelect.tsx`, `components/AutorecordSetting.tsx` only as far as their hint text moves): wrap the tab in one kit `Panel` (`p-5 space-y-4`) with kit `SectionHeader` (title `common.label.settings`, `description` = the legend's text, `actions` = saved/saving status + the "add section" button) replacing the hand-built `h3` row (L749-770). Below it one toolbar row without its own border/background box: filter `Input size="sm"` (keep its `aria-label` "Filter cvars…" and keep it the first label-less text input — `kit-control-sizes.mjs` and `SettingsTab.dnd.test.tsx` select it that way), the count, the `EngineScopeSelect` control. Then the switches (unsaved only, write catalogue defaults, autorecord) with their hints as kit `Switch` hints; `EngineScopeSelect`'s explanatory paragraphs become one `text-xs text-ink-muted` hint line under the toolbar. The legend paragraph at L1084-1090 is removed (its text is the header description). Section rows below unchanged. Add a `data-testid="config-settings-panel"` on the panel. Test: step in `scripts/flows/config-rows-calm.mjs` › "the settings panel is one header, then the filter, then the rows": inside `config-settings-panel` the `h2` "Settings" is above the filter, the filter above the first cvar row, and the filter's parent row has no border (computed `border-top-width` 0).
- [x] **D4 — Controls rows: one action set, remove in the menu.** `src/renderer/src/modules/config/components/ControlsEntryRow.tsx`: drop the three `IconButton`s for `entry.kind === 'action'` (L350-375); pass `onEdit`, `onRename`, `onRemove` (only for action entries) into `ControlsRowMenu`. `components/ControlsRowMenu.tsx`: items Edit (`testId: action-edit-<id>`), Rename… , separator-free order Move up / Move down / Move to… / Make bindable / Edit / Rename… / Remove… (last, `danger: true`, `common.action.removeEllipsis`); update its header comment; kebab label key `config.controls.actions.menuFor` "Actions for {{name}}" (remove `moveMenuFor` from the en locale). Keep row memoisation intact: callbacks go through the existing `ctx`, no new inline objects that defeat `ControlsGrid` memo (the "re-rendering the grid with unchanged props re-renders no row" test must stay green). Update flows that click the old buttons to open the kebab first: `scripts/flows/alias-rename-dialog.mjs` (L28, L81 → `menuitem` "Rename…"), `scripts/flows/controls-subcategory.mjs` (L46), `scripts/flows/unsaved-diff.mjs` (L86). One line in `docs/systems/config-module.md` › Binding decisions: row actions (edit, rename, remove) live in the row menu; Remove is its danger item. Tests: `ControlsEntryRow.test.tsx` › "an action row shows the same buttons as any other row and removes through its menu"; step in `config-rows-calm.mjs` › "every controls row shows the same action buttons": on Controls, the "Multi Bind" row and a catalogue row have the same visible button names, no visible danger button, and Remove… is a `menuitem` of the kebab.
- [x] **D5 — Bound key slot: neutral selected look.** `src/renderer/src/styles/controls-grid.css`: `.ctrl-slot.is-primary-bound` → `background: color-mix(in srgb, var(--color-flame-900) 30%, transparent)`, `color: var(--color-flame-200)`, `border-color: var(--color-flame-800)`; no gradient. The inverse `.is-primary-bound .ctrl-cap` rule becomes the neutral cap (or is deleted if the default cap reads on the tint). Tokens only (DS-T1). Test: step in `config-rows-calm.mjs` › "a bound key slot uses the selected tint, not a flame fill": on Controls the first `.ctrl-slot.is-primary-bound` has computed `background-image: none` and a `color` equal to a probe element's computed `var(--color-flame-200)`. One `### Changed` line in `CHANGELOG.md`: "Config profile: calmer setting rows, one action menu per control row, quieter bound keys."

## Model Hints

All Ds default tier.

Review: → default

## Acceptance Tests

- AC1 → e2e `scripts/flows/config-rows-calm.mjs` › `config-rows-calm` (D2 step "cvar rows do not overlap at 1280x800 and 940x620"); unit `src/renderer/src/modules/config/components/CvarRow.test.tsx` › "a slider cvar renders one slider control and no separate value readout" (D2); kit unit `src/renderer/src/components/ui/controls.test.tsx` › "the slider and its number field report the same value" (D1).
- AC2 → e2e `scripts/flows/config-rows-calm.mjs` › `config-rows-calm` (D4 step "every controls row shows the same action buttons"); unit `src/renderer/src/modules/config/components/ControlsEntryRow.test.tsx` › "an action row shows the same buttons as any other row and removes through its menu" (D4); `src/renderer/src/components/ui/Menu.test.tsx` › "a danger item is marked as danger and still selects" (D1).
- AC3 → e2e `scripts/flows/config-rows-calm.mjs` › `config-rows-calm` (D5 step "a bound key slot uses the selected tint, not a flame fill").
- AC4 → e2e `scripts/flows/config-rows-calm.mjs` › `config-rows-calm` (D3 step "the settings panel is one header, then the filter, then the rows").

## Done

Cvar rows are two columns (label and meta left, one `sm` control right, kit `Slider` for sliders), the Settings tab is one panel with a section header, filter and hints, controls rows share one action set with Edit/Rename/Remove in the row menu (Remove is a `danger` item), and a bound key slot uses the selected tint.

Change type: feat

Commit message: `340: calm cvar rows, one action menu per controls row, bound keys use the selected tint`

Verification (narrow gate): typecheck, lint, build:dev, `vitest run --changed HEAD` (1760 tests), prettier, design scan, flow-select/wait-scan tests green; flows config-rows-calm, alias-rename-dialog, controls-subcategory, unsaved-diff, kit-control-sizes, grenade-rows-take-a-key, autorecord-setting, config-header-geometry OK. Review 1: PASS. AC1-AC4 proven by the named flow steps in `config-rows-calm.mjs` plus the unit tests named under Acceptance Tests, all ran green. No manual residue.

Decisions:

- Review finding "AC3 step checks only background-image": the step now also requires a background alpha below 0.5.
- `SettingsTab` panel width `max-w-[1000px]` became `max-w-5xl` (DS-T5 arbitrary value on a changed line).
- `areas.json` row config-settings was at the 12-flow limit: `tabs-keyboard` dropped from it (still selected by three other area rows), `config-rows-calm` added.
- D1 agent also moved `config.cvar.currentValue` to `common.label.currentValue`; D2 fixed a width bug in `Slider` (number field wrapper).
- Unfixed, accepted: the legend's "unsaved change" swatch text is gone (header description keeps the "= default" sentence); raw `<button>` hits DS-C1 on untouched lines (SettingsTab, ControlsEntryRow, CvarRow).
- Not caused by this story: `npm run check:docs` reports broken links in `docs/requirements/done/338|339|342|350`; e2e-story selection not observed; covered by the sprint gate.

tiers: D 5 / hard 0 · review default · cycles 1 · agents 7

- Sprint gate regression: flow `custom-action-row` still expected 4 icon buttons in the Options cell; it now asserts the lone row-menu button inside the cell and that the menu reveals Edit/Rename/Remove.
