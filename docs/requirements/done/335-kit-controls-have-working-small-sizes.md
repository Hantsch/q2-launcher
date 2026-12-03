---
id: 335
title: Kit controls have a working small size
status: done # draft -> ready -> in-progress -> done
kind: feature # feature | debt — debt counts against the profile's tech-debt-limit
created: 2026-12-02
---

## Requirement

`cn` does not merge classes, so size overrides on kit controls (`h-6`, `h-7`, `h-8`, `h-11`) are silently ignored: the action bar's map select asks for 24 px and renders 36 px. The kit needs a real `sm` size.

Source: design review [2026-12-02 baseline](../../design/reviews/2026-12-02-baseline.md). Rules: DS-T9, DS-C1 in the [design system](../../design/README.md). Screens: Shell chrome, Library, Config profile, Demos, Cinema overlay.

## Acceptance Criteria

- [x] **AC1** — `Select` and `Input` accept `size="sm"` and render at the design system's dense height.
- [x] **AC2** — The action bar map selects, the runner Steam select, the settings filter, the cvar row inputs and the demo checkboxes use kit sizes, not `className` height overrides.
- [x] **AC3** — The Cinema overlay select uses a kit size or a documented overlay size.
- [x] **AC4** — The design scan reports no own-look height override on a kit control.

## Open Questions

## Decisions (Sprint)

- **Sizes:** `Select` and `Input` take `size`: `xs` 24 px (`h-6`), `sm` 28 px (`h-7`), `md` 36 px (`h-9`, default), `lg` 44 px (`h-11`) — DS-T9 names the 24 and 28 px tiers, and `lg` keeps the 44 px the timeline and cinema speed selects render today.
- **`xs` exists although AC1 only names `sm`:** the action bar's game-dir and map selects and the Raw File tab's section select stay at 24 px — DS-T9's in-row/toolbar tier, and CLAUDE.md already lists the Raw File tab select at 24 px.
- **`sm` sites:** runner Steam select, settings filter, master-source and watchlist selects, demo/timeline comment inputs and every cvar row control — they are dense-row controls, the DS-T9 28 px tier.
- **Cinema overlay (AC3):** its speed select (and the demo timeline's) uses the kit `lg` size, documented in DS-T9 as the transport-row size — one kit size for both transport rows beats an overlay-only size; `Select lg` (44) deliberately differs from `Button lg` (52, the PLAY row).
- **Small sizes carry `text-xs` and tighter padding,** like `Button sm` — the design system's small step is for dense rows; the comment inputs therefore drop from 14 to 12 px text.
- **Height lives only in the size map:** `FIELD_BASE` loses `h-9`, every other `FIELD_BASE` user (`MultiSelect`, `TextArea`, `PathPicker`) keeps its current height explicitly — so no control ever carries two competing height classes.
- **`cn` stays plain clsx** (no tailwind-merge) — the criteria ask for kit sizes; changing merge semantics for every `cn` call is a different, app-wide change.
- **Checkbox keeps its single size;** the demo filter checkboxes only drop `min-h-11` — the review recommends removing it, and the 44 px floor it served is superseded by CLAUDE.md's desktop deviation.
- **Cvar rows:** the raw number inputs become kit `Input size="sm"`; the range input stays native (no kit slider exists; DS-C2 work), and the slider's numeric field gets its fixed width from a wrapper `div` because `cn` cannot override the kit's `w-full`.
- **Not in scope:** `MasterSourceRow`'s raw text input (a DS-C2 native control, not a kit override), the cvar row overlap at 1280 px (review Config profile #1 — not in the criteria) and width classes on kit controls (layout, allowed by DS-C1).
- **The scanner names a height override first:** the own-look check reports a height class (`h-*`, `min-h-*`) before any other look class on the same tag — otherwise `text-xs h-6` would hide the height behind `text-xs` and AC4 could not be checked.
- **One new flow, on Config profile:** only real CSS proves "renders at 28 px" (the bug was a class present and losing), and the default fixture's Plain Profile shows both an `sm` (settings filter, cvar input) and an `xs` (Raw tab section select) control.
- **No `docs/systems/` module doc changes:** no module behaviour changes; the kit's doc is the design system, whose DS-T9 and map row D1 updates.

## Plan

1. **Kit (D1):** a size map in `controls.tsx` for `Select`/`Input` (`xs`/`sm`/`md`/`lg`), height out of `FIELD_BASE`; the scanner reports height overrides first; DS-T9 and the map row in `docs/design/README.md` move from "planned" to "in code".
2. **Call sites, shell/library/servers/config (D2):** `ActionBar` (2× `xs`), `RawFileTab` (`xs`), `RunnerSection`, `SettingsTab` filter, `MasterSourceRow`, `WatchlistRow` (`sm`) — `className` keeps layout only.
3. **Call sites, replays (D3):** `CinemaOverlay` + `DemoTimeline` (`lg`), `DemoCommentsList` + `TimelineComments` (`sm`), `DemoListFilterBar` (drop `min-h-11`).
4. **Cvar rows + guards (D4):** `CvarRow` controls on kit `sm`; a repo-wide scan test that no kit control overrides its height; flow `kit-control-sizes` measures the real heights on Config profile.

Order D1 → D2/D3 (independent) → D4. Lands after 344 (token cleanup) on the cleaned token set.

## Deliverables

- [x] **D1 — Kit sizes for `Select` and `Input`.** In `src/renderer/src/components/ui/controls.tsx`: add `size?: 'xs' | 'sm' | 'md' | 'lg'` (default `md`) to `Select` and `Input`, mapped like `Button.tsx`'s `SIZES` record: `xs` `h-6 px-2 text-xs`, `sm` `h-7 px-2 text-xs`, `md` `h-9 px-2.5 text-sm`, `lg` `h-11 px-2.5 text-sm`. Remove `h-9`, `px-2.5` and `text-sm` from `FIELD_BASE` so each rendered control carries **exactly one** `h-*` class (`cn` is plain clsx and does not merge — a second height class loses or wins by stylesheet order). `Select` at `xs`/`sm`: `pr-7` and a `size-3.5` chevron at `right-2`; at `md`/`lg` today's `pr-8`/`size-4`. Keep every other `FIELD_BASE` user at its current look: `TextArea` (`min-h-20 py-2`, no `h-auto` needed any more, plus `px-2.5 text-sm`), `PathPicker` (`h-9 px-2.5`, keeps its `text-xs`), `src/renderer/src/components/ui/MultiSelect.tsx` (add `h-9 px-2.5 text-sm`). In `scripts/design-scan.mjs`, the own-look check on a kit-control tag (around `kitControlTags`/`LOOK_CLASS`) reports a height class (`h-*`, `min-h-*`, with any variant prefix or `!`) when the tag has one, before any other look class. Update `docs/design/README.md`: DS-T9 states the four sizes (24/28/36/44, `lg` = transport-row size for the demo timeline and cinema overlay, `Select lg` ≠ `Button lg`) as in code, no longer "Planned"; the map row "Control size `sm`" names `size="xs|sm|lg"`. Tests: `src/renderer/src/components/ui/controls.test.tsx` › "each Select and Input size renders exactly one height class" (every size: the expected `h-*` present, no other `h-*` class on the `<select>`/`<input>`); `scripts/design-scan.test.mjs` › "a height override on a kit control is the hit even after another look class" (`<Select className="w-44 text-xs h-6" />` reports `h-6`).
- [x] **D2 — Shell, Library, Servers and Config call sites use kit sizes.** Replace the `className` height/padding/text overrides with a `size` prop, leaving only layout classes (width, flex, margin): `src/renderer/src/components/shell/ActionBar.tsx` game-dir select (~:267) and map select `actionbar-map` (~:352) → `size="xs"`, `className="w-44"`; `src/renderer/src/modules/config/RawFileTab.tsx` section select (~:285, today `h-6! w-auto text-xs`) → `size="xs"`, `className="w-auto"` (also trim the nearby comment ~:171 that explains the `h-9` fight if it no longer holds); `src/renderer/src/components/installations/RunnerSection.tsx` Steam select (~:155) → `size="sm"`, `className="w-56"`; `src/renderer/src/modules/config/SettingsTab.tsx` filter `Input` (~:782, `h-8`) → `size="sm"`, `className="min-w-40 flex-1"`; `src/renderer/src/modules/servers/MasterSourceRow.tsx` `Select` (~:73) and `src/renderer/src/modules/servers/watchlist/WatchlistRow.tsx` `Select` (~:132) → `size="sm"`, `className="w-28"`. `MasterSourceRow`'s raw `<input>` stays untouched. Acceptance: `node scripts/design-scan.mjs <these files>` reports no `own look on <Select>`/`<Input>` hit; existing tests in `src/renderer/src/components/shell/ActionBar.test.tsx` stay green.
- [x] **D3 — Replays call sites use kit sizes.** `src/renderer/src/modules/replays/cinema/CinemaOverlay.tsx` speed select `cinema-speed` (~:230, `cn('h-11! w-24', FOCUS_RING)`) and `src/renderer/src/modules/replays/components/DemoTimeline.tsx` speed select (~:460, same classes) → `size="lg"`, `className={cn('w-24', FOCUS_RING)}`; `src/renderer/src/modules/replays/components/DemoCommentsList.tsx` (~:121) and `src/renderer/src/modules/replays/components/TimelineComments.tsx` (~:136) `Input` (`h-7 min-w-0 flex-1 text-sm`) → `size="sm"`, `className="min-w-0 flex-1"`; `src/renderer/src/modules/replays/DemoListFilterBar.tsx` favourites and tag `Checkbox`es (~:166, ~:183) → drop `className="min-h-11"`. Test: `src/renderer/src/modules/replays/cinema/CinemaOverlay.test.tsx` › "the speed select uses the kit's transport size" (the `cinema-speed` element has `h-11` and no other `h-*` class).
- [x] **D4 — Cvar row controls on kit `sm`, plus the guards.** In `src/renderer/src/modules/config/components/CvarRow.tsx`: every value control is a kit control at `size="sm"` — the choice `Select` (~:579), the text `Input`s (~:453, ~:642), and the two raw `<input type="number">` (~:610 slider companion, ~:626 plain number) become kit `Input type="number" size="sm"` with the same props; delete `NUMERIC_FIELD`/`SLIDER_NUMERIC_FIELD` and their comment. The slider's numeric field gets its fixed width from a wrapper `<div className="w-16 shrink-0">` (the kit `Input` is `w-full` and `cn` cannot override it); keep the tabular `numeric` class on the number inputs or their wrapper. The `<input type="range">` stays native. Test: `scripts/design-scan.test.mjs` › "no kit control in the renderer overrides its height" — runs `scanText` over `surfaceFiles()` and expects no `DS-C1` hit whose message matches `own look on <\w+>: (min-)?h-`. Flow: new `scripts/flows/kit-control-sizes.mjs` (mirror `scripts/flows/config-header-geometry.mjs`'s step/shot/fail shape and its Plain Profile selection) — opens Plain Profile, Settings tab: the filter input and the first cvar row text or number input measure 28 px tall (`getBoundingClientRect().height`, ±0.5); Raw File tab: the section select measures 24 px. Select by role/aria-label, or add a `data-testid` where none exists.

## Model Hints

- All deliverables on the default tier: each is a bounded rename of classes to a prop; the one subtlety (one height class per control, the `w-16` wrapper) is spelled out in the D.

Review: → default

## Acceptance Tests

- AC1 → unit `src/renderer/src/components/ui/controls.test.tsx` › "each Select and Input size renders exactly one height class" (D1); real-render proof in e2e `scripts/flows/kit-control-sizes.mjs` › `kit-control-sizes` (D4).
- AC2 → e2e `scripts/flows/kit-control-sizes.mjs` › `kit-control-sizes` (settings filter and cvar row input at 28 px, D4) and unit `scripts/design-scan.test.mjs` › "no kit control in the renderer overrides its height" (no override left at any named site, D2–D4).
- AC3 → unit `src/renderer/src/modules/replays/cinema/CinemaOverlay.test.tsx` › "the speed select uses the kit's transport size" (D3).
- AC4 → unit `scripts/design-scan.test.mjs` › "no kit control in the renderer overrides its height" (D4), relying on "a height override on a kit control is the hit even after another look class" (D1).

## Done

Kit `Select`/`Input` take `size` xs/sm/md/lg (24/28/36/44 px, one height class each); every named call site (action bar, Raw tab, runner, settings filter, cvar rows, servers, replays) uses it; scanner reports height overrides first; DS-T9 in code; new flow `kit-control-sizes`.

Change type: fix
Commit: 335: kit Select/Input sizes xs/sm/md/lg, call sites on kit sizes, height-override scan guard + flow

Verification (narrow gate): build:dev, typecheck, lint, `vitest --changed HEAD` (64 files) green; review cycle 1 found prettier failures (4 replays files, fixed), a scan-test regex missing variant/`!` heights (widened), now green. Flows run by name, each OK: kit-control-sizes, action-bar-view, runner-choice-compact, raw-inline-edit, servers-master-sources, servers-watchlist, replays-cinema, replays-timeline, replays-demo-comments, replays-date-filter, replays-filter-search, autorecord-setting, tabs-keyboard. `ui:flows --affected` shard 1/2 exceeded the call limit (stopped, not observed), 2/2 not run; home-dashboard-arrange, mods-view, downloads-tab not run (known pre-existing red).
AC -> test: AC1 controls.test.tsx "each Select and Input size renders exactly one height class" + flow kit-control-sizes; AC2 flow + design-scan.test.mjs "no kit control in the renderer overrides its height"; AC3 CinemaOverlay.test.tsx "the speed select uses the kit's transport size"; AC4 design-scan.test.mjs (both), all passed. No manual residue.

Decisions: areas.json config-settings row would exceed its 12-flow cap, so `kit-control-sizes` replaced `config-header-geometry` there (still in its other rows). `planned.tsx` FIELD_SM adapted to the slimmer FIELD_BASE. TitleBar.tsx is prettier-unformatted at HEAD (not this story's; left untouched). Design scan on test files reports aria-label literals; tests are outside the scanned surface.

tiers: D 4 / hard 0 · review default · cycles 1 · agents 8
