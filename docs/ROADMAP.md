# Roadmap

## Where we stand

_As of 2026-12-03._ Phases 1–4 and 7–11 are done, and Mods milestone 5.1 is done (S31). Current: Phase 12, milestones 12.1–12.4 done (S39), 12.5 built except story 307 (S42).
S41 (stories 331, 335, 336, 341, 344, design baseline A) is on `dev` ([S41 review](sprints/done/S41/review.md)): the title bar keeps Settings and the window controls at 940 px, every screen has one page header, titles use the 18px step, off-scale type and spacing literals are tokens, and kit `Select`/`Input` have working small sizes. S39 and S40 are on `dev` as before; the engine lane (patches 0011/0012, budgets) never ran without Docker, TD-080 is paid in S42. Open stories are planned: S42–S44 milestones 12.5–12.7, S45–S46 design B and C (332–334, 337–340, 342, 343). S42 (stories 304–306, 308–310) is on `dev` ([S42 review](sprints/done/S42/review.md)): golden frames guard the picture, exports carry AAC sound with options, integrated playback has fullscreen, cinema and a HUD menu; 307 waits on an A/V test demo. Next: `/sprint S43`. Merging `dev` is the user's.
Waiting on the user: pushing the edited OpenTDM manifest to `Hantsch/q2_community_content` (story 327 reaches users only then), the S37 manual residue ([testplan](sprints/done/S37/testplan.md)), pushing `dev` and the S36 manual residue ([testplan](sprints/done/S36/testplan.md)), 234 AC3 GitHub half, the manual residue in the S28–S30, [S32](sprints/done/S32/testplan.md), [S33](sprints/done/S33/testplan.md) and [S34](sprints/done/S34/testplan.md) testplans.

## Stage

Stage: live · signals: ci, release-workflow, unit-tests, e2e-config, tag, changelog

- No core journeys named, the e2e gate protects nothing in particular — `/solution-architect` (since S39)
- Tech debt 62/10 (55 rows in [TECH-DEBT.md](TECH-DEBT.md), 30 older than three sprints, plus 7 lines below) — plan a cleanup sprint — `/roadmap plan debt` (since S39)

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
| 12 — Integrated demo player (WASM) and MP4 export                 | 4/7        | in progress |

## Current phase

Phase 12 — integrated demo player, [concept](concepts/integrated-demo-player.md); the first two increments are one sprint.

| #    | Milestone                                                                     | Status          | Sprint                            | Note                                                              |
| ---- | ----------------------------------------------------------------------------- | --------------- | --------------------------------- | ----------------------------------------------------------------- |
| 12.1 | Toolchain and spikes (281–285)                                                | done 2026-10-30 | [S38](sprints/done/S38/review.md) | Reproducible engine build; spikes settle base and determinism     |
| 12.2 | Playback in the canvas (286–291)                                              | done 2026-10-30 | [S38](sprints/done/S38/review.md) | Integrated mode plays a demo; MVD2 stays in engine mode           |
| 12.3 | One player API, sound (292–297)                                               | done 2026-12-02 | [S39](sprints/done/S39/review.md) | Both modes behind one API; integrated playback gets sound         |
| 12.4 | Video export without sound (298–303)                                          | done 2026-12-02 | [S39](sprints/done/S39/review.md) | Engine lane verified in S42                                       |
| DA   | Design baseline A: chrome, headers, type, kit sizes (331, 335, 336, 341, 344) | done 2026-12-03 | [S41](sprints/done/S41/review.md) | Title bar, page header, token cleanup; B and C follow in S45, S46 |
| 12.5 | Sound export, A/V sync, options (304–310)                                     | 6 of 7 built    | [S42](sprints/done/S42/review.md) | 307 blocked: needs an A/V test demo (TD-104)                      |
| 12.6 | Fallbacks, robustness, MVD2 spike (311–315)                                   | planned         | [S43](sprints/S43/sprint.md)      | Plus 330; spike 311 decides 319                                   |
| 12.7 | Packaging, licences, parity (316–319)                                         | planned         | [S44](sprints/S44/sprint.md)      | Plus 328 (Linux flow quarantine)                                  |

## Open / unprioritised

| Topic                                                                                                                                                                                                                      | State                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Next step                                                                          |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| [Integrated demo player and MP4 export](concepts/integrated-demo-player.md) — Q2PRO as WebAssembly in the launcher, switchable with engine mode, deterministic MP4 export                                                  | Concept drafted 2026-10-30 with story drafts 281–319 in seven increments; S38 built 281–291 (milestones 12.1–12.2); 9 open points                                                                                                                                                                                                                                                                                                                                                                                                                    | `/roadmap plan` (12.3+)                                                            |
| Mods — game directories, concept [mods.md](concepts/mods.md)                                                                                                                                                               | Milestone 5.1 (catalog, install, remove, updates, stories 188–194) done 2026-10-01 with server-browser stories 195–197 — [S31](sprints/done/S31/review.md)                                                                                                                                                                                                                                                                                                                                                                                           | 5.2 `/roadmap plan`                                                                |
| Assets — texture/model/sound packs                                                                                                                                                                                         | Not started; needs conflict detection between packs touching the same files, plus a per-pack change record (`Installation.moduleData` is the slot)                                                                                                                                                                                                                                                                                                                                                                                                   | `/roadmap plan` when prioritized                                                   |
| Two config decisions left open across the file-format rounds: the `alias cali "bind ..."` key-block-as-layer question (story 041), and bind grouping by keyboard region vs. category (story 040, decided category for now) | Never blocked anything; only relevant if a future story touches this area                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Decide when a config story next needs it                                           |
| [Codebase review 2026-10-01](reviews/2026-10-01-codebase-review.md), stories 199–231 (its [five-group suggestion](reviews/2026-10-01-codebase-review.md) is the cut)                                                       | Cut as applied: S32 = 11.1, S33 = 11.2; the S32 review's drafts [232](requirements/done/232-every-modules-handlers-are-typed-from-a-contract.md), [233](requirements/done/233-the-flow-gate-has-no-quarantined-flows-and-catches-cross-story-breakage.md), [234](requirements/done/234-release-verification-and-ci-rehearsals-run-before-a-merge-to-main.md), [235](requirements/done/235-shutdown-state-store-and-job-edge-cases-are-closed.md), [236](requirements/done/236-the-layer-and-error-key-rules-have-no-known-holes.md) await a decision | Decide on 232–236 after S33; unfixed findings live in [TECH-DEBT.md](TECH-DEBT.md) |
| Linux flow quarantine — 20 flows quarantined since S34, [story 328](requirements/328-the-linux-flow-quarantine-is-emptied.md)                                                                                              | Draft from the ageing rule (older than two sprints); Linux is advisory, so nothing blocks                                                                                                                                                                                                                                                                                                                                                                                                                                                            | `/roadmap plan` when prioritized                                                   |

## Tech debt

- Fix the ten S37 review findings (TD-060 to TD-069); the module-failure contract of story 322 has no module doc (TD-063). [S37 review](sprints/done/S37/review.md)
- Split the longest flow shard: the S36 gate's was 18.8 min, over the 15-min mark. [S36 review](sprints/done/S36/review.md)
- R1Q2 demo pause/speed via a control channel (r1q2 has `pause`/`timescale`). [S36 review](sprints/done/S36/review.md)
- `detectedVersion` is only recorded by the update/rollback path; probe a Windows version resource or console banner for the general case.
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
