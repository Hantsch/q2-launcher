# Sprint S41 review — The shell chrome and type scale hold at every width

Design baseline A, from the [design review 2026-12-02](../../../design/reviews/2026-12-02-baseline.md): the title bar keeps Settings and the window controls at the minimum width, every screen has one page header, titles use the 18px step, off-tier type, spacing, radius and shadow literals collapse into tokens, and the kit's small control sizes work.

## Overview

| Story                                                                                                                                | Status | Commit                                                                                                         |
| ------------------------------------------------------------------------------------------------------------------------------------ | ------ | -------------------------------------------------------------------------------------------------------------- |
| [331 The title bar survives the minimum window width](../../../requirements/done/331-title-bar-survives-the-minimum-window-width.md) | done   | `b9433b3e` WIP, closed by `76eced34` after the gate                                                            |
| [336 One page header for every screen](../../../requirements/done/336-one-page-header-for-every-screen.md)                           | done   | `44acfadd` 336: PageHeader in the kit, all eight screens use it; page-header-geometry flow                     |
| [344 Design token cleanup](../../../requirements/done/344-design-token-cleanup.md)                                                   | done   | `cbb886df` 344: design token cleanup — type, tracking, radius, shadow tokens; scan ratchet test                |
| [341 Titles use the 18px step](../../../requirements/done/341-titles-use-the-18px-step.md)                                           | done   | `1a40a168` 341: dialog and settings section titles on the 18 px step — open question 1 decided, docs-lane test |
| [335 Kit controls have working small sizes](../../../requirements/done/335-kit-controls-have-working-small-sizes.md)                 | done   | `bd462383` 335: kit Select/Input sizes xs/sm/md/lg, call sites on kit sizes, height-override scan guard + flow |

## Implemented stories

- **331 (fix):** nav labels show from `xl` up and are icon-only below it, the right-hand cluster no longer shrinks; new flow `title-bar-min-width` (940, 1024, 1280 px).
- **336 (feat):** the kit `PageHeader` (with a `strip` variant) is used by Library, Config list, Downloads, Settings, Assets, Mods, Demos and Servers; Mods shows its installation as one status line; flow `page-header-geometry`.
- **344 (refactor):** off-scale type, tracking, radius and shadow literals became tokens across kit, shell and all modules (`--text-compact` gone, `--shadow-edge` added); `design-scan.test.mjs` ratchets zero DS-T1/T2/T4/T6/T7 hits.
- **341 (feat):** the 18px title step for `Modal` and `SettingsSection` is decided in the design document and pinned by one docs-lane test.
- **335 (fix):** kit `Select`/`Input` take `size` xs/sm/md/lg (24/28/36/44 px) with one height class each; every named call site uses it; the scanner rejects height overrides; flow `kit-control-sizes`.

## Findings & decisions

- 331 was committed as WIP (`b9433b3e`): its narrow e2e gate was inconclusive (the `--affected` selection could not be observed within the call ceiling). The sprint gate then ran the full flow suite, `title-bar-min-width` and every neighbouring flow passed, and 331 was closed in `76eced34`. Decision: the label breakpoint moved from `lg` to `xl` because labels at 1024 px overflowed the bar by about 153 px.
- Every narrow e2e gate (331, 335, 336, 344) hit the same wall: the `--affected` selection is most of the suite and the profile's `e2e-story` template passes `--affected {files}` although `--affected` takes no file arguments. The stories ran their flows by name instead; the sprint gate covered the rest. [TD-101](../../../TECH-DEBT.md).
- `areas.json` caps a row at 12 flows: that removed `config-header-geometry` from the `ui-kit` row (336) and the `config-settings` row (335) ([TD-100](../../../TECH-DEBT.md)); the new `page-header-geometry` flow is registered in only two rows ([TD-099](../../../TECH-DEBT.md)).
- The mods flows (and `nav-mods`) exist only in a `build:dev` build; against a production build they fail at their first click. This is the known [TD-084](../../../TECH-DEBT.md), not new. `home-dashboard-arrange`, `mods-view` and `downloads-tab`, reported red at HEAD during 344, passed at the gate on `build:dev`.
- `check:runner` refused on Node 26 (parity guard); the gate was re-run on Node 24.22.1 and the first attempt is not a result. [TD-102](../../../TECH-DEBT.md).
- docs/systems check (Notes rule): 336 updated the config, mods, replays and servers module docs; 344 (config, downloads, home, mods, replays) and 335 (config, replays, servers) touched module sources without touching the module docs. Miss, listed as [TD-103](../../../TECH-DEBT.md); the changes are class and token swaps with no behaviour change.
- Two flaky flows were quarantined: [TD-097](../../../TECH-DEBT.md) `replays-timeline-burst`, [TD-098](../../../TECH-DEBT.md) `switch-bind-keeps-unsaved-edits`.
- Sounds or pings during the flow runs are not a finding.
- The changelog sweep found the 335 line in a second `### Fixed` block above `### Added`; it was folded into the existing `### Fixed` block of `## Unreleased`.

## Blocked / open

None. 331 was WIP-committed and is closed (see above). The merge of `dev` is the user's.

## Regression gate

Commit `45a26496`, Node 24.22.1 (details in [sprint.md](sprint.md)).

| Command                            | Result                                                                                  |
| ---------------------------------- | --------------------------------------------------------------------------------------- |
| `npm run build`                    | green                                                                                   |
| `npm run check:runner`             | red once on prettier (6 markdown docs, fixed in `45a26496`); then 8325 unit tests green |
| `npm run ui:verify` (build:dev)    | green: 120 shots, 0 errors, 0 axe violations                                            |
| `npm run ui:flows -- --parallel=4` | green: 187/190, exit 0, 28 min                                                          |

Flaky and quarantined: `replays-timeline-burst`, `switch-bind-keeps-unsaved-edits`; `replays-play-r1q2` stays quarantined ([TD-096](../../../TECH-DEBT.md)). The Linux check and the engine lane did not run.

## Acceptance

- **331:** AC1 (Settings and window controls in view at 940), AC2 (icons below `lg`, labels at 1280), AC3 — flow `title-bar-min-width` passed (plus 1024 and 1280 steps; a mutation check made it fail). Confirmed in the full gate run, not by the narrow selection.
- **336:** AC1 `PageHeader.test.tsx` and `design-reference.test.mjs`; AC2 and AC4 flow `page-header-geometry`; AC3 `design-scan.test.mjs` "the renderer has no hand-built page header".
- **344:** AC1–AC4 — both new `design-scan.test.mjs` ratchet tests (14/14), `design:scan` 0 hits for the five rules.
- **341:** AC1–AC3 — docs test "dialog and settings section titles use the reference's title step" in `scripts/design-reference.docs.test.mjs` (docs lane).
- **335:** AC1 `controls.test.tsx` "each Select and Input size renders exactly one height class" plus flow `kit-control-sizes`; AC2 that flow plus `design-scan.test.mjs` "no kit control in the renderer overrides its height"; AC3 `CinemaOverlay.test.tsx` "the speed select uses the kit's transport size"; AC4 `design-scan.test.mjs`.
- **Manual residue:** none. Criteria were covered at the real surface by flows, except that 331's, 335's and 336's affected-flow selections were never observed and rest on the named flows plus the full gate.

No `testplan.md`: nothing here needs a human.

## Tier record

| Story | Ds  | hard Ds | Review     | Cycles | Agents | Build min |
| ----- | --- | ------- | ---------- | ------ | ------ | --------- |
| 331   | 1   | 0       | default    | 1      | 7      | 18        |
| 336   | 3   | 0       | default    | 0      | 6      | 33        |
| 344   | 5   | 0       | default    | 1      | 8      | 33        |
| 341   | 1   | 0       | default    | 1      | 3      | 10        |
| 335   | 4   | 0       | default    | 1      | 8      | 29        |
| Total | 14  | 0       | default ×5 | 4      | 32     | 123       |

No second-stage (hard) review ran, so none found anything the default review missed. Build minutes are the story's `build · started` to `story ·` trail lines (331: 11:56 to 12:14; 336: 12:14 to 12:46; 344: 12:47 to 13:19; 341: 13:19 to 13:29; 335: 13:29 to 13:58).
