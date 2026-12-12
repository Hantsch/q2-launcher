---
id: 372
title: The integrated player uses my installation's packs and config
status: draft # draft -> ready -> in-progress -> done
kind: feature
prototypes: none
created: 2026-12-12
---

## Requirement

The integrated player shows a demo the way my active installation would: the same packs and the
same settings from my config, so that what I see matches my own game.

Context:

- User feedback, 2026-12-12: "sync paks and configs of integrated q2 to the active installation;
  if copying takes long, do it in the background after start".
- Packs are already served straight from the active installation, without copying
  (`src/main/modules/replays/integrated-session.ts`, story 289): a session is built per play.
  Config files of the installation are not applied today.
- Related: [[373]] (crosshair) may be a consequence of the missing config.
- If a copy turns out to be needed, it must not block startup or the first play.

## Acceptance Criteria

- [ ] **AC1** — A pack added to the active installation's `baseq2` is used by the next integrated
      play without restarting the launcher.
- [ ] **AC2** — After switching the active installation, the next integrated play uses the new
      installation's packs.
- [ ] **AC3** — A display setting from the active installation's config (for example `fov`,
      `crosshair`) takes effect in the integrated player.
- [ ] **AC4** — Settings that would break playback (binds that quit, `exec` of missing files,
      network or video-mode cvars) are not applied.
- [ ] **AC5** — Starting the launcher and the first integrated play take no longer than today with
      a large installation (no copy on the critical path).

## Open Questions

- ~~Which config files count: the active config profile's file, `autoexec.cfg`, or both?
  (Default: the active config profile's file, then `autoexec.cfg`, filtered as in AC4.)~~ answered → Decisions (Sprint) → A003

## Decisions (Sprint)

- **(User)** Which config files apply: all `.cfg` files of the active installation (baseq2 and the game dir), still filtered as in AC4.

## Plan

## Deliverables

## Model Hints

## Acceptance Tests

## Done
