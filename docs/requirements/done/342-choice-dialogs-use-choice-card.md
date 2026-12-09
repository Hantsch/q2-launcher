---
id: 342
title: Choice dialogs use ChoiceCard
status: done # draft -> ready -> in-progress -> done
kind: feature # feature | debt — debt counts against the profile's tech-debt-limit
created: 2026-12-02
---

## Requirement

Remove installation, the bootstrap steps, the retail upgrade and the icon picker hand-build their choice cards from raw buttons; the description sits outside the card.

Source: design review [2026-12-02 baseline](../../design/reviews/2026-12-02-baseline.md). Rules: DS-C1 in the [design system](../../design/README.md). Screens: Dialogs.

## Acceptance Criteria

- [x] **AC1** — The kit exports `ChoiceCard` (radio semantics, description inside the card); the reference shows it.
- [x] **AC2** — Remove installation, the three bootstrap steps, the retail upgrade dialog and the icon picker use it where a choice is made.
- [x] **AC3** — The design scan reports no raw choice-card button in those files.

## Open Questions

## Decisions (Sprint)

- **Kit API mirrors `RadioGroup`:** `ChoiceCardGroup` (`name`, `value`, `onChange`, `label`, owns `role="radiogroup"`) plus `ChoiceCard` (`value`, `title`, `description?`, `disabled?`, `disabledReason?`, `testId?`, `tile?` + `media?`) via context — six call sites would otherwise each hand-build the radiogroup wrapper, and the reference's per-card `name`/`checked` API is the planned sketch, not the contract.
- **The reference's look wins** over the current uppercase display titles and `bg-void` cards — the design system is the spec, not the nearest screen.
- **A disabled option's reason is visible text inside its card** (`disabledReason`, danger tone, `data-testid="<testId>-reason"`) — replacing the remove dialog's `title` tooltip and the unverified-source line under the retail/game-data cards, because the requirement is "the description sits inside the card" and CLAUDE.md wants reasons visible.
- **Remove dialog:** the path note becomes the entry-only card's description (always shown, as on the reference); the disk-confirm step and the store-managed note stay outside — they are warnings, not an option's description.
- **Icon picker uses the `tile` form** (bitmap as `media`, title as the radio's accessible name, no description) — AC2 names it and DS-C1 forbids a one-off shape; picking still persists immediately, and tiles stay enabled while a pick is pending so keyboard focus survives arrow-key movement (last pick wins).
- **TargetStep makes no choice of one** (folder picker, name field, checkboxes), so it gets no `ChoiceCard`; its one raw link-style button and EngineStep's two external-link buttons become `Button variant="link"` — the scan cannot tell a link button from a choice-card button, so AC3 is proven as zero DS-C1 hits in the six files.
- **Test ids stay on the card** (the `<label>`); state assertions move from `aria-pressed` to the radio's checked/disabled state (`getByRole('radio')` inside the card) — Playwright cannot click a `sr-only` input.
- **No new flow:** AC2 is proven by the existing flows that already walk each dialog, updated to radio semantics.
- **No systems-doc change:** `docs/systems/install-module.md` §8 describes what each wizard step offers, not its controls, and that does not change.
- **One CHANGELOG line** under `### Changed` — the cards look different and a disabled option now says why on screen.

## Plan

Archetype DS-A6 (Dialog), reference `#dialog-choice` and the kit screen (`npm run design:reference -- --screens=kit,dialog-choice`). Need → component: a choice of one with explanations → `ChoiceCard`; a link-style action → `Button variant="link"`.

1. **D1 — kit part.** Move `ChoiceCard` from `src/renderer/design/planned.tsx` into `src/renderer/src/components/ui/ChoiceCard.tsx` with `ChoiceCardGroup`; the reference imports the kit's copy; design README lists it as a kit part.
2. **D2 — installations dialogs.** `RemoveInstallationDialog` (drops its local `ChoiceOption`) and `SetInstallationIconDialog` (tile form) move onto it; their unit tests and flows follow.
3. **D3 — downloads dialogs.** `EngineStep`, `GameDataStep` (drops its local `ChoiceRow`), `RetailUpgradeDialog` move onto it; link buttons in `EngineStep`/`TargetStep` become `Button variant="link"`; the scan test proves the six files clean; CHANGELOG line.

Order D1 → D2 → D3 (D2/D3 need the kit part; D3 carries the AC3 test because it clears the last hits).

## Deliverables

- [x] **D1 — `ChoiceCard` in the kit, the reference shows the kit's.**
      New `src/renderer/src/components/ui/ChoiceCard.tsx`, mirroring `src/renderer/src/components/ui/RadioGroup.tsx`'s context shape:
      `ChoiceCardGroup({ name, value, onChange, label, className?, children })` renders `<div role="radiogroup" aria-label={label} className={cn('space-y-2', className)}>` and provides context (`className` is layout only, e.g. `grid grid-cols-6 gap-2`).
      `ChoiceCard({ value, title, description?, disabled?, disabledReason?, testId?, tile?, media?, ...data-* })` throws outside a group (like `Radio`); renders a `<label data-testid={testId}>` (other `data-*` props pass through to it) holding an `sr-only` `<input type="radio" name value checked onChange disabled>` — the radio's accessible name is `title`. Look: copy the planned `ChoiceCard`'s classes from `src/renderer/design/planned.tsx:49-94` (card border/tint, focus ring via `has-[:focus-visible]`, round marker with `Check`); disabled = `opacity-45 cursor-not-allowed`, no hover. `description` renders inside the card under the title (`text-xs text-ink-muted`); `disabledReason` (only when `disabled`) renders inside the card as `text-xs text-danger` with `data-testid={`${testId}-reason`}`. `tile`: a square `size-11` card with `rounded-md`, no marker, only `media` visible, `title` as `sr-only` text; selected = `border-flame-400`.
      Reference: delete `ChoiceCard` from `planned.tsx` and `'ChoiceCard'` from `PLANNED_PARTS`; `src/renderer/design/kit-screens.tsx` moves its two cards out of the "Planned" block into a kit block (with a description and one disabled card with a reason) using the kit's `ChoiceCardGroup`/`ChoiceCard`; `src/renderer/design/archetypes.tsx` `ChoiceDialogScreen` uses the kit's; `src/renderer/design/DesignReference.tsx` `dialog-choice` gets `planned: []`.
      `docs/design/README.md`: remove the `ChoiceCard` row from "Planned parts", add `ChoiceCard`, `ChoiceCardGroup` to the kit table ("a choice of one with explanations, as cards; `tile` for a picture choice"), drop "(planned)" in the need map, and update the Dialogs inventory gap.
      Tests: new `src/renderer/src/components/ui/ChoiceCard.test.tsx` › "a choice card is a radio named by its title, with its description inside the card" (clicking the card checks its radio and calls `onChange` with its value; the description text is inside the `<label>`), › "a disabled card shows its reason inside the card and cannot be chosen". Existing `scripts/design-reference.test.mjs` › "no part the kit exports is still listed or drawn as planned" must stay green.

- [x] **D2 — Remove installation and the icon picker use `ChoiceCard`.**
      Kit: `ChoiceCardGroup`/`ChoiceCard` from `src/renderer/src/components/ui/ChoiceCard.tsx` (API: group `name/value/onChange/label`; card `value/title/description?/disabled?/disabledReason?/testId?/tile?/media?`; the test id sits on the card `<label>`, the reason on `<testId>-reason`; state lives on the `role="radio"` inside the card). Never style the card from the caller — `className` on the group is layout only.
      `src/renderer/src/components/installations/RemoveInstallationDialog.tsx`: delete the local `ChoiceOption`; a group (`label` = `t('common.action.remove')`) with two cards — entry-only (`testId="remove-dialog-entry-only-option"`, `description` = `t('dialog.remove.pathNote', { path: installation.rootPath })`, shown always) and delete-from-disk (`testId="remove-dialog-disk-option"`, `disabled={runningHere}`, `disabledReason={t('dialog.remove.diskDisabledWhileRunning')}`). The separate green path-note box goes; the disk-confirm step and the store-managed note stay as they are.
      `src/renderer/src/components/installations/SetInstallationIconDialog.tsx`: the shipped grid becomes a group (`label` = `t('dialog.installationIcon.shippedLabel')`, `className="grid grid-cols-6 gap-2"`, `value` = the current shipped id or `''`, `onChange={(id) => void pickShipped(id)}`) of `tile` cards (`title` = `t('dialog.installationIcon.shippedIconLabel', { id })`, `media` = the existing `<img>`); the tiles are NOT disabled while `pending`, so focus survives arrow keys. The bitmap exception in CLAUDE.md already covers this file.
      Tests follow the new semantics: `RemoveInstallationDialog.test.tsx` (click the card; assert the radio inside), `SetInstallationIconDialog.test.tsx` (`getByRole('radio', { name })` instead of `button`), `scripts/flows/installation-icon-pick.mjs` (radio role; the picked tile's radio is checked after the pick), `scripts/flows/installation-remove-from-disk.mjs` (AC5: the disk card's radio is disabled and `remove-dialog-disk-option-reason` has non-empty text, instead of the `title` attribute).

- [x] **D3 — The bootstrap steps and the retail upgrade use `ChoiceCard`; the six files are scan-clean.**
      Kit: as in D2 (`ChoiceCardGroup`/`ChoiceCard` from `src/renderer/src/components/ui/ChoiceCard.tsx`; test id on the card `<label>`, reason on `<testId>-reason`, state on the `role="radio"` inside; other `data-*` props pass through to the card).
      `src/renderer/src/modules/downloads/bootstrap/EngineStep.tsx`: the engine options become a group (`label` = `t('bootstrapWizard.engine.body')` or the step title key) of cards (`testId="bootstrap-engine-<engine>"`, `title` = `engineLabel(...)`, `description` = `t('common.label.version', ...)`); the two external-link raw `<button>`s in `R1q2Notice` become `Button variant="link" size="sm"` with `trailingIcon={<ExternalLink className="size-3" />}`.
      `src/renderer/src/modules/downloads/bootstrap/GameDataStep.tsx`: delete the local `ChoiceRow`; the three data-source options are one group (test ids unchanged), the detected store sources a second group (`testId="bootstrap-gamedata-source-<index>"`, `description` = the root path, `disabled={!verified}`, `disabledReason` = the computed unverified reason) — the reason line under the card goes.
      `src/renderer/src/modules/downloads/retail/RetailUpgradeDialog.tsx`: the source list is a group of cards (`testId="retail-upgrade-source-item"`, `data-index`, `data-source-path`, `description` = root path, `disabled`/`disabledReason` as above); the reason line under the card goes.
      `src/renderer/src/modules/downloads/bootstrap/TargetStep.tsx`: the Program Files remedy raw `<button>` becomes `Button variant="link" size="sm"`.
      Tests follow: `BootstrapWizard.test.tsx` (aria-pressed → the radio inside the card is checked; `bootstrap-gamedata-source-1-unverified` → `bootstrap-gamedata-source-1-reason`), `scripts/flows/bootstrap-retail-import.mjs` and `scripts/flows/retail-upgrade.mjs` (same two changes; `-unverified` → `-reason`), plus new `scripts/design-scan.test.mjs` › "the choice dialogs carry no raw button" — `scanText` over the six real files (`RemoveInstallationDialog`, `SetInstallationIconDialog`, `EngineStep`, `GameDataStep`, `TargetStep`, `RetailUpgradeDialog`) yields no `DS-C1` hit (mirror the existing "the renderer has no hand-built page header" test there).
      `CHANGELOG.md` `## Unreleased` → `### Changed`: "Choice dialogs show each option's explanation in its card, and say why an option is unavailable."

## Model Hints

All Ds default tier.
Review: → default

## Acceptance Tests

- AC1 (kit part) → unit `src/renderer/src/components/ui/ChoiceCard.test.tsx` › "a choice card is a radio named by its title, with its description inside the card" and › "a disabled card shows its reason inside the card and cannot be chosen" (D1)
- AC1 (reference shows it) → unit `scripts/design-reference.test.mjs` › "no part the kit exports is still listed or drawn as planned" (existing; D1) — plus typecheck, since `planned.tsx`'s copy is deleted
- AC2 (remove installation) → e2e `scripts/flows/installation-remove-from-disk.mjs` (D2)
- AC2 (icon picker) → e2e `scripts/flows/installation-icon-pick.mjs` (D2)
- AC2 (bootstrap engine + game-data steps) → e2e `scripts/flows/bootstrap-retail-import.mjs` and unit `src/renderer/src/modules/downloads/bootstrap/BootstrapWizard.test.tsx` (D3)
- AC2 (retail upgrade) → e2e `scripts/flows/retail-upgrade.mjs` (D3)
- AC3 → unit `scripts/design-scan.test.mjs` › "the choice dialogs carry no raw button" (D3)

## Done

Remove installation, the icon picker, the bootstrap engine/game-data steps and the retail upgrade now choose through the kit's `ChoiceCardGroup`/`ChoiceCard` (radio semantics, description and unavailable-reason inside the card); the reference shows the kit's copy.
Change type: feat
Commit message: `342: choice dialogs use ChoiceCard (kit part, remove/icon/bootstrap/retail dialogs)`

Verification (narrow gate): typecheck, lint, `vitest run --changed HEAD` (87 tests), scripts tests (design-scan, design-reference, flow-wait-scan), prettier on all changed files: green. Flows run one by one via `ui:flow`: installation-remove-from-disk, installation-icon-pick, bootstrap-retail-import, retail-upgrade, job-waits-for-running-game, destructive-confirm-focus, bootstrap-wizard, add-installation-one-flow (and 12 further flows touching these ids in the first pass): all OK. e2e-story selection not observed as one run; covered by the sprint gate.
AC -> test: AC1 ChoiceCard.test.tsx (3 tests incl. tile) + design-reference.test.mjs "no part the kit exports..." passed; AC2 the four flows + BootstrapWizard.test.tsx passed; AC3 design-scan.test.mjs "the choice dialogs carry no raw button" passed. No manual residue.
Review 1 (default): FAIL on a dropped visible "Shipped icons" caption plus test/doc nits; fixed (caption restored, helper comment moved, ChoiceCard test strengthened + tile test, stale design-README gap removed) and re-verified.

Decisions:

- Radio input carries `aria-labelledby` (title) and `aria-describedby` (description/reason) so its accessible name is the title alone, as the criterion says.
- Path note in the remove dialog sits in the card and is not selectable (kit API not widened).
- The reference's disabled-card demo keeps a literal English reason, like neighbouring reference demos.
- Remaining DS-C1 hits in other dialogs are suggestion lists/icon buttons, not choice cards; the design README gap text was dropped.

tiers: D 3 / hard 0 · review default · cycles 1 · agents 8
