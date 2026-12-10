---
id: 338
title: Destructive confirms focus Cancel
status: done # draft -> ready -> in-progress -> done
kind: feature # feature | debt — debt counts against the profile's tech-debt-limit
created: 2026-12-02
---

## Requirement

A destructive confirm opens with focus on the dialog body, so a reflexive Enter is one step from confirming. Cancel should hold focus.

Source: design review [2026-12-02 baseline](../../design/reviews/2026-12-02-baseline.md). Rules: DS-C3 in the [design system](../../design/README.md). Screens: Dialogs (every destructive confirm).

## Acceptance Criteria

- [x] **AC1** — `Modal` accepts an initial-focus target.
- [x] **AC2** — A `ConfirmDialog` with `tone="danger"` opens with focus on Cancel.
- [x] **AC3** — A non-destructive confirm keeps its current initial focus.
- [x] **AC4** — The Remove installation and Discard changes dialogs open with Cancel focused.

## Open Questions

## Decisions (Sprint)

- **Target shape: `initialFocus?: RefObject<HTMLElement | null>` on `Modal`.** A ref reaches a footer button, which the current "first focusable in the body" query never sees, and needs no selector string.
- **Missing or disabled target falls back to today's order** (first body control, else the panel). A dialog that opens busy must still land focus inside itself.
- **Every `tone="danger"` `ConfirmDialog` gets Cancel focus, not just the two named in AC4.** DS-C3 says "a destructive confirm", and the change lives in the one shared component, so all ~12 call sites get it for free.
- **Danger focus wins over a focusable body control.** Remove installation's body holds the entry-only/disk choice buttons. Focusing Cancel there is what AC4 asks for, and arrow/Tab still reach the choices.
- **`Button` gains an explicit `ref` prop, mirroring `IconButton`'s.** `ButtonHTMLAttributes` does not declare `ref`, so without it TypeScript rejects the Cancel ref.
- **AC4 is proven by one new flow, `destructive-confirm-focus`, not by steps added to `installation-remove-from-disk` and `config-header-geometry`.** The only flow that opens Discard changes is a header-geometry flow. A focus assertion there would be one story's detail inside another story's flow (UI-VERIFICATION "what a flow may assert"). One launch covers both dialogs.
- **The flow proves the user outcome: Enter on open cancels.** The dialog closes, and the installation and the unsaved edit both remain. That is the risk the requirement names, and it goes beyond the focus check.
- **DS-C3's "Gap" sentence is rewritten as fulfilled in `docs/design/README.md`.** The design document must not keep listing a gap that this story closes.
- **One CHANGELOG `### Fixed` line.** The change is user-visible: pressing Enter in a destructive dialog no longer confirms.

## Plan

1. `Modal.tsx`: new optional prop `initialFocus?: RefObject<HTMLElement | null>`. In the open effect, focus `initialFocus.current` when it is set and not disabled. Otherwise keep today's order: the first focusable in the body, else the panel. Effect deps stay `[open, id]`, because the ref object is stable.
2. `Button.tsx`: add `ref?: Ref<HTMLButtonElement>` to `ButtonProps` and pass it to `<button>`, the same way `IconButton` does.
3. `ConfirmDialog.tsx`: give Cancel a `useRef<HTMLButtonElement>(null)` and pass it to `Modal` as `initialFocus` only when `tone === 'danger'`. `primary` passes nothing, so it behaves as before.
4. Unit tests in `Modal.test.tsx` and `ConfirmDialog.test.tsx`.
5. Docs: in `docs/design/README.md`, DS-C3 drops its "Gap:" sentence and states the rule as kept. Add one CHANGELOG `### Fixed` line.
6. New flow `scripts/flows/destructive-confirm-focus.mjs`. It opens Remove installation and Discard changes, asserts that Cancel holds focus, presses Enter, and asserts that nothing was removed or discarded.

Order: D1 (kit + unit tests + docs), then D2 (flow).

## Deliverables

- [x] **D1: `Modal` initial-focus target, `ConfirmDialog` danger focuses Cancel.**
  - **Files:**
    - `src/renderer/src/components/ui/Modal.tsx`
    - `src/renderer/src/components/ui/Button.tsx`
    - `src/renderer/src/components/ui/ConfirmDialog.tsx`
    - `src/renderer/src/components/ui/Modal.test.tsx`
    - `src/renderer/src/components/ui/ConfirmDialog.test.tsx`
    - `docs/design/README.md`
    - `CHANGELOG.md`
  - **`Modal`:** add the optional prop `initialFocus?: RefObject<HTMLElement | null>`, with a one-line doc comment. In the open `useEffect` (today `const first = bodyRef.current?.querySelector(FOCUSABLE); (first ?? panel)?.focus()`), first try `initialFocus?.current`. Use it only if it is non-null and not `disabled` (check `(el as HTMLButtonElement).disabled !== true`). Otherwise fall back to the existing first-body-control/panel order. Keep the effect deps `[open, id]`.
  - **`Button`:** add `ref?: Ref<HTMLButtonElement>` to `ButtonProps`, destructure it and put it on `<button>`. Mirror `IconButton` in the same file, which already does this; React 19 needs no `forwardRef`.
  - **`ConfirmDialog`:** add `const cancelRef = useRef<HTMLButtonElement>(null)`. Put `ref={cancelRef}` on the Cancel `Button`. Pass `initialFocus={tone === 'danger' ? cancelRef : undefined}` to `Modal`.
  - **UI:** this is the dialog archetype (DS-A6, reference `#dialog-confirm`). No visual or styling change. Focus shows the kit's existing focus ring on the ghost Cancel button.
  - **Tests:**
    - In `Modal.test.tsx`, add "an initial-focus target takes focus over the first body control". Render a Modal with body inputs and a footer button passed as `initialFocus`, then expect `document.activeElement` to be that button.
    - In `ConfirmDialog.test.tsx`, add "a danger confirm opens with focus on Cancel". Use the existing `renderDialog()`, then expect `document.activeElement` to be `getByTestId('cancel')`.
    - In `ConfirmDialog.test.tsx`, add "a primary confirm keeps focus on the first body control". Use `tone="primary"` with a body containing a button or input, then expect that control to be focused, not Cancel.
  - **Docs:**
    - `docs/design/README.md`, DS-C3 bullet (around line 234): drop the "Gap: … `ConfirmDialog` focuses the panel." sentence. Add that a destructive confirm opens with Cancel focused (`Modal` `initialFocus`). Keep the heading's "partly" only if another gap remains in that bullet.
    - `CHANGELOG.md` under `## Unreleased` → `### Fixed`: add "- Destructive confirm dialogs open with Cancel focused, so Enter no longer confirms."
  - **Acceptance:** the three unit tests and the existing Modal and ConfirmDialog tests pass, and typecheck is clean.
- [x] **D2: Flow `destructive-confirm-focus`.**
  - **File:** new `scripts/flows/destructive-confirm-focus.mjs`. Follow docs/UI-VERIFICATION.md#how-to-write-a-flow: no `waitForTimeout`, wait on states, fixture only from `writePopulatedFixture()`.
  - **Mirror:**
    - `setup()` and the `openRemoveDialog` helper from `scripts/flows/installation-remove-from-disk.mjs:76-89`, which use the library trigger `installation-remove-${id}` and `INSTALL_REMOVE_DISK_ID` / `INSTALL_REMOVE_DISK_NAME` from `../lib/fixture.mjs`.
    - Making a profile dirty and opening discard from `scripts/flows/config-header-geometry.mjs:352-360` (the `writeUnbindall` label click on the Raw file tab) and `:548-551` (`config-discard`, then the dialog's "Discard changes" button, then `config-tab-unsaved` hidden).
  - **Focus check:** `page.waitForFunction` that `document.activeElement` is inside `[role="dialog"]` and is the button named "Cancel". Mirror `scripts/flows/name-dialog-enter-once.mjs:19-25`.
  - **Steps:**
    1. Library: open the remove dialog for `INSTALL_REMOVE_DISK_ID`, then assert Cancel is focused. Press Enter, wait for the dialog to detach, and assert the library card for `INSTALL_REMOVE_DISK_NAME` is still visible.
    2. Config: open the fixture profile and toggle `writeUnbindall`, then wait for `config-tab-unsaved` to show. Click `config-discard`, then assert Cancel is focused. Press Enter, wait for the dialog to detach, and assert `config-tab-unsaved` is still visible.
    3. Restore: discard for real (`config-discard`, then the "Discard changes" button), then wait for `config-tab-unsaved` to be hidden.
    4. Take one `shot` of each dialog with Cancel focused.
  - **Acceptance:** `npm run ui:flow -- destructive-confirm-focus` is green.

## Model Hints

- D1, D2: default tier. This is a bounded kit change with a fallback to the existing behaviour, plus one flow.
- Review: → default

## Acceptance Tests

- AC1 → unit `src/renderer/src/components/ui/Modal.test.tsx` › "an initial-focus target takes focus over the first body control" (D1)
- AC2 → unit `src/renderer/src/components/ui/ConfirmDialog.test.tsx` › "a danger confirm opens with focus on Cancel" (D1)
- AC3 → unit `src/renderer/src/components/ui/ConfirmDialog.test.tsx` › "a primary confirm keeps focus on the first body control" (D1)
- AC4 → e2e `scripts/flows/destructive-confirm-focus.mjs` › flow `destructive-confirm-focus` (D2). It asserts Cancel has focus in Remove installation and in Discard changes, and that Enter cancels both.

## Done

Modal gains `initialFocus`; every `tone="danger"` ConfirmDialog opens with Cancel focused (primary unchanged); new flow `destructive-confirm-focus` proves Remove installation and Discard changes. DS-C3 rewritten as kept, one CHANGELOG Fixed line.

Change type: fix
Commit message: `fix(338): destructive confirms open with Cancel focused`

Decisions:

- `Modal` reads `initialFocus` through the existing sync ref so the open effect deps stay `[open, id]`.
- "partly" dropped from the DS-C3 heading in `docs/design/README.md` since no other gap remained in that bullet.
- Review's prettier finding (double blank line in `Modal.test.tsx`) fixed with `prettier --write`; the disabled-target fallback is untested (not an AC).

Verification (narrow gate): build, typecheck, lint green; `npx vitest run --changed HEAD` 118 files / 895 tests green; `npm run ui:flow -- destructive-confirm-focus` green (the `e2e-story` selection was replaced by the story's single named flow). AC1-AC3 named unit tests ran and passed; AC4 flow ran and passed. No manual residue. Review (default tier, 1 cycle): PASS. Full regression gate is the sprint's.

tiers: D 2 / hard 0 · review default · cycles 1 · agents 5
