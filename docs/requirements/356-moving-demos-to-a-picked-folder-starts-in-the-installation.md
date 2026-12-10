---
id: 356
title: Moving demos to a folder I pick starts in the active installation's folder
status: draft # draft -> ready -> in-progress -> done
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

- [ ] **AC1** — "Choose folder…" in the move dialog opens the OS folder dialog in the active
      installation's base directory.
- [ ] **AC2** — When that folder no longer exists, the dialog opens as it does today and the move
      still works.

## Open Questions


## Decisions (Sprint)

- Dialog starts in the base directory of the active installation on both platforms; if it does not exist the dialog opens as today. Default taken without a clarify round: the Linux home-dir (`writeDirPath`) variant is not special-cased.

## Plan

## Deliverables

## Model Hints

## Acceptance Tests

## Done
