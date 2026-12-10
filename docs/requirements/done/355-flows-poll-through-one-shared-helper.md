---
id: 355
title: Flows poll through one shared helper
status: done # draft -> ready -> in-progress -> done
kind: debt # feature | debt — debt counts against the profile's tech-debt-limit
created: 2026-12-09
---

## Requirement

As the maintainer I need flows to poll through one helper that runs on the central wait budget, so a flow cannot get under the duplication guard by renaming its copy.

Today ([solution review 2026-12-09](../../architecture/2026-12-09-solution-review.md)): `91b8788a` renamed a fourth `waitUntil` copy to `waitForSeqs` (`scripts/flows/replays-timeline-burst.mjs:53-58`) to get under the limit of 3 in `scripts/lib/flow-helper-duplication.mjs:3,80-82`; copies live in `about-release-notes`, `mod-update`, `mods-remove`, `replays-timeline-burst`.

## Acceptance Criteria

- [x] **AC1** — `scripts/lib/flow-common.mjs` exports one poll helper whose deadline is `FLOW_WAIT_BUDGET_MS` (a caller may pass a longer named product timeout such as `JOB_TIMEOUT_MS`, never a shorter one); a unit test proves it gives up after the budget with the caller's description.
- [x] **AC2** — The four flows use it: a search for `Date.now() + TIMEOUT_MS` deadline loops in `scripts/flows/` returns nothing for them, and their allowlist entries in `scripts/flow-wait-allowlist.json` are gone (they have none today, see Decisions) and they have no entry in the poll baseline of AC3.
- [x] **AC3** — The duplication guard flags a hand-rolled `while` poll loop with a `Date.now()` deadline whatever the function is called; a test with a seeded renamed copy proves it.

## Open Questions

- ~~Whether the remaining 131 allowlisted local waits are migrated here or left to the shrink-only ratchet.~~ answered → Decisions (Sprint)

## Decisions (Sprint)

- The 131 allowlisted local waits stay on the shrink-only ratchet of `flow-wait-allowlist.json`: they are literal/sleep/elapsed waits in 58 flows, a different defect than duplicated poll loops, and the review commissioned `/test-review` to look at them.
- The guard counts every deadline poll loop in a flow file (`while`, `do`, counting `for (;;)`; module-level helper or inline), not only `while` in a named helper: 24 of today's 57 poll helpers are `for (;;)`, so a `while`-only or helper-only guard is sidestepped by the next rewrite exactly like the rename was.
- The 55 poll loops in the other ~44 flows are pinned per file in a new shrink-only baseline `scripts/flow-poll-allowlist.json`, not migrated here: migrating 46 flows is a sprint of its own, and the ratchet stops any new copy today.
- The helper takes an optional `timeoutMs` that defaults to `FLOW_WAIT_BUDGET_MS`: `mod-update`/`mods-remove` wait on a mod job bounded by `JOB_TIMEOUT_MS` (60 s) and `about-release-notes` on the 20 s product update check (`CHECK_TIMEOUT_MS`), which the 15 s budget would cut short; a literal below the budget is already rejected by `flow-wait-scan`.
- The helper throws on timeout (never returns `false`): AC1 asks it to give up with the caller's description, and the two `check(..., done)` sites in `mod-update`/`mods-remove` fail the flow either way.
- The description may be a string or a (possibly async) function: `replays-timeline-burst` reports state read at failure time (`await describe()`).
- AC2's `flow-wait-allowlist.json` clause is already true — none of the four files has an entry, because a deadline built from a named constant is not a literal wait — so AC2 is proven by the new poll baseline instead.
- `nextLaunchLine` and the other `scripts/lib/` loops are not migrated: the guard scans `scripts/flows/` only, and the story names the four flows.

## Plan

1. **Helper (D1).** Add `pollUntil(predicate, description, { timeoutMs = FLOW_WAIT_BUDGET_MS, intervalMs = 100 } = {})` to `scripts/lib/flow-common.mjs` (it already imports the budget and `sleep`). Resolves when `await predicate()` is truthy; once `Date.now()` passes the deadline it throws `Error("timed out after <timeoutMs> ms waiting for: <description>")`, `description` evaluated (and awaited) only then if it is a function. Unit test with fake timers.
2. **Migrate (D2).** Replace the local loops in `about-release-notes` (`waitUntil`), `mod-update` (`waitUntil`), `mods-remove` (`waitUntil`), `replays-timeline-burst` (`waitForSeqs`) with `pollUntil`; delete the local helpers. Flow behaviour unchanged.
3. **Guard (D3).** Extend `scripts/lib/flow-helper-duplication.mjs` with `findPollLoops(files)` → `[{file, line}]` for every poll loop (`while`/`do`/`for (;;)`) whose head or body compares `Date.now()` against a deadline, wherever it sits and whatever it is called. `scripts/flow-helper-duplication.test.mjs` compares per-file counts with the new shrink-only `scripts/flow-poll-allowlist.json` (above = new copy, names file:line and `pollUntil`; below = stale entry, lower it) and carries seeded tests. Baseline generated after D2, so the four flows have no entry. Update the wait paragraph in `docs/UI-VERIFICATION.md`.

Order D1 → D2 → D3 (the baseline must be cut after the migration).

## Deliverables

- [x] D1 — **`pollUntil` in `scripts/lib/flow-common.mjs`** plus its unit test in a new `scripts/flow-common.test.mjs`. Signature `export async function pollUntil(predicate, description, { timeoutMs = FLOW_WAIT_BUDGET_MS, intervalMs = 100 } = {})`: loop `await predicate()`; truthy → return; else if `Date.now() >= deadline` (deadline = start + `timeoutMs`) throws an `Error` whose message is "timed out after <timeoutMs> ms waiting for: <text>", where <text> is `description` or, if it is a function, `await description()` evaluated only at failure; else `await sleep(intervalMs)` (the module's existing `sleep`). JSDoc: default is the one flow wait budget; pass only a longer named product timeout. Tests (vitest `vi.useFakeTimers()`, no real waiting, no wall-clock assertion): "pollUntil resolves as soon as the predicate holds"; "pollUntil gives up after the flow wait budget with the caller's description" (predicate always false; advance timers by `FLOW_WAIT_BUDGET_MS`; rejects with a message containing the description and the budget; not rejected one interval before the budget); "a function description is read only when the poll gives up". Mirror the test-file style of `scripts/flow-helper-duplication.test.mjs`.
- [x] D2 — **The four flows poll through `pollUntil`**: `scripts/flows/about-release-notes.mjs` (drop `waitUntil` and `POLL_INTERVAL_MS` if unused; calls keep `CHECK_TIMEOUT_MS` as `{ timeoutMs: CHECK_TIMEOUT_MS }`), `scripts/flows/mod-update.mjs` and `scripts/flows/mods-remove.mjs` (drop `waitUntil`; `const done = await waitUntil(fn, JOB_TIMEOUT_MS)` + later `check(label, done …)` becomes `await pollUntil(fn, label, { timeoutMs: JOB_TIMEOUT_MS })`, keeping any other condition of the `check`), `scripts/flows/replays-timeline-burst.mjs` (drop `waitForSeqs`; pass its `describe` function as the description; keep the `replays-timeline-burst:` prefix in that text). Import from `../lib/flow-common.mjs`. Acceptance: none of the four files contains `Date.now()`; each flow passes under `e2e-story`; `npx vitest run scripts/flow-helper-duplication.test.mjs scripts/flow-wait-scan.test.mjs` stays green (lower an allowlist count if the scan reports one stale).
- [x] D3 — **The guard catches any hand-rolled deadline poll loop.** In `scripts/lib/flow-helper-duplication.mjs` add `export function findPollLoops(files)` (`files` = `{name: source}`, returns `[{file, line}]` sorted): a poll loop is a `while (…)`, `do {` or counting `for (…;…;…)` loop (`for…of`/`for…in` never) whose head or brace-delimited body contains `Date.now()` compared (`<`, `<=`, `>`, `>=`) against anything — whether it sits in a module-level helper of any name, an arrow binding, or inline in the default export. Regex/line-based with naive brace counting, like `scripts/lib/flow-wait-scan.mjs` (`POLL_LOOP_HEAD`, `inPollLoopBody` there show the shape; export and reuse `POLL_LOOP_HEAD` rather than a third copy of that regex). Add `export function comparePollLoops(loops, allowlist)` → problems: count above the file's entry = "`<file>` has n hand-rolled poll loop(s), the allowlist allows m: <file:line…> — use pollUntil from scripts/lib/flow-common.mjs"; below = "lower its entry in scripts/flow-poll-allowlist.json". New `scripts/flow-poll-allowlist.json` = `{ "<flow file>.mjs": n }`, keys sorted, generated from `findPollLoops` over `scripts/flows/*.mjs` after D2 (must contain none of the four D2 flows). In `scripts/flow-helper-duplication.test.mjs` add: "no flow adds a hand-rolled poll loop beyond the allowlist" (real flows vs JSON); "the guard flags a renamed while poll loop" (seed `async function waitForSeqs(done) { const deadline = Date.now() + TIMEOUT_MS; while (!(await done())) { if (Date.now() >= deadline) throw new Error('x'); await sleep(50) } }` in a file with no allowlist entry → one problem); "the guard flags a for (;;) and an inline poll loop" (seeded variants, plus a `for (const x of xs)` loop with `Date.now()` that is not flagged); "a file that drops a poll loop must lower its entry". Update the wait paragraph in `docs/UI-VERIFICATION.md` (~line 632): flows poll through `pollUntil`; the duplication guard pins hand-rolled deadline loops in `scripts/flow-poll-allowlist.json`, which only shrinks.

## Model Hints

- D3 → deliverable-hard: a line-based heuristic run against 46 real flows must catch renamed, `for (;;)` and inline copies (multi-line loop heads, `Date.now()` in head vs body) without counting `for…of` loops or the shared helper, and the baseline must be generated exactly — a too-narrow regex passes the seeded test yet leaves the next sidestep open.
- Review: → default

## Acceptance Tests

- AC1 → unit `scripts/flow-common.test.mjs` › "pollUntil gives up after the flow wait budget with the caller's description" (with "pollUntil resolves as soon as the predicate holds" for the default-budget path)
- AC2 → unit `scripts/flow-helper-duplication.test.mjs` › "no flow adds a hand-rolled poll loop beyond the allowlist" (the four flows have no entry and no loop), plus regression e2e `scripts/flows/about-release-notes.mjs`, `scripts/flows/mod-update.mjs`, `scripts/flows/mods-remove.mjs`, `scripts/flows/replays-timeline-burst.mjs` (flows `about-release-notes`, `mod-update`, `mods-remove`, `replays-timeline-burst`) still pass
- AC3 → unit `scripts/flow-helper-duplication.test.mjs` › "the guard flags a renamed while poll loop" (with "the guard flags a for (;;) and an inline poll loop")

## Done

`pollUntil` in `scripts/lib/flow-common.mjs` is the one flow poll helper (default deadline `FLOW_WAIT_BUDGET_MS`, throws with the caller's description). The four flows use it and their local copies are gone. `findPollLoops`/`comparePollLoops` in the duplication guard flag any deadline poll loop (`while`, `do`, counting `for`, any name, inline or helper) against the shrink-only `scripts/flow-poll-allowlist.json` (77 loops in 51 flows).

Change type: test
Commit message: 355: flows poll through pollUntil; duplication guard flags any hand-rolled deadline poll loop
Verification: narrow gate green via Windows: build, lint, typecheck, `vitest run --changed HEAD` (8 files, 72 tests), `ui:flow` about-release-notes, mod-update, mods-remove, replays-timeline-burst (OK; mod-update re-run after fixes). AC1 -> flow-common.test.mjs (give-up test + resolve test); AC2 -> "no flow adds a hand-rolled poll loop beyond the allowlist" + the four flows; AC3 -> "the guard flags a renamed while poll loop" + "for (;;) and an inline poll loop". Review 1 (default): UNCLEAR leaning PASS; findings fixed (mod-update 10 s literal below budget removed, `for` head regex widened for `Date.now()` in the init clause, AC1 test name aligned, seeded allowlist in the lower-entry test); fix checked with vitest, oxlint and `ui:flow -- mod-update`.

Decisions:

- Poll interval of migrated flows is the helper default 100 ms (was 200/50 ms); timeouts now throw instead of feeding a `check`, as the story's Decisions accept.
- The guard also catches the elapsed form (`Date.now() - t0 >= n`), `performance.now()` and a `const now = Date.now()` alias in a loop.
- Known gaps, not covered: attempt-counting loops without a clock (bootstrap-* flows), clock checks hidden in a helper call, recursive setTimeout polling.
- No CHANGELOG entry: nothing user-visible.

tiers: D 3 / hard 1 · review default · cycles 1 · agents 7
