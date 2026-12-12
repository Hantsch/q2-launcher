---
id: 370
title: The launcher checks for an update on every start and asks me
status: draft # draft -> ready -> in-progress -> done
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

- [ ] **AC1** — Each app start triggers one update check, regardless of when the last one ran.
- [ ] **AC2** — When a newer version is found, a dialog names the current and the new version and
      offers "Update now" and "Later".
- [ ] **AC3** — "Update now" starts the existing download-and-install path; "Later" closes the
      dialog and the update stays available where it is offered today.
- [ ] **AC4** — With no newer version, or when the check fails (offline), no dialog appears and the
      window opens as before.
- [ ] **AC5** — The window is usable before the check finishes.

## Open Questions

- ~~Should "Later" suppress the dialog for this version until the next version appears, or ask again
  on the next start? (Default: ask again on the next start.)~~ answered → Decisions (Sprint) → A001

## Decisions (Sprint)

- **(User)** After "Later": ask again on the next start: the dialog returns on every start while an update exists.

## Plan

## Deliverables

## Model Hints

## Acceptance Tests

## Done
