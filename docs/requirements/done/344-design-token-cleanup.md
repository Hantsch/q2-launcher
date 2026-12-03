---
id: 344
title: Design token cleanup
status: done # draft -> ready -> in-progress -> done
kind: debt # feature | debt — debt counts against the profile's tech-debt-limit
created: 2026-12-02
---

## Requirement

Twelve font sizes, twelve letter spacings, eight off-tier radii and several literal glow shadows are in use where the design system has a handful of tokens.

Source: design review [2026-12-02 baseline](../../design/reviews/2026-12-02-baseline.md). Rules: DS-T2, DS-T4, DS-T6, DS-T7 in the [design system](../../design/README.md). Screens: Shell chrome, Servers, Demos, Mods, Home, Library, Cinema overlay.

## Acceptance Criteria

- [x] **AC1** — No `text-compact`, `text-base` or `text-xl` remains outside the documented exceptions.
- [x] **AC2** — Letter spacing uses `tracking-title` or `tracking-label`; the scan reports no DS-T4 hit outside its `ALLOW` table.
- [x] **AC3** — Radii are `xs`, `sm`, `md` or `full`; shadows are elevation tokens, and the flame glow is `shadow-flame`.
- [x] **AC4** — `npm run design:scan` reports no DS-T1, DS-T2, DS-T4, DS-T6 or DS-T7 hit.

## Open Questions

None.

## Decisions (Sprint)

- **Work from the scan at build time, not from a frozen line list.** 331 and 336 build first and rewrite the title bar and the eight hand-built headers, so each D fixes whatever DS-T1/T2/T4/T6/T7 hits remain in its files when it runs.
- **Two letter-spacing steps (design open question 3 recorded as decided).** AC2 already fixes the two tokens, so the recommendation (0.04/0.06/0.08em titles → `tracking-title`, 0.1–0.22em labels → `tracking-label`) is applied and the question is closed in the design document.
- **Role decides the tracking token, not the old value.** A display title or a name in `font-display` gets `tracking-title`; a stencil label, badge, caption or nav item gets `tracking-label` — that is DS-T4's own split.
- **`text-compact` → `text-xs`, and the token is deleted.** Nav labels and cvar names are dense rows (DS-T2 "small"), `xs` keeps the nav no wider than today for 331, and a deleted token cannot come back.
- **Modal and settings-section titles move to `text-lg` here, not in 341.** AC4 forbids every DS-T2 hit when 344 closes, 344 builds before 341, and the sprint already commits to the 18 px title step; 341 keeps its decision record and the reference-page check.
- **Numbers and glyphs → `text-lg`; position readouts and `Button size="lg"` → `text-sm`.** DS-T2 puts stat values on the title step and controls/body text on the body step; the timeline and cinema positions are body-size readouts.
- **The primary button's inner edge becomes a fourth shadow token `--shadow-edge`, not an `ALLOW` entry.** `ALLOW` is for accepted exceptions; this is a reused visual recipe, and AC3 asks for tokens.
- **Both literal glows become `shadow-flame` as it is.** AC3 names the token; the slightly different glow is the intended consolidation, not a regression.
- **Bare `rounded` → `rounded-sm` on rows and the breadcrumb, `rounded-md` on raised surfaces; `rounded-lg` → `rounded-md`; `shadow-lg`/`shadow-md` → `shadow-popover`.** DS-T6/DS-T7 assign exactly those tiers to those roles.
- **`--radius-lg`/`--radius-xl` stay in `@theme`.** The scan already flags their use; removing them is unrequested churn.
- **No new `ALLOW` entries for DS-T1/T2/T4/T6/T7, pinned by the ratchet test.** Silencing a hit through `ALLOW` is the one cheap way to fake AC4.
- **No CHANGELOG entry.** Debt story; the visible change is a few pixels of type and glow, not a feature or fix a user would look for.
- **No new e2e flow.** No criterion describes a user action; `/build`'s affected `ui:flows` and `ui:verify` screenshots cover rendering.

## Plan

Mechanical token swaps, cut by area so each D stays small; the last D adds the ratchet test and
updates the docs. Build order D1 → D5 (D5's test is green only after D1–D4).

1. D1 — tokens and kit: delete `--text-compact`, add `--shadow-edge`, fix the kit/shared component hits.
2. D2 — shell chrome and the style sheets.
3. D3 — config, home, mods, servers modules.
4. D4 — downloads module, Library/Planned/Settings views.
5. D5 — replays module, ratchet test in `scripts/design-scan.test.mjs`, design document and ARCHITECTURE.md.

Each D's own check: `node scripts/design-scan.mjs <its files>` shows no DS-T1/T2/T4/T6/T7 hit.

## Deliverables

Shared mapping (repeated in every D so it stands alone): **type** — `text-compact` → `text-xs`; titles and numbers/glyphs `text-base`/`text-xl` → `text-lg`; readouts and controls `text-base` → `text-sm`. **tracking** — by role: display title or name → `tracking-title`; stencil label, badge, caption, nav → `tracking-label`; in CSS `letter-spacing: var(--tracking-title|label)`. **radius** — bare `rounded` on rows/breadcrumbs/chips → `rounded-sm`; panels, cards, bars, drop zones → `rounded-md`; `rounded-lg` → `rounded-md`. **shadow** — flame glow literal → `shadow-flame`; `shadow-lg`/`shadow-md` → `shadow-popover`. Never add an `ALLOW` entry in `scripts/design-scan.mjs`; never touch the wordmark (`tracking-[0.18|0.3|0.38em]`, `text-display*`).

- [x] **D1 — Tokens and kit.** `src/renderer/src/styles/index.css`: delete `--text-compact` (fix the scale comment), add `--shadow-edge: 0 1px 0 rgb(255 255 255 / 0.3) inset;` in the elevation group. `components/ui/Button.tsx`: primary `shadow-[0_1px_0_rgb(...)_inset]` → `shadow-edge`; `lg` size `text-base` → `text-sm`. `components/ui/Modal.tsx` title `text-base` → `text-lg`, tracking → `tracking-title`. `components/ui/primitives.tsx:72` (0.12em label) → `tracking-label`. `components/settings/SettingsSection.tsx` title → `text-lg tracking-title`. `components/installations/InstallationTile.tsx` `actionBar` `text-base` → `text-lg`. `components/about/AppVersionCard.tsx`, `ReleaseNotes.tsx` tracking by role. All paths under `src/renderer/src/`. Acceptance: `node scripts/design-scan.mjs` lists no DS-T1/T2/T4/T6/T7 hit in these files; `npm run typecheck` green; existing component tests green (fix a test that pinned an old class to the new one).
- [x] **D2 — Shell chrome and style sheets.** `components/shell/TitleBar.tsx` (nav `text-compact` → `text-xs`, 0.14em → `tracking-label`, active-underline glow literal → `shadow-flame`), `components/shell/InstallationRail.tsx` (rail label 0.22em → `tracking-label`, tile glow literal → `shadow-flame`), `components/shell/ActionBar.tsx` (installation name 0.08em → `tracking-title`, build label 0.2em → `tracking-label`), `styles/controls-grid.css` (`font-size: var(--text-compact)` → `var(--text-xs)`; letter-spacings by role), `styles/home-hero.css`, `styles/surfaces.css` (letter-spacings by role, as `var(--tracking-…)`). Leave the wordmark untouched. Acceptance: scan clean for these files on the five rules.
- [x] **D3 — Config, home, mods, servers.** `modules/config/SettingsTab.tsx`, `config/components/ConfigDetailHeader.tsx`, `ConfigListScreen.tsx`, `CvarRow.tsx` (cvar name `text-compact` → `text-xs`); `modules/home/components/DashboardTileFrame.tsx`, `home/dashboard/DashboardTile.tsx` (tile titles → `tracking-label`), `home/dashboard/PlaytimeTile.tsx` (stat value → `text-lg`); `modules/mods/ModsView.tsx`, `mods/components/ModTile.tsx` (`rounded-lg` → `rounded-md`, tracking → `tracking-title`); `modules/servers/ServersToolbar.tsx`. Only hits still present after 336 exist to fix. Apply the shared mapping. Acceptance: scan clean for these files on the five rules; component tests green.
- [x] **D4 — Downloads and views.** `modules/downloads/DownloadsView.tsx`, `downloads/bootstrap/{EngineStep,GameDataStep,RunningStep}.tsx`, `downloads/components/{FailureLogEntry,JobRow}.tsx`, `downloads/retail/RetailUpgradeDialog.tsx` (0.04em → by role); `views/LibraryView.tsx` (stat value `text-xl` → `text-lg`, tracking by role), `views/PlannedModuleView.tsx` (title `text-xl` → `text-2xl` if 336 left it hand-built, tracking by role), `views/SettingsView.tsx`. Apply the shared mapping. Acceptance: scan clean for these files on the five rules.
- [x] **D5 — Replays, ratchet test, docs.** `modules/replays/ReplaysView.tsx`, `replays/cinema/CinemaOverlay.tsx` + `replays/components/DemoTimeline.tsx` (position readouts `text-base` → `text-sm`), `BulkActionBar.tsx`, `DemoDragZone.tsx` (`rounded` → `rounded-md`, `shadow-lg` → `shadow-popover`), `DemoBreadcrumb.tsx`, `DemoFolderRow.tsx` (`rounded` → `rounded-sm`), `TagInput.tsx`, `TimelineComments.tsx` (`shadow-lg`/`shadow-md` → `shadow-popover`). Then in `scripts/design-scan.test.mjs` add two tests reusing `surfaceFiles()` and `scanText()` (read each file with `readFileSync`): "the renderer surface has no colour, type, letter-spacing, radius or shadow hits" (zero hits for DS-T1/T2/T4/T6/T7, failing message lists `file:line rule`) and "only the keycap step and the wordmark are allowed off the token scale" (the `ALLOW` entries for those five rules are exactly today's four: keycap, two wordmark sizes, wordmark tracking). Docs: `docs/design/README.md` — DS-T2/T4/T6/T7 marks → "in code", drop the "off the scale today"/"today N literals"/"N hits" sentences, list `shadow-edge` as the fourth shadow in DS-T7, record open question 3 as decided, update the Checks table counts from a fresh `npm run design:scan`; `docs/ARCHITECTURE.md` type-scale paragraph drops `--text-compact`. Acceptance: `npx vitest run scripts/design-scan.test.mjs` green; `npm run design:scan` shows 0 hits for the five rules.

## Model Hints

All Ds default tier — single-class swaps on lines the scan names, no logic.

Review: → default — the one plausible fake (silencing hits via `ALLOW`) is pinned by D5's second test, so a default review of spec + diff suffices.

## Acceptance Tests

No criterion describes a user action; all four are properties of the source, proven in `test` (`npm run check:runner`). Rendering is covered by `/build`'s affected `ui:flows` and `ui:verify`; no new flow.

- AC1 → unit `scripts/design-scan.test.mjs` › "the renderer surface has no colour, type, letter-spacing, radius or shadow hits" (DS-T2 over the whole surface) together with › "only the keycap step and the wordmark are allowed off the token scale" (the documented exceptions).
- AC2 → unit `scripts/design-scan.test.mjs` › "the renderer surface has no colour, type, letter-spacing, radius or shadow hits" (DS-T4) and › "only the keycap step and the wordmark are allowed off the token scale" (the `ALLOW` table).
- AC3 → unit `scripts/design-scan.test.mjs` › "the renderer surface has no colour, type, letter-spacing, radius or shadow hits" (DS-T6, DS-T7, DS-T1 for the glow literals).
- AC4 → unit `scripts/design-scan.test.mjs` › "the renderer surface has no colour, type, letter-spacing, radius or shadow hits" — the same `scanText` the `design:scan` command runs.

Coverage: AC1 → D1–D5 (type hits in D1, D2, D3, D4, D5) · AC2 → D1–D5 · AC3 → D1, D2, D3, D5 · AC4 → D5 (test) after D1–D4.

## Done

Replaced off-scale type, letter-spacing, radius and shadow literals with tokens across kit, shell, style sheets and all modules (`--text-compact` deleted, `--shadow-edge` added). `scripts/design-scan.test.mjs` now ratchets zero DS-T1/T2/T4/T6/T7 hits and pins the four `ALLOW` entries; design document and ARCHITECTURE.md updated.

Change type: refactor

Commit message: `344: design token cleanup — type, tracking, radius, shadow tokens; scan ratchet test`

Verification (narrow gate): typecheck, lint, build green; `npx vitest run --changed HEAD` green after fixing `DropToggles.test.ts` (pinned old `shadow-[` class, now `shadow-edge`); `scripts/design-scan.test.mjs` 14/14; `design:scan` 0 hits for the five rules; `ui:verify` 116/120 shots, 0 errors, axe 0 critical/serious. AC1-AC4 → both new `design-scan.test.mjs` tests, passed. Review (default tier, 1 cycle): PASS, doc nit fixed. No manual residue.
Flows: `ui:flows --affected` shards exceeded the call limit (stopped, not observed). By name green: page-header-geometry, home-tile-states, replays-cinema, replays-bulk-tag-move, demo-actions-bind. Red: home-dashboard-arrange, mods-view, downloads-tab — all three also red on bare HEAD (stash check: narrow-stack AC2 step, `mods-empty`, "3 archives" vs 2), so pre-existing, not this story's.

Decisions: ran D2-D4 in parallel (disjoint files); `tracking-label` applied to uppercase section h2s and dialog step titles, `tracking-title` to names (review noted spacing widens there, accepted per the role rule); no CHANGELOG entry (debt).

tiers: D 5 / hard 0 · review default · cycles 1 · agents 8
