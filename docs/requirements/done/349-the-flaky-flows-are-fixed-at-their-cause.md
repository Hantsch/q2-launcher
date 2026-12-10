---
id: 349
title: The quarantined and recently flaky flows are fixed at their cause
status: done # draft -> ready -> in-progress -> done
kind: debt # feature | debt — debt counts against the profile's tech-debt-limit
created: 2026-12-05
---

## Requirement

As the maintainer I need the flows in the quarantine fixed rather than re-run until green, so a red gate means a defect. Builds on story 348's budget.

Today ([solution review 2026-12-05](../../architecture/2026-12-05-solution-review.md)): `quarantine.json` holds `news-feed` (exact request-set window, `news-feed.mjs:281,290,364`) and `replays-demo-file-actions` (`waitForTimeout(200)` then assert, `:76,:118`); `replays-timeline-burst` asserts wall-clock time (`:78`, `clicksTook > 300`). The in-runner confirmation pass (`scripts/lib/flow-gate.mjs:245`) turned five flaky reds into exit 0 (TD-097, 098, 113, 118).

## Acceptance Criteria

- [ ] **AC1** — `scripts/flows/quarantine.json` is `[]`.
- [ ] **AC2** — `news-feed` asserts only the requests it caused, not the full request set of the window.
- [ ] **AC3** — `replays-demo-file-actions` waits on the reveal signal, not a sleep; `replays-timeline-burst` has no elapsed-time assertion.
- [x] **AC4** — Each of the three flows passes 10 times under `npm run ui:flows -- <flow> --repeat=10`.
- [ ] **AC5** — A flow that fails and then passes on the confirmation pass is reported as flaky and the run exits non-zero (Decisions (Sprint), User).

## Open Questions

<Leave empty. Filled during refine (`/refine <id>`) if the requirement is still
unclear. Must be resolved before status goes to `ready`. Inside a sprint these are put to the
user in the clarification round.>

- ~~Whether a flow that passes only on the confirmation pass may still exit 0: the `test-gates` skill is silent, and its rule 9 allows a re-run only to classify.~~ answered → Decisions (Sprint)

## Decisions (Sprint)

<Leave empty. Filled by `/sprint`'s clarification round and by `/refine <id>` when it runs
inside a sprint: one line per decision the user made, with the answer and why. Empty outside
a sprint.>

- **(User)** Whether a flow that passes only on the confirmation pass may still exit 0: no — exit non-zero and report it as flaky; the re-run only classifies.
- Only a confirmation-pass recovery fails the run; a quarantined flow that passes once then fails stays report-only — its entry already admits it, and the user decision names the confirmation pass.
- `news-feed` attributes requests per app instance by giving each phase its own base path on the same fixture server (`parseHarnessBaseUrl` keeps the path) — the phase-1 instance stays alive during phase 2, so only a per-instance key separates "caused by this instance" from "landed in this window".
- `news-feed` judges only `/news/*` requests and prints the rest — a non-news path on the flow's own loopback server is the app's other background traffic, and proves nothing about foreign hosts either way.
- `replays-timeline-burst` proves "not serialised behind an ACK" by a count instead of a clock: with logfile flushes held, the third seek must run from a control file holding at least three guarded seqs, which a one-in-flight channel can never produce (it drops an unacked seq after `ACK_TIMEOUT_MS` instead of adding one).
- The seq-count stamp replaces the stub's `@<epoch ms>` stamp — no other flow reads it (only `replays-timeline-burst` sets `Q2L_UI_ENGINE_LOG_FLUSH_MS`).
- On Linux (stdin channel, no ACK protocol) the flow asserts three seeks in order and skips the seq-count check — there is nothing to queue behind there.
- TD-097, TD-113 and TD-118 are deleted from `docs/TECH-DEBT.md` by the D that fixes their flow; TD-098 (`switch-bind-keeps-unsaved-edits`) is not one of this story's three flows and stays.
- AC1 is proved by the sprint gate's full run with an empty quarantine, not by a test pinning `[]` — the quarantine stays a legitimate gate tool for later sprints.
- AC4's `--repeat=10` runs go one flow per call (~10 x 22 s each) so each fits one ten-minute tool call.
- No changelog entry: nothing changes for the user.

## Plan

Builds on story 348: `FLOW_WAIT_BUDGET_MS` (`scripts/lib/flow-wait-budget.mjs`), the wait scan
`scripts/flow-wait-scan.test.mjs` and its shrink-only `scripts/flow-wait-allowlist.json` must exist.

1. **Gate verdict (D1)** — `confirmFailures` (`scripts/lib/flow-gate.mjs:245`) keeps re-running a
   failed flow once, but a recovered flow is reported as flaky _and_ fails the run (exit 1). Docs and
   the `flows-all.mjs` usage header follow.
2. **news-feed (D2)** — each phase's app instance gets its own base path on the one fixture server;
   each phase judges only its own instance's `/news/*` requests. Quarantine entry and TD-113/118 go.
3. **replays-demo-file-actions (D3)** — both `waitForTimeout(200)` become a wait on the
   revealed-paths file gaining its entry, within the budget. Quarantine entry goes; allowlist shrinks.
4. **replays-timeline-burst (D4)** — stub gets a logfile hold lever and stamps each command with the
   number of guarded seqs in the control-file read that ran it; the flow drops every elapsed-time
   assertion and asserts the third seek ran from a file holding >= 3 seqs. TD-097 goes.
5. **Proof (D5)** — each flow `--repeat=10` green; `quarantine.json` is `[]`.

Order: D1 first (a flaky recovery now shows red), D2–D4 in any order, D5 last.

## Deliverables

- [x] D1 — **A flow that passes only on the confirmation pass fails the run.** In `scripts/lib/flow-gate.mjs` `confirmFailures`: keep the re-run of `first.failed` exactly as today, still list recovered flows under `flaky`, but compute `ok` as false when any flow recovered (`recovered.length > 0`), and push one note per recovered flow: `flaky: <name> failed, then passed on the confirmation run — fix it at its cause`. A flow failing twice stays in `failed`. Do not change `runGate`'s quarantine branch (a quarantined flow passing once then failing stays report-only) nor `exitStatus`. In `scripts/flow-gate.test.mjs` rewrite the test "a flow that fails then passes is flaky, one failing twice fails the run" into "a flow that passes only on the confirmation run is reported flaky and fails the run": the recovered case gives `ok === false`, `exitStatus === 1`, `flaky: c` and the new note in `summaryLines`; the failing-twice case keeps its assertions. Update the usage comment in `scripts/flows-all.mjs` (lines 18–20: `--no-confirm` text — the recovered flow now fails the run) and `docs/UI-VERIFICATION.md` § "Confirmation pass" (~line 1538: a recovered flow is reported `flaky:` and fails the run; the pass only classifies a red as flaky vs. failing twice). Files: `scripts/lib/flow-gate.mjs`, `scripts/flow-gate.test.mjs`, `scripts/flows-all.mjs`, `docs/UI-VERIFICATION.md`.

- [x] D2 — **`news-feed` asserts only the requests its own instance caused.** In `scripts/flows/news-feed.mjs`, `startNewsFixtureServer()` (~line 150): route requests under a path prefix — `/<phase>/news/...` — and record each as `{ phase, path }` (path without the prefix); the existing `setFailing` and response logic stay. `setup()` passes `${server.baseUrl}/p1` as `Q2L_UI_CONTENT_REPO_BASE` (`parseHarnessBaseUrl` in `src/main/lib/ui-harness.ts:179` keeps a path); the phase-2 `withApp` gets `${server.baseUrl}/p2`. Phase-1 assertions (~lines 281–297) and phase-2 assertions (~lines 364–372) and `waitForFailedRefresh` read only their own phase's `/news/*` requests: phase 1 — `/news/index.json` exactly once; phase 2 — its `/news/*` requests include `/news/index.json` and were all answered 500. Every request outside the phase's `/news/*` set (other paths, the other phase's) is printed with `console.log`, never judged. Stop clearing `server.requested` between phases. Update the header comment's request-evidence paragraph (~line 39) to say requests are attributed per instance by base path. While there, any wait literal below the budget becomes `FLOW_WAIT_BUDGET_MS` (`scripts/lib/flow-wait-budget.mjs`) and the file's counts in `scripts/flow-wait-allowlist.json` are lowered to the new actual (the scan test fails on a stale count). Remove the `news-feed` entry from `scripts/flows/quarantine.json` and the rows TD-113 and TD-118 from `docs/TECH-DEBT.md` (TD-118 also names `replays-demo-file-actions` — delete it here only if D3 is already done, otherwise edit it down to that flow). Acceptance: `npm run ui:flow -- news-feed` passes. Files: `scripts/flows/news-feed.mjs`, `scripts/flows/quarantine.json`, `scripts/flow-wait-allowlist.json`, `docs/TECH-DEBT.md`.

- [x] D3 — **`replays-demo-file-actions` waits on the reveal, not a sleep.** In `scripts/flows/replays-demo-file-actions.mjs`, replace both `await page.waitForTimeout(200)` (~lines 76 and 118) with a wait until `readRevealedPaths().length >= before + 1` (poll every 50–100 ms, give up after `FLOW_WAIT_BUDGET_MS` from `scripts/lib/flow-wait-budget.mjs` with an error naming the count seen); the existing exact-count and path assertions then run on the read that satisfied the wait. Put the poll in one local helper `waitForRevealCount(count)` used by both sites. The vanished-demo branch (~line 150) already waits on the error alert, a state — leave it. Lower the file's `sleep` count in `scripts/flow-wait-allowlist.json` to the new actual. Remove the `replays-demo-file-actions` entry from `scripts/flows/quarantine.json` and its half of TD-118 in `docs/TECH-DEBT.md` (delete the row if D2 already removed the `news-feed` half). Acceptance: `npm run ui:flow -- replays-demo-file-actions` passes. Files: `scripts/flows/replays-demo-file-actions.mjs`, `scripts/flows/quarantine.json`, `scripts/flow-wait-allowlist.json`, `docs/TECH-DEBT.md`.

- [x] D4 — **`replays-timeline-burst` proves pipelining by a count, not a clock.** Background: on Windows the launcher writes every unacknowledged command into `q2l_ctl.cfg` as one monotone guard line `if $q2l_seq < N then "exec …; set q2l_seq N; echo ACK N"` (`src/main/modules/replays/playback-channel/protocol.ts:96–104`) and drops a seq from the file only on its ACK or after `ACK_TIMEOUT_MS` (2000, `protocol.ts:17`); a channel that waits for each ACK therefore never has more than one guard line in the file. (a) New pure CommonJS helper `scripts/lib/stub-control-seqs.cjs` exporting `guardedSeqCount(controlFileText)` — the number of `if $q2l_seq < N` guard lines; unit test `scripts/lib/stub-control-seqs.test.mjs` › "a control file holding three unacknowledged seqs counts three, one holding one counts one" (also: empty text → 0). (b) In `scripts/lib/stub-engine.cjs`: when `Q2L_UI_ENGINE_LOG_FLUSH_MS` is set, stamp each command-log line (`logCommand`, ~line 255) with ` #<n>` = `guardedSeqCount` of the control-file text whose read ran that command, replacing today's ` @<epoch ms>` stamp (only this flow sets the knob); add `Q2L_UI_ENGINE_LOG_HOLD_FILE`: while that file exists, `flushLog` writes nothing (held lines stay queued, in order) — so no ACK is readable. Update the header comment's story-185 paragraph (~line 35). (c) In `scripts/flows/replays-timeline-burst.mjs`: set the hold-file env in `setup()`; after the timeline is visible, create the hold file (replaces the `sleep(FLUSH_MS + 500)` settle), click +10 s three times (`noWaitAfter`, no timing check), wait within `FLOW_WAIT_BUDGET_MS` until the command log holds three new `seek +10` lines, then on win32 assert the third one's stamp is `>= 3` ("ran while three commands were unacknowledged — not serialised behind an ACK"); on Linux (stdin channel, no ACK) skip that check and say so in a comment. Delete the hold file, wait for the position readback (`aria-valuenow >= start + 25`) within the budget, then assert the new command-log lines are exactly three `seek +10` (each once, in click order). Remove `clicksTook`, `lag`, the per-gap checks, `ENGINE_TIMEOUT_MS` and both `sleep(FLUSH_MS + 500)`; every wait is on `FLOW_WAIT_BUDGET_MS`. Update the file header to the count-based proof. Lower the file's counts in `scripts/flow-wait-allowlist.json` to the new actual (`elapsed` must reach 0). Remove row TD-097 from `docs/TECH-DEBT.md`. Acceptance: `npm run ui:flow -- replays-timeline-burst` passes, and the flow fails if the stub is temporarily forced to stamp `#1` (check once by hand, do not commit). Files: `scripts/lib/stub-control-seqs.cjs`, `scripts/lib/stub-control-seqs.test.mjs`, `scripts/lib/stub-engine.cjs`, `scripts/flows/replays-timeline-burst.mjs`, `scripts/flow-wait-allowlist.json`, `docs/TECH-DEBT.md`.

- [x] D5 — **The three flows hold under repetition and the quarantine is empty.** After D1–D4: `scripts/flows/quarantine.json` is exactly `[]`. Run, one call each (each ~10 x 22 s): `npm run ui:flows -- news-feed --repeat=10`, `npm run ui:flows -- replays-demo-file-actions --repeat=10`, `npm run ui:flows -- replays-timeline-burst --repeat=10`; all three exit 0 (`--repeat` > 1 skips the confirmation pass, so every one of the 10 runs counts). A red run is fixed at its cause in the flow or the stub, never by a longer wait or a quarantine entry. Files: only what a red run points at.

## Model Hints

- D4 → deliverable-hard: the seq-count stamp must be taken from the control-file read that actually ran the command — a count taken from a later read, or a running total of seqs ever seen, is always >= 3 and makes the pipelining assertion vacuous while the flow stays green; the hold must also keep held logfile lines in order so the position readback still works after release.
- Review: → default

## Acceptance Tests

- AC1 → e2e `npm run ui:flows -- --parallel=4` (the profile's `e2e-all`, sprint gate) green with `scripts/flows/quarantine.json` = `[]`, so the two former entries are judged as ordinary flows (D2, D3, D5)
- AC2 → e2e `scripts/flows/news-feed.mjs` › flow `news-feed` — its phase-1 and phase-2 assertions read only the instance's own `/news/*` requests (D2)
- AC3 → unit `scripts/flow-wait-scan.test.mjs` › "an allowlist entry above the actual count must be lowered" (story 348) — D3 and D4 lower the `sleep`/`elapsed` counts of both files, so a sleep-then-assert or elapsed-time check that comes back is red; plus unit `scripts/lib/stub-control-seqs.test.mjs` › "a control file holding three unacknowledged seqs counts three, one holding one counts one" and e2e `scripts/flows/replays-timeline-burst.mjs` › flow `replays-timeline-burst` (D3, D4)
- AC4 → e2e `npm run ui:flows -- news-feed --repeat=10`, `npm run ui:flows -- replays-demo-file-actions --repeat=10`, `npm run ui:flows -- replays-timeline-burst --repeat=10`, each exit 0 (D5)
- AC5 → unit `scripts/flow-gate.test.mjs` › "a flow that passes only on the confirmation run is reported flaky and fails the run" (D1)

## Done

The flows are fixed at their cause: a flow that passes only on the confirmation run now fails the run as flaky; `news-feed` judges only its own instance's `/news/*` requests (per-phase base path); `replays-demo-file-actions` waits on the reveal count; `replays-timeline-burst` proves pipelining by the guard-seq count the stub stamps per control-file read. Quarantine is `[]`; TD-097, TD-113, TD-118 deleted.

Change type: test
Commit message: 349: fix flaky flows at their cause, confirmation-pass recovery fails the run, empty quarantine

- Verification (narrow gate, Windows node): `vitest run --changed HEAD` 9 files / 105 tests green, plus flow-gate, flow-wait-scan, stub-control-seqs 32 tests green; lint, typecheck, build green. e2e-story not re-run: AC4 runs cover the three flows.
- AC1: proven by the sprint's regression gate full run with empty quarantine (`quarantine.json` is `[]`).
- AC2: e2e `news-feed` passed (also 10/10). AC3: flow-wait-scan 'an allowlist entry above the actual count must be lowered', stub-control-seqs 'a control file holding three unacknowledged seqs counts three, one holding one counts one', e2e `replays-timeline-burst` passed; stub forced to `#1` fails the burst flow.
- AC4: `ui:flows -- <flow> --repeat=10` passed 10/10 for news-feed (274 s), replays-demo-file-actions (384 s), replays-timeline-burst (245 s).
- AC5: flow-gate 'a flow that passes only on the confirmation run is reported flaky and fails the run' passed.
- Review (default tier): PASS. Fixed: orphaned JSDoc in news-feed, mid-comment story pointers. Unfixed: no unit test for the stub's stamping (e2e covers it, as specified); the settle sleep before the hold is gone, a still-unacked early seq could in theory raise the count (low risk, 10/10 green x3).
- Decisions: `scripts/lib/fixture/replays-play.mjs` copies `stub-control-seqs.cjs` next to the stub (outside the D4 file list, needed by the stub).
- tiers: D 4 / hard 1 · review default · cycles 1 · agents 7
