---
id: 348
title: The flow lane has one wait budget and a guard that keeps local ones out
status: done
kind: debt # feature | debt — debt counts against the profile's tech-debt-limit
created: 2026-12-05
---

## Requirement

As the maintainer I need the e2e flows to wait on one central, generous budget, so a flow run under four parallel Electron instances fails only for a defect (class: load).

Today ([solution review 2026-12-05](../../architecture/2026-12-05-solution-review.md)): 162 of 204 flows set their own wait under 10 s (146 declare `const TIMEOUT_MS = 8_000`); `grep setDefaultTimeout scripts src` finds nothing, so explicit timeouts win everywhere. 55 flows hand-roll `Date.now()+literal` polls and 81 use `sleep(` or `waitForTimeout`; the sleep ratchet matches only `waitForTimeout` (`repo-hygiene.test.mjs:270`). The unit lane got its budget in story 347 (`src/test-support/wait-budget.ts:9`); the flow lane did not. Five flows went flaky across S40–S45.

## Acceptance Criteria

- [x] **AC1** — `scripts/lib` exports one `FLOW_WAIT_BUDGET_MS` (at least 10 s) and `withApp` sets it as the page default.
- [x] **AC2** — A scan test fails on a flow-local wait literal below the budget, on `sleep(` or `waitForTimeout` directly before an assertion, and on `Date.now() -` compared with a number; it starts as a shrink-only allowlist and a seeded violation turns it red.
- [x] **AC3** — `grep -lE "const TIMEOUT_MS *= *8_?000" scripts/flows` returns nothing.
- [x] **AC4** — `npm run ui:flows -- --parallel=4` is green with no new quarantine entry.

## Open Questions

None.

## Decisions (Sprint)

- Budget value: `FLOW_WAIT_BUDGET_MS = 15_000` — four parallel Electrons run at ~3x serial throughput, so a step that takes ~5 s idle needs ~15 s, and 15 s is already the most common explicit flow wait (64 sites), which stays legal.
- Home: a new import-free `scripts/lib/flow-wait-budget.mjs`, mirroring `src/test-support/wait-budget.ts`, so the harness, flows and the scan test read one constant without loading Playwright.
- `withApp` sets the budget on `app.context()` (every window, including second windows from `waitForWindow`) and on the first `page`, because AC1 names the page and the context covers windows opened later.
- AC3 migration keeps each flow's `TIMEOUT_MS` name and sets it to `FLOW_WAIT_BUDGET_MS` (import + one line), not deleting every `{ timeout: TIMEOUT_MS }` option — two lines per file keep a ~150-file diff reviewable and change no call site.
- The same mechanical swap covers the other generic 8 s UI waits (`CLICK_TIMEOUT_MS = 8_000`, `RUNNER_REFRESH_TIMEOUT_MS = 8_000`, the `TIMEOUT_MS = 8_000` exports in `scripts/lib/mods-install-flow.mjs` / `replays-copy-in.mjs`, `openLibraryAddEntry`'s `timeout = 8_000` default), since they are the exact load class the review names; every other below-budget wait goes into the allowlist instead of being judged site by site here.
- The migration D is one deliverable despite touching ~155 files, because it is one scripted text substitution with no per-file judgement; splitting it alphabetically adds turns without adding reviewability.
- "Wait literal" means a Playwright `timeout: <n>` option, a `const <…TIMEOUT…> = <n>`, a `timeout`/`timeoutMs = <n>` parameter default and `Date.now() + <n>`; an object property `timeoutMs: <n>` is not a wait (it is fixture config such as the servers scan settings) and is not scanned.
- "Directly before an assertion" means a `sleep(`/`waitForTimeout(` in straight-line code (its next code line is not a closing `}`, so a poll-loop interval is exempt) with `fail(`, `throw`, `assert`, `expect(` or `if (` in its next three code lines — that is the shape of every case the review names.
- The allowlist counts violations per file and kind, and the test fails both above (a new violation, even in a listed file) and below (a stale count) its entry, so it can only shrink; a file-level list would let new violations into listed files.
- The existing `waitForTimeout` ratchet in `scripts/repo-hygiene.test.mjs` stays untouched: it guards a different predicate (no `waitForTimeout` at all in a new flow), and removing it is not this story's scope.
- Scan scope is `scripts/flows/**/*.mjs` plus `scripts/lib/*.mjs` (no `*.test.mjs`), the same roots as the existing ratchet, because flow helpers in `scripts/lib` carry waits too.

## Plan

1. **Budget** — new `scripts/lib/flow-wait-budget.mjs` exports `FLOW_WAIT_BUDGET_MS = 15_000`; `withApp()` (`scripts/lib/harness.mjs:575`) sets it as the default timeout on `app.context()` and `page` right after launch. Proven in `scripts/lib/harness.test.mjs` through the existing `deps` seam.
2. **Migration** — scripted swap of every `const TIMEOUT_MS = 8_000` (146 flows + 2 lib helpers) and the other generic 8 s UI-wait constants to `FLOW_WAIT_BUDGET_MS`; AC3's grep returns nothing.
3. **Scan** — pure finder `scripts/lib/flow-wait-scan.mjs` (mirrors `scripts/lib/flow-helper-duplication.mjs`: regex, no parser) reports three kinds: `literal` (wait literal < budget), `sleep` (sleep/waitForTimeout directly before an assertion), `elapsed` (`Date.now() -` compared with a number). `scripts/flow-wait-scan.test.mjs` checks the repo against a per-file/per-kind count allowlist `scripts/flow-wait-allowlist.json` (shrink-only both ways) and seeds one violation per kind into a temp tree. `docs/UI-VERIFICATION.md` "What a flow may assert" names the budget and the scan.
4. **Gate** — `npm run ui:flows -- --parallel=4` green, `scripts/flows/quarantine.json` gains no entry.

Order: D1 → D2 → D3 (the allowlist is generated after the migration, so it records the post-migration state). AC4 runs once after D3.

## Deliverables

- [x] D1 — **One flow wait budget, set by `withApp`.** Create `scripts/lib/flow-wait-budget.mjs`: no imports, a short header comment (the budget detects a hang under load, it is not a speed expectation — mirror the comment in `src/test-support/wait-budget.ts`), `export const FLOW_WAIT_BUDGET_MS = 15_000`. In `scripts/lib/harness.mjs` `withApp()`, right after `launchApp()` returns and before `resize`, call `app.context().setDefaultTimeout(FLOW_WAIT_BUDGET_MS)` and `page.setDefaultTimeout(FLOW_WAIT_BUDGET_MS)` (the context covers windows opened later via `waitForWindow`). Test in `scripts/lib/harness.test.mjs` via the existing `deps: { launch, ensureBuild }` fake (extend the fake app/page with `context().setDefaultTimeout` / `setDefaultTimeout` spies): test "withApp gives the page and its context the flow wait budget as default timeout" asserts both spies were called with `FLOW_WAIT_BUDGET_MS` and that the constant is ≥ 10_000. Files: `scripts/lib/flow-wait-budget.mjs`, `scripts/lib/harness.mjs`, `scripts/lib/harness.test.mjs`.
- [x] D2 — **Generic 8 s waits move onto the budget.** With a one-off script (not committed), in every `scripts/flows/*.mjs` and in `scripts/lib/mods-install-flow.mjs`, `scripts/lib/replays-copy-in.mjs`: replace `const TIMEOUT_MS = 8_000` / `8000` (also `export const`) with `… TIMEOUT_MS = FLOW_WAIT_BUDGET_MS`, and likewise `CLICK_TIMEOUT_MS = 8_000` and `RUNNER_REFRESH_TIMEOUT_MS = 8_000`; add `import { FLOW_WAIT_BUDGET_MS } from '../lib/flow-wait-budget.mjs'` (`'./flow-wait-budget.mjs'` inside `scripts/lib`) next to the file's other imports. Also change `openLibraryAddEntry(page, label, timeout = 8_000)` in `scripts/lib/flow-common.mjs` to default to `FLOW_WAIT_BUDGET_MS`. Change nothing else at the call sites; do not touch other literals (they are D3's allowlist). Run `npm run format` on the touched files and `npm run lint`. Acceptance: `grep -lE "const TIMEOUT_MS *= *8_?000" scripts/flows` prints nothing and `grep -rlE "(CLICK|RUNNER_REFRESH)_TIMEOUT_MS *= *8_?000" scripts` prints nothing; one quick smoke `npm run ui:flow -- open-keycap-dialog` passes. Files: ~150 `scripts/flows/*.mjs`, `scripts/lib/mods-install-flow.mjs`, `scripts/lib/replays-copy-in.mjs`, `scripts/lib/flow-common.mjs`.
- [x] D3 — **A scan keeps flow-local waits out.** New pure module `scripts/lib/flow-wait-scan.mjs` (regex-based like `scripts/lib/flow-helper-duplication.mjs`, no parser), `export function findWaitViolations(files, budgetMs)` where `files` is `{ relPath: source }`, returning `[{ file, kind, line }]` sorted. Kinds:
  - `literal` — a numeric literal (underscores allowed) below `budgetMs` in: a `timeout: <n>` option; `const <NAME containing TIMEOUT> = <n>`; a parameter default `timeout = <n>` / `timeoutMs = <n>`; `Date.now() + <n>`. An object property `timeoutMs: <n>` is fixture config, not a wait — not reported.
  - `sleep` — a `sleep(` or `waitForTimeout(` call whose next code line (skip blank and `//` lines) is not a line starting with `}`, and whose next three code lines contain `fail(`, `throw`, `assert`, `expect(` or `if (`. A sleep that ends a poll-loop body is exempt by the `}` rule.
  - `elapsed` — `Date.now() - <expr>` compared with a numeric literal or an UPPER_CASE constant on the same line, or assigned to a `const v` that is later compared (`v > 300`, `300 < v`, `>=`, `<=`, `<`, `>`) in the same file.
    New test `scripts/flow-wait-scan.test.mjs` (mirror `scripts/flow-helper-duplication.test.mjs`): reads every `.mjs` under `scripts/flows` (recursive) and `scripts/lib` (excluding `*.test.mjs`), counts violations per file and kind with `FLOW_WAIT_BUDGET_MS` from `scripts/lib/flow-wait-budget.mjs`, and compares with `scripts/flow-wait-allowlist.json` (`{ "<relPath>": { "literal": n, "sleep": n, "elapsed": n } }`, kinds with 0 omitted, generated once after D2 by running the finder — then hand-checked that `timeoutMs:` config and poll-loop sleeps are absent). Tests: "a flow wait above the allowlist turns the scan red" — actual count > allowed for any file/kind fails with file:line list; "an allowlist entry above the actual count must be lowered" — stale counts fail (shrink-only); "a seeded wait literal below the budget is reported", "a seeded sleep before an assertion is reported", "a seeded elapsed-time assertion is reported" — each a tiny source string through `findWaitViolations`, plus negatives in the same tests: a poll-loop `await sleep(100)\n  }`, a `timeoutMs: 500` config property and a `timeout: 15_000` option are not reported; "a new violation in an allowlisted file turns the scan red" — the seeded literal added to a file that already has an entry exceeds its count. Update `docs/UI-VERIFICATION.md` § "What a flow may assert" (the paragraph after the `waitForTimeout` rule): flows wait on `FLOW_WAIT_BUDGET_MS`, which `withApp` sets as the default, and `scripts/flow-wait-scan.test.mjs` rejects local waits below it, sleeps before assertions and elapsed-time assertions; its allowlist only shrinks. Files: `scripts/lib/flow-wait-scan.mjs`, `scripts/flow-wait-scan.test.mjs`, `scripts/flow-wait-allowlist.json`, `docs/UI-VERIFICATION.md`.
- [x] D4 — **The flow lane is green on the budget.** After D3, run `npm run ui:flows -- --parallel=4`; it is green with `scripts/flows/quarantine.json` unchanged (it may only lose entries, never gain one). A red flow is fixed at its cause in the flow (a wait on a state instead of a time), never by quarantining or by raising its own literal. Files: only flows a red run points at.

## Model Hints

- D3 → deliverable-hard: the three regex heuristics must catch multi-line forms (`const v = Date.now() - t` compared lines later, sleeps followed by a read then an `if`) without flagging poll-loop sleeps or `timeoutMs:` fixture config, and the per-kind count allowlist must stay shrink-only in both directions — a too-loose pattern or a file-level list silently disables the guard while every test stays green.
- Review: → default

## Acceptance Tests

- AC1 → unit `scripts/lib/harness.test.mjs` › "withApp gives the page and its context the flow wait budget as default timeout" (D1)
- AC2 → unit `scripts/flow-wait-scan.test.mjs` › "a flow wait above the allowlist turns the scan red", "an allowlist entry above the actual count must be lowered", "a seeded wait literal below the budget is reported", "a seeded sleep before an assertion is reported", "a seeded elapsed-time assertion is reported", "a new violation in an allowlisted file turns the scan red" (D3)
- AC3 → unit `scripts/flow-wait-scan.test.mjs` › "a flow wait above the allowlist turns the scan red" — the allowlist is generated after D2 with no `TIMEOUT_MS = 8_000` literal in it, so re-adding one is a new `literal` violation; D2's acceptance runs the AC's grep itself (D2)
- AC4 → e2e `npm run ui:flows -- --parallel=4` (the profile's `e2e-all`) green with `scripts/flows/quarantine.json` gaining no entry (D4)

## Done

Flow lane has one wait budget: `FLOW_WAIT_BUDGET_MS` (15 s) in `scripts/lib/flow-wait-budget.mjs`, set by `withApp` on page and context; generic 8 s waits migrated onto it; `scripts/flow-wait-scan.test.mjs` plus a shrink-only per-file/kind allowlist keep local waits, sleeps before assertions and elapsed-time asserts out.

Change type: test
Commit message: 348: flow wait budget, withApp default timeout, flow-wait scan with shrink-only allowlist

- Verification (narrow gate, run via Windows node): build, lint, typecheck green; vitest on harness.test, flow-wait-scan.test, repo-hygiene.test, flow-helper-duplication.test: 4 files / 39 tests pass; smoke flow `open-keycap-dialog` OK; `quarantine.json` unchanged; AC3 grep empty.
- AC1 harness.test "withApp gives the page and its context..." passed; AC2 and AC3 flow-wait-scan.test (7 tests incl. all named) passed.
- AC4: proven by the sprint's regression gate (phase 2b, e2e-all, run by the orchestrator), no new quarantine entry; sprint-approved deviation, the full flow suite cannot run inside a subagent.
- Review (default tier): PASS. Minor, unfixed: scan matches only awaited sleeps and exempts poll-loop sleeps (by design, see Decisions); `timeout: 0` over-reports; `screens.mjs`/`servers-lan-flow.mjs` swapped as same-class waits.
- Decisions: allowlist holds the unmigrated generic 8 s waits (controls-subcategory, custom-action-row, name-dialog-enter-once, settings-section-rename-add-cvar, tabs-keyboard, replays-copy-in-sweep, lib/servers-flow) plus ENGINE_TIMEOUT_MS.
- tiers: D 4 / hard 1 · review default · cycles 0 · agents 8
