---
id: 356
title: Moving demos to a folder I pick starts in the active installation's folder
status: done # draft -> ready -> in-progress -> done
kind: feature
created: 2026-12-10
---

## Requirement

When I move demos and choose "Choose folder…", the OS folder dialog opens wherever the OS last
left it. I want it to open in the base directory of the active installation (the folder that holds
`baseq2`), so I start next to my game's demos instead of browsing there every time.

Context:

- User feedback, 2026-12-10.
- Today `demos.move` with `{ kind: 'pick' }` calls `app.dialog.pickFolder()` without a start folder
  (`src/main/modules/replays/index.ts`, `src/main/services/dialog.ts`). The dialog that offers it:
  `MoveDemosDialog.tsx` (story 244).
- Not in scope: limiting the pick to that folder — any folder stays allowed.

## Acceptance Criteria

- [x] **AC1** — "Choose folder…" in the move dialog opens the OS folder dialog in the active
      installation's base directory.
- [x] **AC2** — When that folder no longer exists, the dialog opens as it does today and the move
      still works.

## Open Questions

## Decisions (Sprint)

- Dialog starts in the base directory of the active installation on both platforms; if it does not exist the dialog opens as today. Default taken without a clarify round: the Linux home-dir (`writeDirPath`) variant is not special-cased.
- "Base directory" is `Installation.rootPath` — the type documents it as the folder containing `baseq2`, matching the requirement's wording.
- The start folder is resolved in main from `app.state.settings().activeInstallationId` + `app.installations.list()`; the IPC payload (`{ kind: 'pick' }`) stays unchanged, because the renderer never supplies paths (CLAUDE.md).
- No active installation, an unknown id, or a `rootPath` that is not a directory → `pickFolder()` gets no `defaultPath`, so the dialog behaves exactly as today (AC2); checking in main rather than trusting the OS fallback makes "as today" testable.
- `DialogService.pickFolder` takes an optional `{ defaultPath }`, mirroring `pickConfigFiles`; the harness stub ignores it, as it ignores it for config files.
- AC1's last mile (the native dialog actually opening there) is manual residue: Playwright cannot drive a native OS dialog and the harness replaces it; the unit tests pin everything up to `dialog.showOpenDialog`'s options.
- Triage: small, one main-process deliverable, no UI change, so no design-system mapping and no new flow; the existing flow `replays-bulk-tag-move` keeps proving the pick move works end to end.

## Plan

Main process only; no IPC contract, preload or renderer change.

1. `src/main/services/dialog.ts` — `pickFolder({ defaultPath }: { defaultPath?: string } = {})`
   spreads `defaultPath` into the `OpenDialogOptions` only when given (same shape as
   `pickConfigFiles`). Harness stub path unchanged.
2. `src/main/modules/replays/index.ts` — the `demosMove` handler's `pick` branch resolves the
   active installation (`app.state.settings().activeInstallationId` → `app.installations.list()`),
   takes its `rootPath` only when `isDirectory(rootPath)` holds, and calls
   `app.dialog.pickFolder(start ? { defaultPath: start } : {})`. Rest of the branch unchanged.
3. Tests next to each: `dialog.test.ts`, `replays/index.test.ts`.
4. Docs: `docs/systems/replays-module.md` (the `demosMove` handler line), one `CHANGELOG.md` line.

## Deliverables

- **D1 — The pick dialog starts in the active installation's root.** Files:
  `src/main/services/dialog.ts`, `src/main/services/dialog.test.ts`,
  `src/main/modules/replays/index.ts`, `src/main/modules/replays/index.test.ts`,
  `docs/systems/replays-module.md`, `CHANGELOG.md`.
  - `DialogService.pickFolder` gains an optional `{ defaultPath?: string }` argument (default `{}`)
    and passes it to `dialog.showOpenDialog` only when set — mirror `pickConfigFiles` in the same
    file (`...(defaultPath ? { defaultPath } : {})`). The harness stub branch ignores it.
  - In the `REPLAYS_HANDLERS.demosMove` handler (`target.kind === 'pick'` branch, ~line 549),
    before `app.dialog.pickFolder()`: find the installation whose id is
    `app.state.settings().activeInstallationId` in `app.installations.list()`; if found and
    `await isDirectory(installation.rootPath)` (already imported from `../../lib/fs-utils`), pass
    `{ defaultPath: installation.rootPath }`, else pass nothing. Do not restrict the picked folder
    — any directory stays allowed. The renderer payload is unchanged; never read a path from it.
  - Tests in `dialog.test.ts` (`describe('pickFolder')`, uses the existing `dialogMock`):
    "pickFolder opens the dialog in the folder it is given" (asserts `options.defaultPath`) and
    extend the existing cancel test to assert no `defaultPath` when none is given.
  - Tests in `replays/index.test.ts` (build the context like `countingContext` ~line 1045: a
    `StateStore` with `activeInstallationId`, `makeInstallation`, `installationsOf`, plus a
    `dialog` override whose `pickFolder` is a `vi.fn` returning a temp target folder):
    "moving to a picked folder opens the picker in the active installation's root" (asserts the
    `pickFolder` argument is `{ defaultPath: <rootPath> }` and the demo is moved), and
    "moving to a picked folder opens the picker as before when the installation folder is gone"
    (rootPath points at a deleted/nonexistent dir → called without `defaultPath`, and the move
    outcome still reports the demo moved).
  - `docs/systems/replays-module.md`, the `demosDelete` / `demosMove` / … line: `{ kind: 'pick' }`
    is a folder dialog that starts in the active installation's root when that folder exists.
  - `CHANGELOG.md` under `## Unreleased` → `### Changed`: "Moving demos: “Choose folder…” starts
    in the active installation's folder."

## Model Hints

- D1 → default.
- Review: → default

## Acceptance Tests

- AC1 → unit `src/main/modules/replays/index.test.ts` › "moving to a picked folder opens the
  picker in the active installation's root"; unit `src/main/services/dialog.test.ts` ›
  "pickFolder opens the dialog in the folder it is given". Manual residue: that the native OS
  folder dialog visibly opens there — Playwright cannot drive a native dialog; the UI harness
  replaces it (`Q2L_UI_PICK_FOLDER`), so no flow can observe the start folder.
- AC2 → unit `src/main/modules/replays/index.test.ts` › "moving to a picked folder opens the
  picker as before when the installation folder is gone"; the pick move through the real surface
  stays covered by the existing flow `scripts/flows/replays-bulk-tag-move.mjs`.

## Done

"Choose folder…" in the demo move dialog now opens the OS folder dialog in the active installation's root (`Installation.rootPath`, the folder holding
`baseq2`). Main resolves it from `activeInstallationId` + the installation list and passes it only when it is still a directory; otherwise the dialog opens
as before. The IPC payload stays `{ kind: 'pick' }`, any folder remains pickable. `DialogService.pickFolder` takes an optional `{ defaultPath }`.

Change type: feat

Commit message: `356: moving demos to a picked folder starts the dialog in the active installation's folder`

Decisions (build): the lookup is `app.installations.list().find(...)` inline in the `demosMove` pick branch (the nearest existing shape, `importPickerStartFolder`
in the config module, has other semantics — `baseq2` subfolder, last-installation fallback, no directory check — and modules may not import each other);
the harness stub ignores `defaultPath`, as it does for config files; no flow added (the native dialog cannot be driven, the existing pick-move flow covers
the real surface).

Verification, narrow gate (`cmd.exe`, Windows `node_modules`): build, typecheck, lint, prettier green; `npx vitest run --changed HEAD` 10 files / 122 tests
green; e2e-story `npm run ui:flows -- --affected scripts/flows/replays-bulk-tag-move.mjs --parallel=4 --shard=k/8`, k = 1..8: 24 flows OK
(`replays-bulk-tag-move` in slice 1), neither flaky integrated-engine flow selected. Review stage 1 PASS; fixed: the AC1 unit test now holds a second,
inactive installation listed first (mutation-checked: a `list()[0]` implementation fails both picker tests), the cancel test's name states both of its
assertions. After the fixes: units, build, typecheck, lint and prettier green; the e2e slices were not repeated (test files only).
Left unfixed (low): `movingContext` in `replays/index.test.ts` repeats the registry/launch-stub/scan setup of three neighbouring describes.
AC to test (all ran and passed): AC1 `index.test.ts` "moving to a picked folder opens the picker in the active installation's root" + `dialog.test.ts`
"pickFolder opens the dialog in the folder it is given"; AC2 `index.test.ts` "moving to a picked folder opens the picker as before when the installation
folder is gone" + flow `replays-bulk-tag-move`. Manual residue: that the native OS folder dialog visibly opens there (Playwright cannot drive a native dialog).

tiers: D 2 / hard 0 · review default · cycles 1 · agents 5
