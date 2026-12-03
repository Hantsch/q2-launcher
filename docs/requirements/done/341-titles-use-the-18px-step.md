---
id: 341
title: Dialog and section titles use the 18 px step
status: done # draft -> ready -> in-progress -> done
kind: feature # feature | debt — debt counts against the profile's tech-debt-limit
created: 2026-12-02
---

## Requirement

Dialog titles and settings section titles render at 16 px, one step under the 18 px title step in the design system (open question 1; the recommendation is to move them).

Source: design review [2026-12-02 baseline](../../design/reviews/2026-12-02-baseline.md). Rules: DS-T2, open question 1 in the [design system](../../design/README.md). Screens: Dialogs, Settings.

## Acceptance Criteria

- [x] **AC1** — Every `Modal` title and every settings section title renders at the 18 px title step.
- [x] **AC2** — Open question 1 in the design document is recorded as decided.
- [x] **AC3** — The reference page and the app show the same title size.

## Open Questions

## Decisions (Sprint)

- **Open question 1 is decided for 18 px, not for a 16 px title step.** The design document, the review and the reference all recommend `text-lg`, and the alternative would move every panel, empty-state and mod title down — a larger change no story asks for.
- **Tracking moves with the size: both titles take `tracking-title`.** The reference's title step is `font-display text-lg tracking-title text-ink uppercase` (`src/renderer/design/tokens.ts`), and AC3 asks for the same title, not only the same pixel size.
- **Overlap with 344 is tolerated, not split.** 344 (built first) may already move these two `text-base`/tracking literals; then D1 keeps its result and only adds what is missing (doc decision, test), because the title decision itself is owned here.
- **The reference needs no change.** Its dialog screens render the real `Modal` and its settings screen uses the planned `SectionHeader` at `text-lg`, so fixing the two kit components makes app and reference agree.
- **Only `Modal` and `SettingsSection` titles are in scope.** Other `text-base` uses (tile numbers, `Button size="lg"`, timeline values) are not titles and belong to 344.
- **Open question 1 keeps its number and is marked decided in place.** Other stories and DS rules cite "open question 2/4/…", so renumbering would break those pointers.
- **AC1–AC3 share one source-level test in `scripts/design-reference.test.mjs`.** The invariant is that the document, the reference and the two components name the same title step; it reads sources the way that file already reads `index.css`, and neither title passes through `cn`, so the literal class is what renders.
- **No new e2e flow.** No AC describes a user action; `npm run ui:verify` re-shoots Dialogs and Settings as the visual check.
- **Changelog: one short line** (or folded into an existing S41 design entry under `## Unreleased`), because the size change is visible on every dialog.

## Plan

1. `src/renderer/src/components/ui/Modal.tsx` (h2, ~line 165) and
   `src/renderer/src/components/settings/SettingsSection.tsx` (h2, line 28): title class becomes the
   reference's title step — `font-display text-lg tracking-title text-ink uppercase` (Modal keeps
   `truncate`). If 344 already did this, leave it.
2. `docs/design/README.md`: open question 1 marked decided (18 px, story 341); DS-T2's "Off the
   scale today" sentence drops dialog and settings-section titles; the DS-T2 row of the Checks table
   reflects the current `npm run design:scan` count.
3. Test in `scripts/design-reference.test.mjs`: document, reference and both components agree on the
   title step.
4. `CHANGELOG.md`: one line under `## Unreleased`.

Order: one deliverable, after 344 has landed.

## Deliverables

- **D1 — Dialog and settings section titles on the 18 px title step, decided in the design document.**
  Files: `src/renderer/src/components/ui/Modal.tsx`, `src/renderer/src/components/settings/SettingsSection.tsx`,
  `docs/design/README.md`, `scripts/design-reference.docs.test.mjs`, `CHANGELOG.md`.
  - Both `h2` titles use exactly the reference's title-step classes from `TYPE_STEPS` (step `title`)
    in `src/renderer/design/tokens.ts`: `font-display text-lg tracking-title text-ink uppercase`;
    Modal keeps its `truncate`. No `text-base`, no `tracking-[…]` literal remains on either title.
    Story 344 lands first and may already have changed them — keep its result if it matches.
  - Design system: DS-T2 title step (`text-lg`, 18 px) for "section, dialog titles"; reference is
    `#dialog-confirm` / `#settings` on the dev reference page (unchanged — it renders the real `Modal`).
  - `docs/design/README.md`: in `## Open questions`, item 1 keeps its number and becomes
    "**Decided (story 341):** dialog and section titles use the title step (`text-lg`, 18 px)."
    In DS-T2, remove "dialog and settings-section titles" from the `text-base` off-the-scale list
    (drop the "titles → `lg` (open question 1)" clause if nothing titled remains). Update the DS-T2
    row of the `## Checks` table to what `node scripts/design-scan.mjs` reports now.
  - Test in `scripts/design-reference.test.mjs`, new `test` named
    "dialog and settings section titles use the reference's title step": take the title entry of
    `TYPE_STEPS`; assert its `token` is `text-lg` and `px` 18; read `Modal.tsx` and `SettingsSection.tsx`
    (as the file already reads `index.css`), find the `<h2 className="…">` literal and assert every class of
    the title step's `className` is in it and `text-base` is not; read `docs/design/README.md` and assert
    the DS-T2 table's `title` row is `text-lg` / 18 and names dialog titles, and that item 1 of
    `## Open questions` reads as decided (starts with `**Decided`).
  - `CHANGELOG.md` `## Unreleased`: one line, e.g. "Dialog and settings section titles use the standard
    title size." — fold into an existing S41 design entry if one is there.
  - Verify: `npx vitest run scripts/design-reference.test.mjs`, `npm run typecheck`, `npm run lint`,
    `node scripts/design-scan.mjs src/renderer/src/components/ui/Modal.tsx src/renderer/src/components/settings/SettingsSection.tsx`
    (no DS-T2/DS-T4 hit on those lines), `npm run ui:verify` (Dialogs and Settings screenshots render).

## Model Hints

- D1 → default (two class strings, a doc edit and a source-reading test).
- Review: → default

## Acceptance Tests

- AC1 → docs-lane `scripts/design-reference.docs.test.mjs` › "dialog and settings section titles use the reference's title step" (D1)
- AC2 → docs-lane `scripts/design-reference.docs.test.mjs` › "dialog and settings section titles use the reference's title step" — open question 1 reads as decided and the document's title row matches (D1)
- AC3 → docs-lane `scripts/design-reference.docs.test.mjs` › "dialog and settings section titles use the reference's title step" — the reference's dialogs render the real `Modal`, its settings screen the `text-lg` `SectionHeader` (D1)

## Done

Titles of `Modal` and `SettingsSection` already sat on `font-display text-lg tracking-title text-ink uppercase` from story 344; this story added the decision and its proof. Open question 1 in `docs/design/README.md` is marked decided (number kept), one changelog line, and one test that ties document, reference and both components to the title step.

Change type: feat
Commit message: `341: dialog and settings section titles on the 18 px step — open question 1 decided, docs-lane test`
Decisions: test lives in `scripts/design-reference.docs.test.mjs` (docs lane, `npm run check:docs`) because the unit lane's doc-read-guard forbids reading `docs/`; D1 file list and Acceptance Tests lines updated. DS-T2 text and Checks row already correct after 344 (0 hits), left as is.
Verification (narrow gate): build, lint, typecheck, design-scan on both components green; `vitest run --config vitest.docs.config.ts scripts/design-reference.docs.test.mjs` 1/1 passed; `--changed HEAD` selected no files (docs test is outside the unit lane); `npm run ui:verify` on build:dev: 120/120 shots, axe 0 critical/serious, 1 moderate (config-conflict-dialog@940x620, not touched here). An earlier run on a plain `build` showed 4 mods/assets timeouts, environmental (needs build:dev). No ui:flows run: no rendering change in this diff. Review: PASS, no findings needing a fix.
AC1-AC3 -> docs test "dialog and settings section titles use the reference's title step": passed. No manual residue.
tiers: D 1 / hard 0 · review default · cycles 1 · agents 3
