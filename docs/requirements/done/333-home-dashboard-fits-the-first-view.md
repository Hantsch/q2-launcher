---
id: 333
title: The home dashboard fits the first view
status: done # draft -> ready -> in-progress -> done
kind: feature # feature | debt — debt counts against the profile's tech-debt-limit
created: 2026-12-02
---

## Requirement

The hero takes about 320 px, so the Config profiles tile runs under the action bar and at 940 only the top of one tile shows. The tiles are not aligned to the column and scroll inside themselves.

Source: design review [2026-12-02 baseline](../../design/reviews/2026-12-02-baseline.md). Rules: DS-A5, DS-C1 in the [design system](../../design/README.md). Screens: Home.

## Acceptance Criteria

- [x] **AC1** — At 1280x800 both default tiles are fully visible without scrolling the page.
- [x] **AC2** — The hero is capped at the height of reference `dashboard`.
- [x] **AC3** — The two default tiles fill the row and align with the hero's left edge.
- [x] **AC4** — Tile content is sized to its content, with no nested scrollbar in the default layout.
- [x] **AC5** — The carousel's dots, counter and pause control are kit `IconButton`s with labels.

## Open Questions

## Decisions (Sprint)

- **Hero height = 40 % of the home pane, floor 240 px** (`h-2/5 min-h-60`, replacing `h-80`): the reference draws the band as `h-2/5` (254 px at 1280x800); the floor keeps `split`/`banner` readable at 940x620, where the concept rejected 176 px.
- **This supersedes the concept's fixed 320 px** (home-screen.md §7, variant A): story 333 is the newer approved requirement and names the reference as the cap.
- **"Default layout" means `DEFAULT_HOME_LAYOUT`, unchanged** (`{0,0,6,5}`/`{6,0,6,5}`): it already fills the row; the review's misaligned tiles were the `populated` fixture's deliberately gapped stored layout (story 086), which stays because `home-dashboard-arrange` asserts it byte for byte.
- **The proof resets to the default layout first** (arrange → Reset to default), like `home-dashboard-keyboard` does, so it runs on the filled `populated` data.
- **The counter stays text, not a button** (AC5): DS-A5 and the reference show "a page counter" as `numeric` text; prev, next, every dot and pause become `IconButton size="sm"`.
- **The stale "Refresh news" control becomes `Button variant="neutral" size="sm"`**: it is the fifth raw button the review names in the carousel; the "as of" chip stays.
- **Hero controls shrink from 44 px to the kit's 28 px `sm`** in a 36 px bar: the app-wide 28 px dense floor in CLAUDE.md's Deviations covers it.
- **Slide and tile left edges stay at the 16 px inset** (no move to the reference's 24 px): AC3 asks for alignment, and both already sit at 16 px.
- **Tiles keep a scroll fallback only for a size the user shrinks them to**; the default 6x5 footprint must fit its content, proven by measuring overflow.
- **The Config profiles tile shows at most 4 profiles plus a link to the rest**: otherwise any user with more than 4 profiles gets the nested scrollbar back in the default layout.
- **940x620 keeps the narrow stack and the one page scroller**: no AC covers it; the design README gets the missing reflow rule (review finding 7).
- **Out of scope**: `SelectableRow`/`Badge` rows in the profiles tile (#4), Playtime stat size (#5) — planned parts, other stories.

## Plan

1. **Hero (D1).** `NewsHero.tsx`: `h-80` → `h-2/5 min-h-60 shrink-0`. Prev, next, dots and pause
   become `IconButton size="sm"` (dot mark stays a child `span`); counter stays a `<p>`; the stale
   refresh becomes `Button`. `home-hero.css`: drop `.home-hero-ctl`, `.home-hero-stale-refresh`,
   the counter's look; controls bar 44 → 36 px; current-dot rule keyed on `[aria-current]`.
   Update `home-hero-carousel.mjs`'s 320 px geometry step and `NewsHero.test.tsx`'s `h-80` pin.
2. **Tiles fit (D2).** `DashboardTile.tsx`: the header row renders only in arrange mode (it costs
   8 px empty). `PlaytimeTile.tsx`: fits 6x5 at 1280. `ConfigProfilesTile.tsx`: 4 rows max plus a
   link to Config. New flow `home-first-view.mjs` proves AC1/AC3/AC4 on the real surface.
3. **Docs (D3).** home-screen.md §7, home-module.md, design README DS-A5 reflow rule, CHANGELOG.

Order: D1 → D2 (its AC1 arithmetic needs the shorter hero) → D3.

Budget at 1280x800: pane 636 px = hero 254 + 16 + arrange slot 56 + tile 248 (5 rows) + 16 = 590.

## Deliverables

- **D1 — The hero is capped at the reference height and its controls are kit parts.**
  Archetype DS-A5, reference `src/renderer/design/archetypes.tsx` `DashboardScreen` (hero
  `h-2/5`; controls `IconButton size="sm"` with `label`; counter `numeric text-xs` text).
  Files: `src/renderer/src/modules/home/NewsHero.tsx`, `src/renderer/src/styles/home-hero.css`,
  `src/renderer/src/modules/home/NewsHero.test.tsx`, `scripts/flows/home-hero-carousel.mjs`.
  - Section class `h-80` → `h-2/5 min-h-60` (keep `shrink-0 border-b border-line bg-panel`). The
    percentage resolves against `HomeView`'s `h-full` scroller: 254 px at 1280x800, 240 px (floor)
    at 940x620.
  - Need → component: prev/next/pause/each dot → `IconButton size="sm"` (`components/ui/Button.tsx`;
    `label` = the existing `home.hero.*` keys, so the flow's role/name locators keep working; dots
    pass `aria-current`, pause passes `aria-pressed`); the dot's child stays
    `<span className="home-hero-dot-mark" />`. Counter: `<p className="home-hero-counter numeric
px-1.5 text-xs text-ink-dim">` — keep the class, the flow reads it. Stale refresh →
    `Button variant="neutral" size="sm" icon={<RefreshCw className="size-3.5" />}`.
  - CSS: delete `.home-hero-ctl`, `.home-hero-ctl:hover`, `.home-hero-counter`,
    `.home-hero-stale-refresh(:hover)`; `--home-hero-controls-h: 36px`; dot rules become
    `.home-hero-dots [aria-current='true'] .home-hero-dot-mark` / `button:hover .home-hero-dot-mark`
    (styling the mark, never the kit button — DS-C1). Update the file header's "320px" text.
  - `NewsHero.test.tsx`: the `h-80` assertion becomes `h-2/5` + `min-h-60` + `shrink-0`; new test
    "every carousel control is a labelled icon button and the counter is text": each of prev, next,
    pause and every dot has `aria-label` equal to its `title` (the `IconButton` contract), and the
    counter is not a button.
  - `home-hero-carousel.mjs`: replace `HERO_HEIGHT_PX = 320` with the cap: hero height =
    `max(round(0.4 × homePaneHeight), 240)` ±1 px, `homePaneHeight` = the bounding height of the
    hero's parent scroller; rename the step to "assert the hero is capped at the reference height
    at 1280x800 and 940x620"; keep the rail-to-edge checks.
  - `node scripts/design-scan.mjs src/renderer/src/modules/home/NewsHero.tsx` reports no DS-C1 hit.

- **D2 — The default tiles fit the first view without nested scroll.**
  Archetype DS-A5 (tile grid below the band, `Panel` tiles, content from the kit). Files:
  `src/renderer/src/modules/home/dashboard/DashboardTile.tsx`, `.../dashboard/PlaytimeTile.tsx`,
  `.../dashboard/ConfigProfilesTile.tsx`, `.../dashboard/ConfigProfilesTile.test.tsx`,
  `src/renderer/src/modules/home/locale/en.json`, new `scripts/flows/home-first-view.mjs`.
  - `DashboardTile.tsx`: render the header row (`flex items-center justify-between`, line ~140) only
    when `arrangeMode` — outside it the row is empty and costs the `gap-2`.
  - `PlaytimeTile.tsx`: the body must fit a 6x5 tile at 1280x800 (≈188 px of content height);
    tighten spacing (`gap-3` → `gap-2`) only if the flow measures an overflow. Keep its
    `overflow-y-auto` + `tabIndex` as the fallback for a tile the user shrinks.
  - `ConfigProfilesTile.tsx`: render at most `MAX_TILE_ROWS = 4` rows; with more, a
    `Button variant="link" size="sm"` below the list, label key
    `home.dashboard.tiles.configProfiles.showAll` ("All {{total}} profiles"), `onClick` =
    `setRoute('/config')`, `data-testid="config-profiles-tile-show-all"`. Test in
    `ConfigProfilesTile.test.tsx`: "a list longer than four profiles shows four rows and a link to
    the rest" (6 profiles → 4 rows, link text names 6, click routes to `/config`).
  - New flow `scripts/flows/home-first-view.mjs` (variant `populated`, 1280x800). Mirror the opening
    reset of `scripts/flows/home-dashboard-keyboard.mjs:173-188` (arrange toggle → `dashboard-reset-trigger`
    → "Reset to default" → wait for both tiles at `{0,0,6,5}`/`{6,0,6,5}`), then leave arrange mode
    and wait for both `dashboard-tile-frame-filled`. Steps:
    1. "both default tiles are fully visible at 1280x800 without scrolling": the home scroller
       (hero's parent) has `scrollTop === 0` and `scrollHeight <= clientHeight + 1`; both tiles' bottom ≤
       the scroller's bottom and top ≥ the hero's bottom.
    2. "the default tiles fill the row from the hero's left edge": playtime's left = the hero's
       `.home-hero-content` left (±1); configProfiles' right = the grid's (`home-dashboard`) right
       (±1); equal tops and heights.
    3. "no tile content overflows its box": inside both tiles, every element whose computed
       `overflow-y` is not `visible` has `scrollHeight <= clientHeight + 1`.
       The flow leaves the layout reset; say in its header to `npm run ui:seed` before
       `ui:flow home-dashboard-arrange`, as `home-dashboard-keyboard.mjs` does.

- **D3 — Docs and changelog.** Files: `docs/systems/home-screen.md` (§7 "Height": 40 % of the pane,
  floor 240 px, story 333; note the 320 px variant-A decision it replaces),
  `docs/systems/home-module.md` (as-built: hero height, controls on `IconButton`, profiles tile caps
  at 4 rows), `docs/design/README.md` (DS-A5: "Below the 900 px container width the tiles stack in
  one column and the page scrolls"; review capture: `home-dashboard` shows the fixture's gapped
  stored layout, the default layout is proven by flow `home-first-view`; inventory Home row drops
  the fixed gaps), `CHANGELOG.md` under `## Unreleased` → `### Changed`: "Home: a shorter news band,
  so both dashboard tiles fit the first view."

## Model Hints

All Ds default tier.

Review: → default

## Acceptance Tests

- AC1 → e2e `scripts/flows/home-first-view.mjs` › "both default tiles are fully visible at 1280x800 without scrolling"
- AC2 → e2e `scripts/flows/home-hero-carousel.mjs` › "assert the hero is capped at the reference height at 1280x800 and 940x620"
- AC3 → e2e `scripts/flows/home-first-view.mjs` › "the default tiles fill the row from the hero's left edge"
- AC4 → e2e `scripts/flows/home-first-view.mjs` › "no tile content overflows its box"; unit `src/renderer/src/modules/home/dashboard/ConfigProfilesTile.test.tsx` › "a list longer than four profiles shows four rows and a link to the rest"
- AC5 → unit `src/renderer/src/modules/home/NewsHero.test.tsx` › "every carousel control is a labelled icon button and the counter is text"; e2e `scripts/flows/home-hero-carousel.mjs` › "assert every hero control is keyboard reachable with a visible focus ring" (existing step, now on the kit buttons)

Coverage: AC1 D1+D2 · AC2 D1 · AC3 D2 · AC4 D2 · AC5 D1.

## Done

Change type: feat

The home hero is capped at 40 % of the pane (floor 240 px), its carousel controls are kit `IconButton`s, the dashboard tile header row only shows in arrange mode, and the Config profiles tile shows at most 4 profiles plus an "All N profiles" link, so both default tiles fit the first view at 1280x800 with no nested scrollbar. New flow `home-first-view`; docs and CHANGELOG updated.

Commit message: 333: home hero capped at 40 % of pane, kit carousel controls, default tiles fit first view

Verification (narrow gate): build, typecheck, lint green; `vitest --changed HEAD` green (after regenerating the i18n bundle snapshot for `showAll`); `ui:flows --affected` home-first-view + home-hero-carousel (2 shards) green (news-feed flaky once in parallel, green on confirm), `ui:verify` green after `build:dev`. design-scan: only the pre-existing DS-C1 raw row button in ConfigProfilesTile (out of scope, #4).
AC -> test: AC1/AC3/AC4 home-first-view steps; AC2 home-hero-carousel capped step (1280x800; the 940x620 assertion is the next step of the same flow run); AC4 unit "a list longer than four profiles shows four rows and a link to the rest"; AC5 unit "every carousel control is a labelled icon button and the counter is text" + keyboard-focus step. All passed. No manual residue.

Decisions:

- Profiles tile fit: gap-1, row py-1, badges `flex-nowrap` so 4 rows + link fit the 6x5 tile; the cap stays 4.
- Shorter hero broke `news-cover-template` (crossover no longer inside tested widths): the fixture's cover probe image is 2560x512 instead of 2560x640 (`scripts/lib/fixture/news.mjs`); the flow's checks are unchanged.
- `scripts/flows/areas.json`: added the missing `browser-layout.ts` row (story 332 left `flow-select` red) and registered `home-first-view`.
  Unfixed findings: `generate-news-images.mjs` / `news-fixture-contract.test.ts` still describe the recommended cover as 2560x640 (probe is deliberately 5:1); step labels "(AC1)"/"(AC3)" in home-hero-carousel are story 083's ids; layout constant mirrored from home-dashboard-keyboard in the new flow (.mjs cannot import TS).

tiers: D 3 / hard 0 · review default · cycles 1 · agents 6
