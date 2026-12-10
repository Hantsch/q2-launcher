---
id: 368
title: The stop button sits next to play/pause, in red
status: draft # draft -> ready -> in-progress -> done
kind: feature
created: 2026-12-10
---

## Requirement

The demo timeline's Stop button should sit right next to the play/pause button, where I look for
the transport controls, and be red so it reads as Stop at a glance and the strip looks good.

Context:

- User feedback, 2026-12-10.
- Today Stop (`replays-timeline-stop`, `Square` icon) is at the far end of the strip, after HUD,
  POV, volume and fullscreen controls; play/pause (`replays-timeline-toggle`) is the first control
  (`DemoTimeline.tsx`).
- Red means the design system's danger token (`text-danger`, as in the `danger` button variant in
  `components/ui/Button.tsx`), never a raw palette colour.
- Cinema's own controls (`cinema/CinemaOverlay.tsx`) have no Stop today; not in scope.

## Acceptance Criteria

- [ ] **AC1** — Stop is the control directly after play/pause in the timeline strip, in engine and
      integrated mode.
- [ ] **AC2** — Stop's icon is drawn in the danger colour, at rest and on hover.
- [ ] **AC3** — While stopping or exporting, Stop is disabled and looks disabled, still
      recognisable as Stop.
- [ ] **AC4** — Stop keeps its label, focus ring and behaviour; the accessibility report shows no new
      contrast finding.

## Open Questions

## Decisions (Sprint)

## Plan

## Deliverables

## Model Hints

## Acceptance Tests

## Done
