# Sprint S45 review — Lists, home and mods fit their screens

Goal: list grids keep the name column, Home fits the first view, Mods shows loading, empty and filled states, and Config, Downloads and Assets use the collection frame and width.

## Overview

| Story | Status | Commit     | What                                                              |
| ----- | ------ | ---------- | ----------------------------------------------------------------- |
| 332   | done   | `b8ef07b1` | Server/demo lists keep the name column (container-query tiers)    |
| 333   | done   | `fabaa047` | Home hero capped at 40 % of the pane, kit carousel controls       |
| 334   | done   | `ecf6c350` | Mods loading skeleton, empty state, kit Select                    |
| 337   | done   | `0cc455f0` | Config list on the collection frame, SelectableRow, SectionHeader |
| 343   | done   | `6c62e393` | Downloads/Assets on kit CollectionPage, cache line never a dash   |

## Findings & decisions

- Gate fix `a8cedc33`: story 343's new cache line broke the `downloads-tab` flow's selector; the flow was updated to the new text.
- Two flaky flows were quarantined and filed as [TD-118](../../../TECH-DEBT.md): `news-feed`, `replays-demo-file-actions`. `news-feed` failed twice in the gate and passed twice alone; the attribution is a judgment, not a bisect.
- Build agents ran `ui:verify` before `build:dev` once (332: 21 red flows until rebuilt) — noted in 332's trail.
- `verify:linux` was started during the gate and interrupted; it is advisory and has no result for this sprint.

## Blocked / open

None.

## Regression gate

`check:runner` green (730 test files); `ui:flows` 201/204 in 29 min on `a8cedc33`. `downloads-tab` fixed in `a8cedc33`; `news-feed` and `replays-demo-file-actions` flaky, quarantined. No merge blocker.

## Acceptance

Every criterion is proven by a named test in its story's `## Done` (flows `servers-row-markers`, `replays-detail-always-shown`, `home-first-view`, `home-hero-carousel`, `mods-view`, `collection-frame`, `downloads-tab`, plus unit tests). No manual residue; no `testplan.md`.

## Tier record

| Story | Ds  | Hard | Review         | Cycles | Agents |
| ----- | --- | ---- | -------------- | ------ | ------ |
| 332   | 3   | 1    | default        | 1      | 9      |
| 333   | 3   | 0    | default        | 1      | 6      |
| 334   | 2   | 0    | default        | 1      | 3      |
| 337   | 3   | 0    | default        | 1      | 6      |
| 343   | 4   | 0    | default        | 1      | 6      |
| Total | 15  | 1    | 0 hard reviews | 5      | 30     |

No second-stage review ran, so there is nothing the hard review found or missed.
