---
id: 339
title: Segmented controls stop competing with the primary action
status: done # draft -> ready -> in-progress -> done
kind: feature # feature | debt — debt counts against the profile's tech-debt-limit
created: 2026-12-02
---

## Requirement

`SegmentedControl` draws its selected option with the flame fill, so "Online" in Servers and "Engine window" in Demos read as second primary actions.

Source: design review [2026-12-02 baseline](../../design/reviews/2026-12-02-baseline.md). Rules: DS-T1, open question 2 in the [design system](../../design/README.md). Screens: Servers, Demos.

## Acceptance Criteria

- [x] **AC1** — The selected option of a `SegmentedControl` uses the neutral selected look (flame tint and flame text), not the flame fill.
- [x] **AC2** — Servers and Demos toolbars show exactly one flame-filled control.
- [x] **AC3** — The selected state is also conveyed without colour alone.

## Open Questions

## Decisions (Sprint)

- **Selected look = the tab look via a shared constant.** The selected option takes Tabs' `bg-flame-900/30 text-flame-200`, extracted to `selectedTint` in `src/renderer/src/components/ui/selection.ts` and used by both, because design-system open question 2 recommends exactly the tab look and a second literal copy would drift.
- **SegmentedControl stays on `Button` with a new `selected` variant** (`selectedTint` + `border-transparent`); unselected options use the existing `ghost` variant, because `cn` does not merge classes, so a className override of a variant's fill would be unreliable.
- **Non-colour cue = a leading `Check` icon on the selected option**, with the icon slot present but `invisible` on unselected options, because the Servers quick-filter toggles already mark "on" with `Check` and a reserved slot keeps the toolbar from shifting on a switch.
- **AC2 is read as "one flame fill per screen".** After the fix the Servers and Demos page headers contain no flame-filled control and the action bar's PLAY button (Join / View) stays the screen's single flame fill, because DS-T1's "one accent per view" and the review's finding ("a second flame-filled block") are the intent; a toolbar with one fill of its own does not exist in either screen.
- **The other `border-flame-600 bg-flame-900/30 text-flame-200` chip copies** (EngineSection, RunnerSection, ServerListFilterBar, LibraryView, AssignmentsMenu, OverviewKeyboardPanel, InstallationRail) are a different shape (with border) and stay out of scope, because migrating them is not needed by any criterion here.
- **AC2 is proven by a step in two existing flows, not a new flow**, because both flows already open the screens and a computed-style check needs the real Tailwind CSS that jsdom lacks.

## Plan

1. Kit: add `selectedTint` (`components/ui/selection.ts`), use it in `Tabs` and in a new `Button` variant `selected`.
2. `SegmentedControl`: `selected` variant for the chosen option, `ghost` for the others, `Check` icon slot (visible only when selected), `aria-pressed` unchanged. All four users (ServersModeToggle, PlaybackModeSwitch ×2, LayerSwitcher) and the dev reference pages follow automatically.
3. Unit tests in `SegmentedControl.test.tsx` for AC1/AC3.
4. Design doc: drop the DS-T1 gap sentence, mark open question 2 decided (story 339), describe the "which mode" look in DS-N3.
5. CHANGELOG `### Changed` line.
6. Flows: a shared helper `scripts/lib/flame-fill.mjs` counts controls with the flame-500 fill inside a scope; `servers-lan-mode` and `replays-playback-mode` each get one step asserting zero inside `page-header` and the action bar's PLAY button visible.

## Deliverables

- **D1 — SegmentedControl gets the tab look (kit + doc + changelog).** Files:
  - new `src/renderer/src/components/ui/selection.ts`: `export const selectedTint = 'bg-flame-900/30 text-flame-200'` with a one-line comment (the "which tab / which mode" selected look, DS-N3).
  - `src/renderer/src/components/ui/Tabs.tsx`: replace the literal `'bg-flame-900/30 text-flame-200'` in the selected branch with `selectedTint`.
  - `src/renderer/src/components/ui/Button.tsx`: add `'selected'` to `ButtonVariant`; its `VARIANTS` entry is `` `${selectedTint} border-transparent` `` (no hover change, no flame fill).
  - `src/renderer/src/components/ui/SegmentedControl.tsx`: `variant={selected ? 'selected' : 'ghost'}`; pass `icon={<Check className={cn('size-3.5', !selected && 'invisible')} aria-hidden="true" />}` (lucide `Check`, DS-I1 `sm` icon size) so every option reserves the slot; keep `aria-pressed`, `size="sm"`, `disabled`, `data-testid` and the `role="group"` wrapper exactly as now.
  - `src/renderer/src/components/ui/SegmentedControl.test.tsx`: two tests — "the chosen option is tinted, never flame-filled" (selected button's `className` contains `bg-flame-900/30` and `text-flame-200` and does not contain `bg-flame-500`; the unselected one contains neither tint nor fill) and "only the chosen option shows its check mark" (selected button's `svg` lacks `invisible`, the other's has it; `aria-pressed` true/false as today). Keep the two existing tests.
  - `docs/design/README.md`: in DS-T1 delete the "Gap: `SegmentedControl` paints … (open question 2)." sentence; in DS-N3 change "Which mode: `SegmentedControl`'s selected option." to "Which mode (`SegmentedControl`): flame-900 tint, flame-200 text and a check mark."; in `## Open questions` item 2 becomes "**Decided (story 339):** the selected segment uses the tab look (flame-900 tint, flame-200 text) plus a check mark; flame fill stays the one action."
  - `CHANGELOG.md` under `## Unreleased` → `### Changed`: "- Mode switches (Online/LAN, playback mode) show their choice as a tint, so only the main action glows."
    Acceptance: `npx vitest run src/renderer/src/components/ui` green; `node scripts/design-scan.mjs` on the touched renderer files reports no new hit.
- **D2 — The real screens carry one flame fill.** Files:
  - new `scripts/lib/flame-fill.mjs`: `export async function flameFilledCount(locator)` — evaluates inside the scope element: resolve the flame-500 colour by appending a probe `div` with `style.backgroundColor = 'var(--color-flame-500)'` to `document.body`, read its computed `backgroundColor`, remove it; return the number of `button, [role="button"], a` descendants whose computed `backgroundColor` equals it.
  - `scripts/flows/servers-lan-mode.mjs`: after `step('AC1: the browser opens on Online')` add `step('the page header has no flame-filled control; PLAY is the one flame action')` — `flameFilledCount(page.getByTestId('page-header'))` must be 0 (throw with the count otherwise) and `page.getByTestId('actionbar-play')` must be visible.
  - `scripts/flows/replays-playback-mode.mjs`: after `await openDemos(page)` in the step "the Demos view shows integrated…", add the same check as its own `step(...)` (the switch shows integrated, so the selected option is the one that used to be flame-filled).
    No `waitForTimeout`; use the existing `TIMEOUT_MS` waits. Acceptance: `npm run ui:flow -- servers-lan-mode` and `npm run ui:flow -- replays-playback-mode` green.

## Model Hints

No `deliverable-hard`: both Ds are bounded kit/flow edits with existing patterns.

Review: → default

## Acceptance Tests

- AC1 → unit `src/renderer/src/components/ui/SegmentedControl.test.tsx` › "the chosen option is tinted, never flame-filled" (D1)
- AC2 → e2e `scripts/flows/servers-lan-mode.mjs` › step "the page header has no flame-filled control; PLAY is the one flame action" and `scripts/flows/replays-playback-mode.mjs` › step "the page header has no flame-filled control" (D2)
- AC3 → unit `src/renderer/src/components/ui/SegmentedControl.test.tsx` › "only the chosen option shows its check mark" (D1)

Coverage: AC1 → D1 / unit · AC2 → D2 / two flow steps · AC3 → D1 / unit.

## Done

Selected `SegmentedControl` options now use the tab look (flame tint, flame text, leading check mark) via a shared `selectedTint` and a `Button` `selected` variant; unselected options are `ghost`. Servers and Demos headers carry no flame fill; two flow steps prove it. Design doc and changelog updated.

Change type: feat
Commit message: `339: segmented controls use tint + check instead of flame fill`

Verification (narrow gate, run by the orchestrator directly): prettier check, typecheck, `npm run lint`, design-scan on touched UI files (0 hits), vitest on `src/renderer/src/components/ui` + `architecture.test.ts` + `scripts/flow-wait-scan.test.mjs` green (134 tests); `ui:flow -- servers-lan-mode` and `ui:flow -- replays-playback-mode` OK. No wait-scan allowlist change (no new waits). e2e-story selection not run; covered by the sprint gate.
AC mapping: AC1 unit "the chosen option is tinted, never flame-filled" passed; AC3 unit "only the chosen option shows its check mark" passed; AC2 flow steps in both flows passed.

Decisions: review finding on the replays flow step placement fixed (the check is its own step, the Play part renamed "Play opens the stage with its reason text"; PLAY visibility is asserted in servers-lan-mode only, as no demo is selected at that point in the replays flow). `selected` added to the Button variants row in the design doc. Left as is: the flame helper matches exact flame-500 only; the AC3 test repeats the aria-pressed assertions (cheap).

tiers: D 2 / hard 0 · review default · cycles 1 · agents 3
