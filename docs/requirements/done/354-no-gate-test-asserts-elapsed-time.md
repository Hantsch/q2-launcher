---
id: 354
title: No gate test asserts elapsed time
status: done # draft -> ready -> in-progress -> done
kind: debt # feature | debt — debt counts against the profile's tech-debt-limit
created: 2026-12-09
---

## Requirement

As the maintainer I need no blocking unit test to compare elapsed wall-clock time against a number, so a loaded machine never reddens the gate.

Today ([solution review 2026-12-09](../../architecture/2026-12-09-solution-review.md)): `watchlist-regex-host.test.ts` failed once at 572 ms vs 500 ms (TD-120). Six non-perf tests share the shape: `src/main/modules/servers/watchlist-regex-host.test.ts:40`, `src/shared/config/syntax/config-syntax.test.ts:458`, `src/shared/demos/dm2-frames.test.ts:444`, `src/shared/demos/mvd2-frames.test.ts:298`, `src/shared/replays/name-template.test.ts:361`, `src/shared/demos/dm2-roster.test.ts:199`. `.oxlintrc.json` has no elapsed-time rule.

## Acceptance Criteria

- [x] **AC1** — Each of the six assertions proves its cost deterministically (iterations, calls, a hang detector) or moves into a `*.perf.test.ts` file the default `npm test` excludes.
- [x] **AC2** — `npm run lint` fails on a seeded `Date.now() - start` / `performance.now() - t0` comparison in a non-perf test file (the test-gates rule), and passes on a perf file.
- [x] **AC3** — A search for `(Date|performance)\.now\(\)\s*-` compared against a number in `src/**/*.test.ts` outside `*.perf.test.ts` returns nothing.
- [x] **AC4** — TD-120 is removed from `docs/TECH-DEBT.md`.

## Open Questions

- ~~Whether oxlint can express the rule or it becomes a scan test like `flow-wait-scan`.~~ answered → Decisions (Sprint)
- ~~Which of the six are speed criteria worth keeping in the perf lane.~~ answered → Decisions (Sprint)

## Decisions (Sprint)

- **Rule mechanism:** a regex scan `scripts/elapsed-time-scan.mjs` chained into `npm run lint` after oxlint — oxlint 1.86 has no `no-restricted-syntax` and its `jsPlugins` are alpha and outside semver, while a pure scan with unit tests is the repo's proven shape (`scripts/lib/flow-wait-scan.mjs`).
- **What the rule matches:** the test-gates skill's shape, the subtraction itself — `(Date|performance).now() - <lowercase-start identifier>` — not only its comparison, because every elapsed value in a test exists to be compared (including via `times.push(...)` and a median), and a pure-syntax match cannot track the variable reliably.
- **Constants and literals are not flagged:** `Date.now() - 8 * DAY`, `Date.now() - 1000` or `Date.now() - FIVE_MIN_MS` build timestamp fixtures, not elapsed time, so the right operand must be a non-UPPER_CASE identifier.
- **Scope:** `src/**` and `tests/**` files matching `*.{test,spec}.{ts,tsx}`, minus `*.perf.test.*`; `scripts/**/*.test.mjs` is out of scope because tooling tests (e.g. `flow-wait-scan.test.mjs`) carry the pattern as fixture strings, and the flows already have their own `elapsed` scan.
- **watchlist-regex-host:** deterministic — drop the elapsed bound and keep `{ ok: false, reason: 'too-slow' }`; that result can only come from the budget timer terminating the worker (the pathological pattern runs ~2^30 steps), and the central test timeout is the hang detector.
- **fetcher.test.ts:295 is a seventh case** (not in the review's six): AC3's search hits its `elapsed > 250` lower bound, so it goes too; the stall-vs-wall-clock claim is kept by asserting the trickle route delivered every chunk (or, if the fixture exposes no counter, by the file-equality assertion alone, with the 10 × 60 ms > 250 ms arithmetic stated in a comment).
- **Speed criteria kept in the perf lane:** dm2-frames 32 MiB ≤ 1000 ms, mvd2-frames 32 MiB ≤ 1000 ms, dm2-roster collector overhead ≤ 1.5x, config-syntax 2000 lines < 500 ms and name-template 250-char < 100 ms move into new `*.perf.test.ts` siblings unchanged — each is an earlier story's explicit speed criterion, and the perf lane is where CLAUDE.md puts budgets (manual, fails on overrun).
- **Correctness stays in the gate:** where a timed test also asserts results (config-syntax's line count and `+back` → `plusCommand` guard, name-template's three classifications), those assertions stay in the gate file without the clock; the 32 MiB frame-count tests and the roster ratio move whole, since their result checks are covered by the files' other tests.
- **AC4 has no unit test:** a deleted doc row has no behaviour; it is proven by a grep recorded in Done, the precedent of stories 279/297.

## Plan

1. Remove every wall-clock comparison from gate tests (D1 main, D2 shared), so the scan starts green.
2. Add the scan + chain it into `npm run lint` (D3); its repo-wide run proves AC3.
3. Order: D1 → D2 → D3 (D3's repo test would be red before D1/D2).

Files: `src/main/modules/servers/watchlist-regex-host.test.ts`, `src/main/lib/net/fetcher.test.ts`,
`docs/TECH-DEBT.md` (D1); `src/shared/config/syntax/config-syntax{,.perf}.test.ts`,
`src/shared/demos/{dm2-frames,mvd2-frames,dm2-roster}{,.perf}.test.ts`,
`src/shared/replays/name-template{,.perf}.test.ts` (D2); `scripts/lib/elapsed-time-scan.mjs`,
`scripts/elapsed-time-scan.mjs`, `scripts/elapsed-time-scan.test.mjs`, `package.json` (D3).

No systems doc changes behaviour; no UI; no changelog entry (internal).

## Deliverables

- [x] D1 — **Main-process gate tests prove cost without a clock; TD-120 gone.**
      `src/main/modules/servers/watchlist-regex-host.test.ts` (test "resolves a catastrophic-backtracking
      pattern too-slow within the budget plus slack", ~line 32-41): delete `started`/`elapsed` and the
      `toBeLessThan(budgetMs + 400)` line; keep `expect(result).toEqual({ ok: false, reason: 'too-slow' })`;
      rename the test to "resolves a catastrophic-backtracking pattern too-slow by terminating the worker".
      `src/main/lib/net/fetcher.test.ts` (test "a slow but progressing transfer is not cut off…", ~line
      282-300): delete `started`/`elapsed` and `expect(elapsed).toBeGreaterThan(250)`; if the `trickles`
      fixture (line ~94) can count writes cheaply, return/record the chunk count and assert all 10 chunks
      were written; otherwise keep the file-equality and hit-count assertions and state in a comment that
      10 chunks × 60 ms exceeds the 250 ms stall budget. Delete the TD-120 row from `docs/TECH-DEBT.md`.
      Acceptance: both files pass `npx vitest run <file>`; `grep -nE "(Date|performance)\.now\(\)\s*-\s*[a-z]" `
      on both returns nothing; `grep -n TD-120 docs/TECH-DEBT.md` returns nothing; `npm run check:docs` passes.
- [x] D2 — **Shared-layer speed budgets move to the perf lane.** For each, create a sibling
      `*.perf.test.ts` (the vitest default config already excludes `**/*.perf.test.*`; `vitest.perf.config.ts`
      includes `src/**/*.perf.test.ts`) holding the budget unchanged, and leave no `performance.now()` in
      the gate file:
  - `src/shared/demos/dm2-frames.test.ts` "counts a 32 MiB stream pushed in 64 KiB chunks within 1000 ms"
    → move whole to `dm2-frames.perf.test.ts`.
  - `src/shared/demos/mvd2-frames.test.ts` (same-shaped 32 MiB test, ~line 280-300) → move whole to
    `mvd2-frames.perf.test.ts`.
  - `src/shared/demos/dm2-roster.test.ts` "collecting the roster keeps the full pass within budget of
    the frame count alone" → move whole to `dm2-roster.perf.test.ts`.
  - `src/shared/config/syntax/config-syntax.test.ts` "tokenizes a ~2000 line synthetic config well
    under a loose bound": the gate test keeps the fixture, the line-count and the `+back` →
    `plusCommand` assertions without the clock (rename "tokenizes a ~2000 line synthetic config
    line for line"); the 500 ms bound goes to `config-syntax.perf.test.ts`.
  - `src/shared/replays/name-template.test.ts` "classifies a 250-character name … in under 100 ms":
    the gate keeps the three classification assertions (rename "classifies a 250-character name with
    120 separators against five text tokens"); the 100 ms bound goes to `name-template.perf.test.ts`.
    Move fixture builders the perf file needs by importing from the existing test-support/fixture
    module the gate file uses; if a builder is local to the gate file, copy only that builder (one
    copy, not a new shared helper — the two files are a gate/perf pair). Acceptance: `npx vitest run`
    on the five gate files passes; `npx vitest run --config vitest.perf.config.ts src/shared` lists and
    passes the five perf files; grep `(Date|performance)\.now\(\)\s*-` on the five gate files returns
    nothing.
- [x] D3 — **`npm run lint` fails on elapsed time in a gate test.** Pure module
      `scripts/lib/elapsed-time-scan.mjs` exporting `findElapsedTime(files)` (`files` = `{relPath: source}`,
      returns `[{file, line}]`), mirroring the shape of `scripts/lib/flow-wait-scan.mjs`
      (`findWaitViolations`): line-by-line regex, comment lines skipped, match
      `\b(?:Date|performance)\.now\(\)\s*-\s*(?![A-Z][A-Z0-9_]*\b)[A-Za-z_$][\w$]*` (right operand an
      identifier that is not UPPER_CASE; a number or expression is a timestamp fixture). It also exports
      `isGateTestFile(relPath)`: true for `src/**` or `tests/**` paths ending `.test.ts|.test.tsx|.spec.ts|.spec.tsx`
      and not containing `.perf.test.`. CLI `scripts/elapsed-time-scan.mjs [--root <dir>]` walks `src/` and
      `tests/` under root (default: repo root), prints `file:line  elapsed wall-clock time in a gate test —
assert a deterministic cost, or move the budget into a *.perf.test.ts file` per hit, exits 1 on any
      hit, 0 otherwise. `package.json` `lint` becomes
      `oxlint --deny-warnings --report-unused-disable-directives-severity=error && node scripts/elapsed-time-scan.mjs`.
      Tests in `scripts/elapsed-time-scan.test.mjs`: "flags an elapsed comparison in a gate test" (seeded
      `const e = performance.now() - t0` and `expect(Date.now() - start).toBeLessThan(500)` in
      `src/x.test.ts` → 2 hits), "ignores the same code in a perf test" (`src/x.perf.test.ts` → not a gate
      file, CLI over a temp root exits 0), "ignores timestamp fixtures" (`Date.now() - 8 * 24 * 60`,
      `Date.now() - 1000`, `Date.now() - DAY_MS` → 0 hits), "the CLI fails on a seeded gate test" (temp root
      with `src/a.test.ts` → exit 1, output names `src/a.test.ts:<line>`), "lint runs the elapsed-time scan"
      (`package.json` `scripts.lint` contains `node scripts/elapsed-time-scan.mjs`), and "no gate test in
      the repo measures elapsed time" (CLI on the real repo → exit 0). Acceptance: `npx vitest run
scripts/elapsed-time-scan.test.mjs` passes; `npm run lint` passes on the repo.

## Model Hints

All Ds default tier: mechanical test moves and a small regex scan with a precedent to mirror.

Review: → default

## Acceptance Tests

- AC1 → unit, the rewritten gate tests: `src/main/modules/servers/watchlist-regex-host.test.ts` ›
  "resolves a catastrophic-backtracking pattern too-slow by terminating the worker" (D1),
  `src/shared/config/syntax/config-syntax.test.ts` › "tokenizes a ~2000 line synthetic config line
  for line", `src/shared/replays/name-template.test.ts` › "classifies a 250-character name with 120
  separators against five text tokens" (D2); perf lane `npm run test:perf` runs
  `dm2-frames.perf.test.ts`, `mvd2-frames.perf.test.ts`, `dm2-roster.perf.test.ts`,
  `config-syntax.perf.test.ts`, `name-template.perf.test.ts` (D2); exclusion from `npm test` is the
  existing `vitest.config.ts` `exclude` — and `scripts/elapsed-time-scan.test.mjs` › "no gate test in
  the repo measures elapsed time" proves none of the six is left in a gate file (D3).
- AC2 → unit `scripts/elapsed-time-scan.test.mjs` › "the CLI fails on a seeded gate test", "ignores the
  same code in a perf test", "lint runs the elapsed-time scan" (D3).
- AC3 → unit `scripts/elapsed-time-scan.test.mjs` › "no gate test in the repo measures elapsed time"
  (D3; covers `fetcher.test.ts` from D1 too).
- AC4 → doc check by D1: `grep -n "TD-120" docs/TECH-DEBT.md` returns nothing (recorded in Done) and
  `npm run check:docs` passes.

## Done

Six gate tests lost their wall-clock bounds (plus fetcher.test.ts as the seventh); five speed budgets moved unchanged into `*.perf.test.ts` siblings. `scripts/elapsed-time-scan.mjs` is chained into `npm run lint`; TD-120 is removed.
Change type: test
Commit: 354: no gate test asserts elapsed time; elapsed-time scan in lint, budgets to perf lane
Verification: narrow gate `npx vitest run --changed HEAD` (via powershell) was red only on `architecture.test.ts` (tsconfig.web exclude pin) and `test-kit.test.mjs` (own temp dir); both fixed, rerun green with `elapsed-time-scan.test.mjs`; `npm run lint` and `npm run typecheck` pass; perf files pass under `vitest.perf.config.ts`. e2e-story not applicable (no UI). Clean review: no blockers.
AC1-AC3 -> tests named under Acceptance Tests, passed. AC4: `grep -n TD-120 docs/TECH-DEBT.md` returns nothing.
Open point: `npm run check:docs` fails on a broken link in `docs/requirements/done/352-...md` (`../architecture/...` should be `../../architecture/...`), not from this story.
Decisions: fetcher test keeps file-equality + hit count with the 10x60ms > 250ms arithmetic in a comment (fixture has no write counter); `dm2-roster.perf.test.ts` added to `tsconfig.web.json` exclude and the `architecture.test.ts` pin (uses node:fs); scan test uses the kit's `makeTempDirSync`.
tiers: D 3 / hard 0 · review default · cycles 0 · agents 4
