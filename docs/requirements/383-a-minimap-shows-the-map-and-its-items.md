---
id: 383
title: A minimap shows the map and its items
status: draft # draft -> ready -> in-progress -> done
kind: feature
prototypes: none
created: 2026-12-12
---

## Requirement

While watching a demo I can turn on a minimap: the map from above, the players on it, and the main
items (weapons, armor, mega health, adrenaline) with whether each is up — like the radar in
Counter-Strike.

Context:

- User feedback, 2026-12-12 ("is it possible...").
- Needs a top-down rendering of the BSP (or a precomputed outline per map), player positions per
  frame, and item spawn/pickup state from the demo's entities. Concept-sized; a spike first.

## Acceptance Criteria

- [ ] **AC1** — A "Minimap" toggle in the HUD menu shows and hides the minimap; off by default.
- [ ] **AC2** — The minimap shows the map outline from above and every player's position, updated
      during playback.
- [ ] **AC3** — Weapons, armors, mega health and adrenaline appear at their spawn points, marked up
      or taken, matching the demo at that moment.
- [ ] **AC4** — It works in dm2 and MVD2 demos; for a map it cannot draw it shows a visible reason.

## Open Questions

- Spike first (render one map top-down, read item state) before committing to the full story?

## Decisions (Sprint)

## Plan

## Deliverables

## Model Hints

## Acceptance Tests

## Done
