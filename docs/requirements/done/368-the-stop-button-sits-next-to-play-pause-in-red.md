---
id: 368
title: The stop button sits next to play/pause, in red
status: done # draft -> ready -> in-progress -> done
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

- [x] **AC1** — Stop is the control directly after play/pause in the timeline strip, in engine and
      integrated mode.
- [x] **AC2** — Stop's icon is drawn in the danger colour, at rest and on hover.
- [x] **AC3** — While stopping or exporting, Stop is disabled and looks disabled, still
      recognisable as Stop.
- [x] **AC4** — Stop keeps its label, focus ring and behaviour; the accessibility report shows no new
      contrast finding.

## Open Questions

## Decisions (Sprint)

- **Triage: trivial, one deliverable.** A JSX move plus a kit variant in one component, with its unit
  test, one flow's keyboard walk and the docs; no logic changes.
- **Red is the kit's `IconButton variant="danger"`, not a `className="text-danger"` override.** DS-C1
  forbids own looks on kit controls; the variant already keeps `text-danger` on hover
  (`hover:bg-danger/10`, no `hover:text-ink`) and dims via the kit's `disabled:opacity-45`, so AC2 and
  AC3 come from the kit with no new variant.
- **The variant's `border-danger/40` frame is accepted.** It sets Stop apart from the borderless
  ghost transport buttons, which is the point of the request; a borderless danger variant for one
  control would be a kit addition nobody else needs.
- **No confirmation is added despite DS-C3's "danger asks first".** Stop is not destructive (the demo
  file is untouched) and story 173 made it stop without asking; the existing test
  "the stop button calls stop without a confirmation" stays green.
- **Stop keeps rendering in fullscreen too,** directly after play/pause, as today it is the one view
  control fullscreen keeps.
- **Icon stays `Square` (`size-5 fill-current`);** only position and colour change, so the label,
  `data-testid`, `FOCUS_RING` and `disabled` logic move with it unchanged.
- **Tab order follows the DOM:** the engine flow's keyboard walk (`replays-timeline.mjs`) now passes
  Stop between play/pause and back without pressing it; that step is the real-surface proof of AC1.
- **Systems doc and changelog get one line each** (the sprint review checks a replays story touched
  `docs/systems/replays-module.md`; the change is user-visible).

## Plan

1. `DemoTimeline.tsx`: cut the Stop `IconButton` from the end of the strip and paste it directly
   after the play/pause `IconButton` (`replays-timeline-toggle`); add `variant="danger"`.
2. Unit tests in `DemoTimeline.test.tsx` for order (engine + integrated) and colour; extend the
   exporting/stopping tests for the still-present icon.
3. `scripts/flows/replays-timeline.mjs` keyboard walk: Tab from toggle lands on Stop, Tab again on
   back; the Shift+Tab count back to the seek bar grows by one.
4. `docs/systems/replays-module.md` one line, `CHANGELOG.md` one line under `## Unreleased`.
5. `npm run ui:verify` (screen `replays-timeline`) for the screenshot and axe report.

## Deliverables

- **D1 — Stop moves next to play/pause, in the danger variant.** Files:
  - `src/renderer/src/modules/replays/components/DemoTimeline.tsx`: move the Stop `IconButton`
    (`data-testid="replays-timeline-stop"`, today after the fullscreen button, outside the
    `!fullscreen` block) unchanged to sit directly after the `replays-timeline-toggle` `IconButton`,
    still rendered in fullscreen; add `variant="danger"` (kit `components/ui/Button.tsx`, no
    `className` colour — DS-C1). Keep label, `disabled={session.stopping || exporting}`,
    `className={FOCUS_RING}`, `onClick`, `Square` icon. Update the comment at the cinema button
    ("the filled square stops") only if it reads wrong after the move.
  - `src/renderer/src/modules/replays/components/DemoTimeline.test.tsx`: new tests
    "stop is the control directly after play/pause in engine and integrated mode" (use the
    `beginKind` helper of the `frame steps and integrated view` describe for both kinds; assert
    `testid('toggle').nextElementSibling === testid('stop')`) and "the stop button is drawn in the
    danger colour, at rest and on hover" (class list has `text-danger`, lacks `hover:text-ink`);
    extend "disables every control and says why while the export holds the player" and "while
    stopping the stop button is disabled and says Stopping…" to assert the stop button still
    contains its icon (`svg`) and carries `text-danger` while disabled.
  - `scripts/flows/replays-timeline.mjs` step "every control works from the keyboard with visible
    focus": after Enter on the toggle, `Tab` → `expectFocus(page, 'replays-timeline-stop')` (do NOT
    press Enter/Space on it), `Tab` → `replays-timeline-back`; raise the `Shift+Tab` loop back to the
    seek bar from 8 to 9. Update the header's selector list with `replays-timeline-stop`.
  - `docs/systems/replays-module.md`: one sentence in the playback bullets — the strip's Stop
    sits directly after play/pause and uses the danger colour.
  - `CHANGELOG.md` under `## Unreleased`, `### Changed`: "- Demo playback: Stop sits next to
    play/pause and is red."
    Acceptance: the tests below green; `npm run ui:verify` axe report has no new finding on
    `replays-timeline`.

## Model Hints

- D1 → default.
- Review: → default

## Acceptance Tests

- AC1 → unit `src/renderer/src/modules/replays/components/DemoTimeline.test.tsx` › "stop is the
  control directly after play/pause in engine and integrated mode"; e2e
  `scripts/flows/replays-timeline.mjs` › step "every control works from the keyboard with visible
  focus" (engine mode, real surface: Tab from play/pause lands on Stop).
- AC2 → unit `src/renderer/src/modules/replays/components/DemoTimeline.test.tsx` › "the stop button
  is drawn in the danger colour, at rest and on hover".
- AC3 → unit `src/renderer/src/modules/replays/components/DemoTimeline.test.tsx` › "disables every
  control and says why while the export holds the player" and "while stopping the stop button is
  disabled and says Stopping…" (disabled, icon present, danger class kept; dimming is the kit's
  `disabled:opacity-45`).
- AC4 → unit `src/renderer/src/modules/replays/components/DemoTimeline.test.tsx` › "the stop button
  calls stop without a confirmation" (label + behaviour, existing); e2e
  `scripts/flows/replays-timeline.mjs` › step "every control works from the keyboard with visible
  focus" (focus reaches Stop); e2e `npm run ui:verify` screen `replays-timeline` (axe report: no new
  contrast finding).

### Coverage

- AC1 → D1 · unit order test + replays-timeline flow step.
- AC2 → D1 · unit colour test.
- AC3 → D1 · extended exporting/stopping unit tests.
- AC4 → D1 · existing stop unit test, flow keyboard step, ui:verify axe.

## Done

Stop moved from the end of the demo timeline strip to directly after play/pause (engine, integrated and
fullscreen) and uses the kit's `IconButton variant="danger"`; label, focus ring, `disabled` logic and icon are
unchanged. Unit tests, the flow's keyboard walk, the replays systems doc and the changelog follow the move.

Change type: feat

Commit message: `368: demo timeline Stop sits next to play/pause, in the danger colour`

Verification, narrow gate (`node_modules` is the Windows install, so npm commands ran through `cmd.exe`):

- build, typecheck, lint, design scan: green. `npx vitest run --changed HEAD`: 140 tests green.
- e2e-story `npm run ui:flows -- --affected scripts/flows/replays-timeline.mjs --parallel=4 --shard=k/8`, k = 1..8: 85 flows OK,
  0 failed. Eight slices, not the profile's two: calls end at ~180 s here, the two 42-flow slices were INCONCLUSIVE (none failed).
- `npm run ui:verify`: 62/62 screens, axe 0 violations, `replays-timeline` audited at both sizes.
- Review stage 1 (default): PASS, no fix cycle. Every `## Acceptance Tests` entry ran and passed; no manual residue.

Decisions: review notes left unfixed, none an AC. The dimming class (the kit's `disabled:opacity-45`) and Stop in fullscreen have no
unit assertion (jsdom has no CSS; the fullscreen gap predates the story). Kit variant, `border-danger/40` frame and no confirmation
stand as decided above.

tiers: D 1 / hard 0 · review default · cycles 0 · agents 4
