---
id: 363
title: A demo plays in integrated mode on an r1q2 installation
status: draft # draft -> ready -> in-progress -> done
kind: feature
created: 2026-12-10
---

## Requirement

With an r1q2 installation active, a demo does not play in integrated mode. It should play there
like on any installation that holds the demo's game data, or say exactly what is missing.

Context:

- User feedback, 2026-12-10. Repro from the user (untracked):
  `tests/engine/demos/shad-qw_DS04_q2duel5_20261209-201950.dm2` — protocol 34, game dir `opentdm`,
  map `q2duel5` (a custom map, not in `pak0.pak`). The user described it as "an mvd2 on q2dm1";
  refine confirms which demo fails. Also untracked: `shad_yin_kaktus_edlcc2026.mvd2` (MVD2,
  `opentdm`, map `kaktus`).
- Integrated mode serves the installation's data from `src/main/modules/replays/integrated-session.ts`:
  pack files `pak*.pak` / `*.pkz`, `baseq2/pak0.pak` required, a size limit. Candidates for
  refine: maps as loose `.bsp` files or in packs not named `pak*`, the `opentdm` game dir, the size
  limit, an r1q2-specific folder layout.
- Both files are third-party recordings on custom maps; the engine lane plays shareware data only
  (`tests/engine/demos/README.md`). Refine decides on a fixture that reproduces the cause instead.

## Acceptance Criteria

- [ ] **AC1** — On an r1q2 installation that holds the demo's map and mod, the repro demo plays in
      integrated mode: picture on the stage, the timeline moves.
- [ ] **AC2** — When something the demo needs is missing, Play is refused with a visible reason that
      names it (for example the map), never a blank stage.
- [ ] **AC3** — The same demo with the same data on a Q2PRO installation behaves the same.

## Open Questions

## Decisions (Sprint)

## Plan

## Deliverables

## Model Hints

## Acceptance Tests

## Done
