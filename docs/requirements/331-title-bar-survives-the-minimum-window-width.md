---
id: 331
title: The title bar survives the minimum window width
status: ready # draft -> ready -> in-progress -> done
kind: feature # feature | debt — debt counts against the profile's tech-debt-limit
created: 2026-12-02
---

## Requirement

At 940 px the title bar pushes Settings and the window controls off-screen on every screen, so the window cannot be closed or moved from its chrome.

Source: design review [2026-12-02 baseline](../design/reviews/2026-12-02-baseline.md). Rules: DS-A0, open question 6 in the [design system](../design/README.md). Screens: Shell chrome; every screen at 940 px.

## Acceptance Criteria

- [ ] **AC1** — At 940x620 the Settings button and the minimise, maximise and close buttons are fully visible on every screen.
- [ ] **AC2** — Below the `lg` breakpoint the nav items show icons only, each with an accessible name; at 1280x800 the labels stay.
- [ ] **AC3** — The installation rail does not clip the QUAKE II wordmark at 940.

## Open Questions

## Decisions (Sprint)

- **Breakpoint is Tailwind's default `lg` (1024 px), the same one the wordmark already steps at.** The design review and open question 6 name `lg`, and one breakpoint for the whole bar keeps the wordmark and the nav changing together.
- **The label stays in the DOM as an `sr-only lg:not-sr-only` span, plus `title={label}` on the button.** Content gives the accessible name at every width without a second string, and `title` is the hover hint `UtilityButton` already uses for icon-only chrome buttons.
- **The right-hand cluster (Update, Downloads, Settings, window controls) gets `shrink-0`; nothing in it collapses.** It holds the only way to close the window, so it is the part that must never give way.
- **The header is also checked at 1024x700, the first width that shows labels.** Labels plus the full-size wordmark are the widest state of the bar, so the boundary is where a regression would first appear, though no AC names it.
- **"Every screen" means every top-level route reachable from the title bar's own buttons, read from the DOM.** The chrome is one component shared by every sub-screen, so the routes cover it, and reading the `nav-*` buttons keeps a new module covered without editing the flow.
- **AC3 is proven by the wordmark being fully inside header and window and on top at its corners (`elementFromPoint`).** The review traces the clip to the same shell overflow, so the fix is shared, and a hit-test catches both overflow and anything painted over the mark.
- **Token literals in the nav (`text-compact`, `tracking-[0.14em]`, the glow shadow) and a kit-level nav part (DS-C1) stay out.** Story 344 owns the tokens and DS-C1 is not in this sprint; touching them here would collide with 344's edit of the same lines.
- **The design README's DS-A0 gap and open question 6 are updated in this story.** The rule the review cited is answered by this change, and a gap left listed would be re-reported by the next review.

## Plan

1. `TitleBar.tsx` `NavItem`: wrap the label in `<span className="sr-only lg:not-sr-only">`, add `title={label}`, tighten padding below `lg` (`px-3 lg:px-4`); keep icon, planned dot and active underline. Give the wordmark block `data-testid="titlebar-wordmark"`. Right-hand cluster `shrink-0`.
2. New flow `scripts/flows/title-bar-min-width.mjs` (shape: `config-header-geometry.mjs`'s `resize` + rect asserts): at 940x620 visit every `nav-*` route and assert chrome, labels and wordmark; at 1024x700 and 1280x800 assert labels visible and no header overflow. Register it under `shell-window` in `scripts/flows/areas.json`.
3. `docs/design/README.md`: drop the DS-A0 940 px gap; mark open question 6 answered. `CHANGELOG.md`: one `### Fixed` line.

## Deliverables

- **D1 — The title bar fits 940 px: icon-only nav below `lg`, proven by one flow.**
  Files: `src/renderer/src/components/shell/TitleBar.tsx`, new `scripts/flows/title-bar-min-width.mjs`, `scripts/flows/areas.json`, `docs/design/README.md`, `CHANGELOG.md`.
  - Archetype DS-A0 shell chrome; reference is the app itself. No new kit component; token literals in `NavItem` (`text-compact`, `tracking-[0.14em]`, the `rgb()` glow) are left untouched (story 344 owns them).
  - `NavItem`: the visible label becomes `<span className="sr-only lg:not-sr-only">{label}</span>` (give it `data-nav-label`), the button gets `title={label}`; padding `px-3 lg:px-4`. Icon, `aria-current`, planned dot and active underline stay. Tailwind `lg` = 1024 px (no custom breakpoint in `styles/index.css`).
  - The right-hand `div` (UpdateButton, utility modules, Settings, separator, window buttons) gets `shrink-0`. Wordmark outer `div` gets `data-testid="titlebar-wordmark"`; its existing size step at `lg` stays.
  - Flow `title-bar-min-width.mjs` — mirror the step/shot/assert shape and the `resize(app, {width,height})` import from `scripts/lib/harness.mjs` used in `scripts/flows/config-header-geometry.mjs`; fixture `populated`. Steps:
    1. Resize to 940x620. Collect every `[data-testid^="nav-"]` button inside the `header` (skip `*-badge`). For each: click it, then assert `nav-settings`, the three window buttons (minimise/maximise by accessible name from `titlebar.minimize`/`titlebar.maximize` or `titlebar.restore`, close by `titlebar-close`) each have a bounding box with `x >= 0` and `x + width <= window.innerWidth` and `y + height <= header bottom`; and `header.scrollWidth <= header.clientWidth`.
    2. At 940: each primary nav button's `[data-nav-label]` span renders `<= 1px` wide, and `page.getByRole('button', { name: <label> })` resolves to that same `nav-*` button (accessible name kept).
    3. At 940: `titlebar-wordmark` has `scrollWidth <= clientWidth`, its rect lies inside the header and the window, and `document.elementFromPoint` at a point 2 px inside each of its four corners returns a node inside the wordmark.
    4. Resize to 1024x700, then 1280x800: each `[data-nav-label]` is wider than 1 px and the header does not overflow (`scrollWidth <= clientWidth`); Settings and close are inside the window.
  - Add `"title-bar-min-width"` to the `shell-window` area's `flows` in `scripts/flows/areas.json` (not a smoke tier).
  - `docs/design/README.md`: in DS-A0 remove "at 940 px the title bar's utility buttons are cut off (`mods@940x620`)" from Gaps and state the rule "below `lg` the nav shows icons only; Settings and the window controls never shrink"; open question 6 → answered (icons below `lg`, story 331); the inventory row "utility buttons cut off at 940" is removed.
  - `CHANGELOG.md` under `## Unreleased` → `### Fixed`: "- At the smallest window size the title bar keeps Settings and the window buttons in view."
  - Acceptance: the flow passes; `npm run ui:shot -- --screens=library,settings` at 940 shows the full bar.

## Model Hints

- D1 → default.
- Review: → default

## Acceptance Tests

- AC1 → e2e `scripts/flows/title-bar-min-width.mjs` › "Settings and the window controls stay inside the window on every screen at 940x620"
- AC2 → e2e `scripts/flows/title-bar-min-width.mjs` › "nav items show icons only with their names below lg and labels at 1280"
- AC3 → e2e `scripts/flows/title-bar-min-width.mjs` › "the wordmark is whole and uncovered at 940"

## Done
