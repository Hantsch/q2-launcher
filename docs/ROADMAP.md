# Roadmap

## Where we stand

_As of 2026-12-09._ Phases 1–4 and 7–11 are done, Mods 5.1 too (S31). Phase 12: 12.1–12.4, 12.6, 12.7 and design baselines A–C done; 12.5 is built except story 307 (TD-104).
Last finished: [S48](sprints/done/S48/review.md) (351–355): the release check reuses an unchanged engine, flows rebuild a release `out/`, one poll helper, no elapsed-time assertions in gate tests; gate green. Before: [S47](sprints/done/S47/review.md).
Next: [S49](sprints/S49/sprint.md) (356–368, planned): demo player, comments, POV and server browser feedback; then a release. 307 and 330 stay blocked.
Waiting on the user: merging and pushing `dev`, legal sign-off L1-L8 (317), confirming the F10 lane policy (engine lane blocks releases, 316), pushing the OpenTDM manifest (327), and the manual residue in the testplans of [S44](sprints/done/S44/testplan.md), [S43](sprints/done/S43/testplan.md), S28–S30 and S32–S37, and the GitHub half of 234 AC3.

## Stage

Stage: live · signals: ci, release-workflow, unit-tests, e2e-config, tag, changelog

- No core journeys named, the e2e gate protects nothing in particular — `/solution-architect` (since S39)
- Tech debt 73/10 (65 rows in [TECH-DEBT.md](TECH-DEBT.md), all 65 overdue, plus 8 lines below) — plan a cleanup sprint — `/roadmap plan debt` (since S39)

## Phase overview

| Phase                                                             | Milestones | Status      |
| ----------------------------------------------------------------- | ---------- | ----------- |
| 1 — Shell                                                         | 1/1        | done        |
| 2 — Config module (r1q2 settings & cvars, full lifecycle)         | 5/5        | done        |
| 3 — Home screen (news hero + dashboard)                           | 2/2        | done        |
| 4 — Install (download/update/repair)                              | 1/1        | done        |
| 5 — Mods (game directories)                                       | 1/2        | in progress |
| 6 — Assets (texture/model/sound packs)                            | 0/1        | not started |
| 7 — Release & updates (beta rollout)                              | 1/1        | done        |
| 8 — Platform parity (Linux support, Steam Play/Proton runners)    | 1/1        | done        |
| 9 — Game browser (server list, detail, watchlist, observing)      | 7/7        | done        |
| 10 — Demo browser (library, metadata, remote-controlled playback) | 10/10      | done        |
| 11 — Codebase health (reviews 2026-10-01 and 2026-10-27)          | 6/6        | done        |
| 12 — Integrated demo player (WASM) and MP4 export                 | 6/7        | in progress |

## Current phase

Phase 12 — integrated demo player, [concept](concepts/integrated-demo-player.md); the first two increments are one sprint.

| #    | Milestone                                                                          | Status          | Sprint                            | Note                                                                 |
| ---- | ---------------------------------------------------------------------------------- | --------------- | --------------------------------- | -------------------------------------------------------------------- |
| 12.1 | Toolchain and spikes (281–285)                                                     | done 2026-10-30 | [S38](sprints/done/S38/review.md) | Reproducible engine build; spikes settle base and determinism        |
| 12.2 | Playback in the canvas (286–291)                                                   | done 2026-10-30 | [S38](sprints/done/S38/review.md) | Integrated mode plays a demo; MVD2 stays in engine mode              |
| 12.3 | One player API, sound (292–297)                                                    | done 2026-12-02 | [S39](sprints/done/S39/review.md) | Both modes behind one API; integrated playback gets sound            |
| 12.4 | Video export without sound (298–303)                                               | done 2026-12-02 | [S39](sprints/done/S39/review.md) | Engine lane verified in S42                                          |
| DA   | Design baseline A: chrome, headers, type, kit sizes (331, 335, 336, 341, 344)      | done 2026-12-03 | [S41](sprints/done/S41/review.md) | Title bar, page header, token cleanup; B and C follow in S45, S46    |
| DB   | Design baseline B: screens (332, 333, 334, 337, 343)                               | done 2026-12-05 | [S45](sprints/done/S45/review.md) | Lists keep the name column, Home fits, Mods states, collection frame |
| DC   | Design baseline C: interaction polish (338, 342, 339, 340) and flow lane (348–350) | done 2026-12-09 | [S47](sprints/done/S47/review.md) | Polish in S46; flow lane 348, 349 finished in S47                    |
| 12.5 | Sound export, A/V sync, options (304–310)                                          | 6 of 7 built    | [S42](sprints/done/S42/review.md) | 307 blocked: needs an A/V test demo (TD-104)                         |
| 12.6 | Fallbacks, robustness, MVD2 spike (311–315)                                        | done 2026-12-04 | [S43](sprints/done/S43/review.md) | 311 Go for 319; 330 blocked: MashedD master has no web target        |
| FB   | Feedback 2026-12-10: demo controls, comments, POV, servers (356–368)               | planned         | [S49](sprints/S49/sprint.md)      | Thirteen stories, one sprint, ends in a release                      |
| 12.7 | Packaging, licences, parity (316–319)                                              | done 2026-12-04 | [S44](sprints/done/S44/review.md) | Plus 328 done; legal sign-off L1-L8 open                             |

## Open / unprioritised

| Topic                                                                                                                                                                                                                      | State                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Next step                                                                          |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| [Integrated demo player and MP4 export](concepts/integrated-demo-player.md) — Q2PRO as WebAssembly in the launcher, switchable with engine mode, deterministic MP4 export                                                  | Shipped in S44 (experimental): demos play inside the launcher, MVD2 included, and export as MP4 on Windows and Linux; still open: 307 (A/V test demo, TD-104) and 330 (no web target on the MashedD master)                                                                                                                                                                                                                                                                                                                                          | `/roadmap plan` for what follows                                                   |
| Mods — game directories, concept [mods.md](concepts/mods.md)                                                                                                                                                               | Milestone 5.1 (catalog, install, remove, updates, stories 188–194) done 2026-10-01 with server-browser stories 195–197 — [S31](sprints/done/S31/review.md)                                                                                                                                                                                                                                                                                                                                                                                           | 5.2 `/roadmap plan`                                                                |
| Assets — texture/model/sound packs                                                                                                                                                                                         | Not started; needs conflict detection between packs touching the same files, plus a per-pack change record (`Installation.moduleData` is the slot)                                                                                                                                                                                                                                                                                                                                                                                                   | `/roadmap plan` when prioritized                                                   |
| Two config decisions left open across the file-format rounds: the `alias cali "bind ..."` key-block-as-layer question (story 041), and bind grouping by keyboard region vs. category (story 040, decided category for now) | Never blocked anything; only relevant if a future story touches this area                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Decide when a config story next needs it                                           |
| [Codebase review 2026-10-01](reviews/2026-10-01-codebase-review.md), stories 199–231 (its [five-group suggestion](reviews/2026-10-01-codebase-review.md) is the cut)                                                       | Cut as applied: S32 = 11.1, S33 = 11.2; the S32 review's drafts [232](requirements/done/232-every-modules-handlers-are-typed-from-a-contract.md), [233](requirements/done/233-the-flow-gate-has-no-quarantined-flows-and-catches-cross-story-breakage.md), [234](requirements/done/234-release-verification-and-ci-rehearsals-run-before-a-merge-to-main.md), [235](requirements/done/235-shutdown-state-store-and-job-edge-cases-are-closed.md), [236](requirements/done/236-the-layer-and-error-key-rules-have-no-known-holes.md) await a decision | Decide on 232–236 after S33; unfixed findings live in [TECH-DEBT.md](TECH-DEBT.md) |

## Tech debt

- Fix the ten S37 review findings (TD-060 to TD-069); the module-failure contract of story 322 has no module doc (TD-063). [S37 review](sprints/done/S37/review.md)
- Split the longest flow shard: the S36 gate's was 18.8 min, over the 15-min mark. [S36 review](sprints/done/S36/review.md)
- R1Q2 demo pause/speed via a control channel (r1q2 has `pause`/`timescale`). [S36 review](sprints/done/S36/review.md)
- `detectedVersion` is only recorded by the update/rollback path; probe a Windows version resource or console banner for the general case.
- Tidy 351's loose ends: weak half-written-tmp test, untested mtime touch on a cache hit, `mkdtempSync` without cleanup in `build.test.mjs`, tmp dir left after a failed store. [S48 review](sprints/done/S48/review.md)
- Per-installation launch profiles (cvar overrides, connect-to-server, a launcher-composed `+set` safe mode: r1q2 has no `-safe`).
- Crash detection: a non-zero exit shortly after start is worth surfacing.
- Upstream the tech-debt ageing rule (docs/README.md, `.claude/ai-scrum.md` Notes) into the ai-scrum plugin — for the user. [story 229]

## History

| Milestone                                                                                     | Sprint(s)                         | Done       |
| --------------------------------------------------------------------------------------------- | --------------------------------- | ---------- |
| Shell                                                                                         | pre-sprint                        | done       |
| Config — r1q2 settings and cvars                                                              | S01–S06                           | 2026-08-22 |
| Config, round two — the file becomes the config                                               | S07–S10                           | 2026-09-04 |
| Config, round three — the editor reflects the file                                            | S11–S13                           | 2026-09-06 |
| Config, round three — live-acceptance findings                                                | S14                               | 2026-09-07 |
| Identity, icons and the first profile                                                         | S15                               | 2026-09-07 |
| Install, first slice — bootstrap to a playable Q2PRO demo                                     | S16                               | 2026-09-08 |
| Install — real-run gaps: allowlist, failed-install persistence, failure cause                 | S17                               | 2026-09-09 |
| Home screen — news hero                                                                       | S18                               | 2026-09-11 |
| Home screen — dashboard                                                                       | S18                               | 2026-09-11 |
| Install — retail import, demo upgrade                                                         | S19                               | 2026-09-11 |
| Install — write-guard, engine update/rollback, repair, removal from disk                      | S20                               | 2026-09-12 |
| Release & updates — changelog-driven releases, daily update check, user-chosen update         | S21                               | 2026-09-13 |
| Platform parity — Linux support, Steam Play/Proton runner selection                           | ad hoc (100, 101, 103–105)        | 2026-09-24 |
| Game browser — server list, detail, join/spectate/address book, experimental gate & watchlist | S22–S25                           | 2026-09-26 |
| Demo browser — parsing, discovery & index, sidecar                                            | S26                               | 2026-09-28 |
| Demo browser — list, detail, edit & file actions                                              | S27                               | 2026-09-29 |
| Demo browser — playback, timeline & binds, auto-record                                        | S28                               | 2026-09-29 |
| Demo browser — demo plays in the launcher (stage)                                             | S29                               | 2026-09-29 |
| Demo browser — polish                                                                         | S30                               | 2026-09-30 |
| Codebase health — a green gate, safe foundations, one module bus                              | [S32](sprints/done/S32/review.md) | 2026-10-02 |
| Codebase health — config module and renderer on shared layers, docs as built                  | [S33](sprints/done/S33/review.md) | 2026-10-03 |
| Codebase health — drafts closed, demo/install/server user stories                             | [S34](sprints/done/S34/review.md) | 2026-10-06 |
| Codebase health — user feedback 2026-10-26: launch, config safety, browsing                   | [S35](sprints/done/S35/review.md) | 2026-10-27 |
| Codebase health — tests review: blocking lanes, cheaper gate                                  | [S36](sprints/done/S36/review.md) | 2026-10-29 |
| Codebase health — PR and release path, overdue tech debt                                      | [S37](sprints/done/S37/review.md) | 2026-10-30 |
