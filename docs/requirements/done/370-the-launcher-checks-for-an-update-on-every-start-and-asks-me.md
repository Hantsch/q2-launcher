---
id: 370
title: The launcher checks for an update on every start and asks me
status: done # draft -> ready -> in-progress -> done
kind: feature
prototypes: none
created: 2026-12-12
---

## Requirement

Every time I start the launcher it checks whether a newer version exists, and if there is one it
asks me whether I want to update now, so that I never run an old version without knowing.

Context:

- User feedback, 2026-12-12.
- Today a startup check exists but only fires once per 24 h window
  (`src/main/services/update/service.ts`, `check.ts` `scheduleStartupCheck`), and an available
  update is offered as a user-chosen update (Release & updates, S21), not as a question at start.
- The check must not block startup.

## Acceptance Criteria

- [x] **AC1** — Each app start triggers one update check, regardless of when the last one ran.
- [x] **AC2** — When a newer version is found, a dialog names the current and the new version and
      offers "Update now" and "Later".
- [x] **AC3** — "Update now" starts the existing download-and-install path; "Later" closes the
      dialog and the update stays available where it is offered today.
- [x] **AC4** — With no newer version, or when the check fails (offline), no dialog appears and the
      window opens as before.
- [x] **AC5** — The window is usable before the check finishes.

## Open Questions

- ~~Should "Later" suppress the dialog for this version until the next version appears, or ask again
  on the next start? (Default: ask again on the next start.)~~ answered → Decisions (Sprint) → A001

## Decisions (Sprint)

- **(User)** After "Later": ask again on the next start: the dialog returns on every start while an update exists.
- The question is owned by main as a new `UpdateState.askOnStart: boolean`, set only by the startup attempt when it succeeds with an update: the renderer cannot tell a startup check from a manual one, and a main-owned flag survives the race where the check finishes before the renderer subscribes.
- A manual check (`update:check`), a restored record from the last session and a failed startup check never set `askOnStart`: AC4 says offline means no dialog, even when an update is still known from the record.
- `askOnStart` is cleared by a new invoke `update:answerStartPrompt` (both buttons and Escape/scrim call it), is in-memory and never persisted: "ask again on the next start" (User) holds by construction.
- The 24h window is removed from the startup check (`isWindowOpen`, `UPDATE_CHECK_WINDOW_MS`); `lastSuccessAt` stays as a fact: AC1 says every start checks, so the window has no remaining caller.
- "Update now" calls the existing `startDownload` (`update:download`); installing still needs the story-098 second confirmation "Restart and install": that guard is the only thing between a running game and a restart and AC3 says "existing path".
- The dialog is a `ConfirmDialog` (tone primary, confirm "Update now", cancel "Later") rendered by the shell next to `UpdateAction`, not a module: the update service is a shell service (`ipc.ts` "update check (shell service, not a module)").
- The dialog waits while another shell dialog is open (`dialog.kind !== 'none'`, e.g. the first-run search) and appears once it closes: the shell shows one modal at a time by design.
- "Later" does not call `dismiss`: the titlebar control keeps its attention marker exactly as today, which is what "stays available where it is offered today" means.
- The e2e flow drives the prompt through a new `dev:simulateAppUpdate` scenario `startupFound`, because the unpackaged harness has `supported: false` and never checks for real; the rule that sets the flag is proven by unit tests against the real service.
- In the flow "Update now" ends in the existing `appUpdate.error.notAvailable` toast (unpackaged build): that toast proves the real `update:download` channel was hit; the download itself stays covered by the story-098 service tests.

## Plan

1. **Main, service** — `scheduleStartupCheck` always runs one attempt (no 24h window). The
   startup attempt sets `askOnStart = true` on the state cell when its outcome is ok + available;
   nothing else sets it. A new service method `answerStartPrompt()` clears it.
2. **Shared + IPC** — `UpdateState.askOnStart`; channel `update:answerStartPrompt`
   (`void` → `Outcome<UpdateState>`) in `ipc.ts`, schema, handler; simulate scenario
   `startupFound`.
3. **Renderer** — store action `answerStartPrompt`; shell component `UpdateStartPrompt`
   (`ConfirmDialog`) mounted in `AppShell`, visible while `update.askOnStart && update.phase ===
'available' && dialog.kind === 'none'`; i18n keys; one new flow; CHANGELOG line.

Order: D1 → D2 → D3. No systems doc exists for the update service (`docs/systems/` has none).

## Deliverables

- **D1 — Every start checks; a startup hit raises `askOnStart` (main service + shared type).**
  Files: `src/main/services/update/check.ts`, `state.ts`, `service.ts`,
  `src/shared/types/update.ts`, `src/renderer/src/store/useLauncher.ts` (only the
  `IDLE_UPDATE_STATE` literal gets `askOnStart: false`), plus every `UpdateState` literal the
  typecheck flags in tests (`src/main/ipc/update.test.ts`, renderer update tests).
  - `UpdateState` gains `askOnStart: boolean` (doc comment: set only by a startup check that found
    a release; in-memory, never persisted; cleared by `answerStartPrompt`). `UpdateStateCell`
    owns it like `dismissed` (a field, composed into `compose()`), `false` initially.
  - `UpdateChecks.startupCheck()` drops the `isWindowOpen()` guard; delete `isWindowOpen` and
    `UPDATE_CHECK_WINDOW_MS`, and fix the doc comments in `service.ts`/`check.ts`/`update.ts`
    that describe the 24h window (`lastSuccessAt` stays, described as "last successful check").
  - `runAttempt` takes a flag `fromStartup`; only when true and the outcome is
    `ok && available` it sets `cell.askOnStart = true` before `emit`. A manual `checkNow()` that
    joins the running startup attempt shares its result (no change to joining).
  - `UpdateService.answerStartPrompt(): Outcome<UpdateState>` sets `askOnStart = false`,
    `publish()`es, returns `ok(state)`; wired in `createUpdateService`.
  - Tests in `src/main/services/update/service.test.ts`: replace the describe "at most one check
    per 24 hours" and "a failure does not burn the daily window" with
    "update service: every start checks" holding the tests named under Acceptance Tests
    (AC1, AC4 lines). Keep "scheduleStartupCheck returns before the check settles".
- **D2 — `update:answerStartPrompt` channel + `startupFound` simulate scenario (IPC).**
  Files: `src/shared/ipc.ts` (invoke map + channel list beside `update:dismiss`),
  `src/shared/ipc-schemas.ts` (`updateAnswerStartPromptSchema = z.void()`, mirror
  `updateDismissSchema`), `src/main/ipc/update.ts` (`handleOutcome` beside `update:dismiss`),
  `src/shared/types/update.ts` (`UpdateSimulateScenario` gains
  `{ scenario: 'startupFound'; version: string; notes?: string }`), the
  `devSimulateAppUpdateSchema` in `ipc-schemas.ts`, `src/main/services/update/simulate.ts`
  (case `startupFound` = the `available` case plus `cell.askOnStart = true`).
  Test: extend `src/main/ipc/update.test.ts` › "routes each channel to its own service method
  and passes the outcome through" with the new channel.
- **D3 — The start-up question in the shell (renderer).**
  Archetype DS-A6 dialog, reference `#dialog-confirm`; need → component: a question before an
  action → `ConfirmDialog` (`src/renderer/src/components/ui/ConfirmDialog.tsx`), tone primary
  (not danger), confirm label "Update now", cancel label "Later". Body names both versions:
  `appInfo.appVersion` (store) and `update.update.version`.
  Files: new `src/renderer/src/components/shell/UpdateStartPrompt.tsx` (+
  `UpdateStartPrompt.test.tsx`), `src/renderer/src/components/shell/AppShell.tsx` (mount next to
  `<Dialogs />`), `src/renderer/src/store/useLauncher.ts` (action `answerStartPrompt`, mirror
  `dismissUpdate`), `src/renderer/src/i18n/locales/en.shell.json` (`appUpdate.startPrompt.title`,
  `.body` with `{{current}}`/`{{next}}`, `.updateNow`, `.later`) + the i18n bundle snapshot,
  `scripts/flows/update-start-prompt.mjs` (mirror `scripts/flows/app-update.mjs`'s harness and
  `simulateAppUpdate` helper) registered in `scripts/flows/areas.json` beside `app-update`,
  `CHANGELOG.md` one line under `## Unreleased` › `### Added`.
  - Visible only while `update.askOnStart && update.phase === 'available' && dialog.kind ===
'none'`. "Update now": `answerStartPrompt()` then `startDownload()`. "Later", Escape, scrim:
    `answerStartPrompt()` only (never `dismissUpdate`).
  - Flow passes, one app session: (1) the app starts, no `update-start-prompt` dialog, nav to
    Library works (AC4, AC5); (2) simulate `checkFailed` → still no dialog (AC4); (3) simulate
    `startupFound` → dialog names current and new version, both buttons present (AC2); (4)
    "Later" → dialog gone, titlebar update control still present (AC3); (5) simulate
    `startupFound` again → "Update now" → dialog gone and the `appUpdate.error.notAvailable`
    toast shows, proving `update:download` ran (AC3).

## Model Hints

- All Ds default tier.
- Review: → default

## Acceptance Tests

- AC1 → unit `src/main/services/update/service.test.ts` › "every start checks, even right after a successful check" (D1)
- AC2 → e2e `scripts/flows/update-start-prompt.mjs` › flow `update-start-prompt` (pass 3) (D3); unit `src/renderer/src/components/shell/UpdateStartPrompt.test.tsx` › "names the running and the new version" (D3); unit `service.test.ts` › "a startup check that finds a release asks once" (D1)
- AC3 → e2e `scripts/flows/update-start-prompt.mjs` › flow `update-start-prompt` (passes 4, 5) (D3); unit `UpdateStartPrompt.test.tsx` › "Update now starts the download, Later only closes the question" (D3); unit `src/main/ipc/update.test.ts` › "routes each channel to its own service method and passes the outcome through" (D2)
- AC4 → unit `service.test.ts` › "an offline start asks nothing, even with a release known from the last session", "an up-to-date start asks nothing", "a manual check never asks" (D1); e2e `scripts/flows/update-start-prompt.mjs` › flow `update-start-prompt` (passes 1, 2) (D3)
- AC5 → unit `service.test.ts` › "scheduleStartupCheck returns before the check settles" (existing, kept in D1); e2e `scripts/flows/update-start-prompt.mjs` › flow `update-start-prompt` (pass 1) (D3)

## Done

Every app start now runs one update check (the 24h window is gone); a startup check that finds a release raises a main-owned `askOnStart`, and a shell `ConfirmDialog` asks "Update now" / "Later". "Update now" starts the existing download, "Later" only closes the question.

Change type: feat

Commit message: `370: update check on every start, ask before updating`

Verification (narrow gate, `test-story` as `vitest run --changed HEAD` under Electron's Node, `e2e-story` in 2 slices): build, typecheck, lint, design scan green; 4557 unit tests passed; e2e 23/23 + 22/22 flows green including `update-start-prompt` and `app-update`. After review fixes: update/shell/ui/ipc unit tests (308) + typecheck + lint re-run green.
AC → test (all ran, passed): AC1 service.test.ts "every start checks, even right after a successful check"; AC2 flow pass 3, UpdateStartPrompt.test.tsx "names the running and the new version", service.test.ts "a startup check that finds a release asks once"; AC3 flow passes 4/5, "Update now starts the download, Later only closes the question", update.test.ts routing test; AC4 three service.test.ts tests + flow passes 1/2; AC5 "scheduleStartupCheck returns before the check settles" + flow pass 1. No manual residue.
Review: default tier, 1 cycle (FAIL minor: one async-weak test, stale 24h wording, comment counts) all fixed.

Decisions:

- Dialog title reuses `common.label.updateAvailable`: `keys.test` rejects duplicate values, so no `appUpdate.startPrompt.title`.
- `ConfirmDialog` gained optional `cancelLabel` and `testIds.dialog`; `Modal` an optional `testId`.
- Plain `available` simulate scenario resets `askOnStart` to false; `index.test.ts` channel count 53 -> 54.
- A startup attempt joining an already-running manual attempt would not set the flag (unreachable: startup runs at boot).

tiers: D 3 / hard 0 · review default · cycles 1 · agents 7
