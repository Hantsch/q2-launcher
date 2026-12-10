---
id: 347
title: Tests run on the shipped Node and waits have one central budget
status: done # draft -> ready -> in-progress -> done
kind: debt # feature | debt — debt counts against the profile's tech-debt-limit
created: 2026-12-02
---

## Requirement

A green gate has to prove the product that ships. That means it runs on the Node major in `.node-version`, and it must not time out on a busy machine because a wait used the runner's 1 s default.

Today ([solution review 2026-12-02](../../architecture/2026-12-02-solution-review.md)):

- Local Node is v26.1.0 against `.node-version` 22.22.2, and nothing warns.
- `testTimeout` is 20 s (`vitest.config.ts:40`) against the 60 s that `test-gates` asks for.
- 573 wait/poll/findBy calls have no central wait budget.
- On 2026-12-03 a full `npm test` on a busy machine failed two tests that pass alone: `AddToAddressBookDialog.test.tsx` (a `waitFor` on the 1 s default) and `state.test.ts` (a debounced write left over by the previous suite, since fixed).
- The shipped runtime is neither of the two: Electron 43.8.4 bundles Node 24.22.1 (`ELECTRON_RUN_AS_NODE=1 npx electron -p process.versions.node`), `.node-version` says 22.22.2 and `@types/node` is `^26.2.0`. `test-gates` § Parity wants the version file to name the Node that Electron bundles.

## Acceptance Criteria

- [x] **AC1** — `npm test` prints a warning naming both versions when the local Node major differs from `.node-version`; `npm run check:runner` refuses to run in that case. Until story 345 adds `check:runner`, `npm run verify:release` refuses; a guard pins that every gate script in `package.json` (`verify:release`, `check:runner`) calls the same refusal.
- [x] **AC2** — A setup file gives `vi.waitFor`, `vi.waitUntil`, `expect.poll` and Testing Library's async utils a 10 s budget; a counted guard test (more than 25 tries at 50 ms) passes.
- [x] **AC3** — `testTimeout` and `hookTimeout` are 60 s in `vitest.config.ts`; a guard test fails on a lower value or a per-test timeout below it.
- [x] **AC4** — After a full run, a margin list names every test over 20 s; the list is written, not a failure.
- [x] **AC5** — `.node-version` names the Node that Electron bundles (24.22.1); `engines.node` and `@types/node` follow its major; a guard fails when the installed Electron major differs from the recorded Electron-to-Node pair.

## Open Questions

- ~~Should the local refusal also apply to `/build`'s `test-story`, or only to the sprint gate?~~ answered -> Decisions (Sprint)
- ~~If the margin list is long, should it become its own story?~~ answered -> Decisions (Sprint)
- ~~Should this story move `.node-version` (with `engines.node` and `@types/node`) to the Node major Electron bundles, with a guard that fails when an Electron bump changes it?~~ answered -> Decisions (Sprint)

## Decisions (Sprint)

- Refusal scope: only the gates refuse (`check:runner`, `verify:release`); `npm test` and `test-story` (`npx vitest run --changed HEAD`) only warn, because the per-story run is a fast signal and the gate is the proof.
- Margin list: no new story from here; the first list's count goes into this story's Done, and the sprint review files any entry as one `docs/TECH-DEBT.md` row for the `/test-review all` already commissioned after story 345, because fixing slow tests is a different change than measuring them.
- Node move: yes, `.node-version` becomes 24.22.1 (Electron 43.8.4's bundled Node), `engines.node` `>=24.22.1`, `@types/node` `^24`, because `test-gates` § Parity requires the version file to name the Node Electron bundles and the story's own title is "the shipped Node"; every dependency engine range in the lockfile accepts 24.22.1.
- The Electron-to-Node guard compares a recorded pair (`electron` major 43 → Node 24.22.1, measured with `ELECTRON_RUN_AS_NODE=1 npx electron -p process.versions.node`) against the lockfile's Electron major, because a unit test must not start the Electron binary; an Electron major bump then fails until someone re-measures and updates the pair and `.node-version`.
- The warning lives in `vitest.config.ts` (config load), so `npm test`, `npx vitest` and every config that spreads it warn once, as `test-gates` § Parity says ("the test config warns").
- `verify:release` gets the refusal now (except `--status`, which only reads its record), because `check:runner` does not exist until story 345 builds after this one and a release proof on another Node major proves nothing; story 345's `check:runner` must call the same `refuseOnNodeMismatch` first — D1's guard turns red the moment `check:runner` appears in `package.json` without it.
- The refusal message names the fix (`nvm install 24.22.1` / `nvm use 24.22.1`); the maintainer machine has no 24.x today, so the S40 gate needs Node 24.22.1 active (prerequisite, not a code change).
- `expect.poll`'s default comes from `test.expect.poll.timeout` in `vitest.config.ts`, fed by the same constant as the setup file, because Vitest reads that default from config; "one central budget" is the one constant `WAIT_BUDGET_MS`.
- An explicit per-call wait timeout still wins over the budget, because an author's explicit value is a decision, not a default; the AC is about the runner's silent 1 s.
- Per-test timeouts below 60 s are removed (not raised to 60 s), since the central 60 s then covers them; the guard covers `*.perf.test.*` and `*.docs.test.*` files too, because their configs spread the base config's timeouts.
- The margin list is written after every `vitest run` of the unit config to `.test-margin/unit.txt` (gitignored); the perf and docs configs set `reporters: ['default']`, because the 20 s margin is a unit-lane rule and they would overwrite the file.
- No CHANGELOG entry: nothing changes for users.

## Plan

Five Ds, in order; none touches `src/main`, `src/preload` or `src/renderer` code.

1. **D1 Node parity** — `scripts/lib/node-parity.mjs` (+ `.d.mts`): read `.node-version`, compare
   majors, `warnOnNodeMismatch` (called from `vitest.config.ts`) and `refuseOnNodeMismatch` (first
   step of `scripts/verify-release.mjs` main, not `--status`). Guard: every gate script calls it.
2. **D2 Node 24** — `.node-version` 24.22.1, `engines.node`, `@types/node ^24` + lockfile; the
   Electron-to-Node record guard in `scripts/repo-hygiene.test.mjs`; fix any typecheck fallout.
3. **D3 Wait budget** (hard) — `src/test-support/wait-budget.ts` holds `WAIT_BUDGET_MS = 10_000`
   and installs it for `vi.waitFor`/`vi.waitUntil` and Testing Library; `setup.ts` calls it;
   `vitest.config.ts` sets `expect.poll`; counted guard test.
4. **D4 Central timeouts** — `testTimeout`/`hookTimeout` 60 s; drop per-test timeouts below it;
   guard test with its own scanner self-test.
5. **D5 Margin list** — `scripts/lib/margin-reporter.mjs` writes `.test-margin/unit.txt` after a
   run; wired in `vitest.config.ts`; perf/docs configs keep only `default`.

Hand-off to story 345: `check:runner` calls `refuseOnNodeMismatch()` before its first step (D1's
guard enforces it). No systems doc covers the test config, so no `docs/systems/` update.

## Deliverables

- [x] **D1 — Node major parity: the test config warns, the release gate refuses.** Files:
      `scripts/lib/node-parity.mjs` (new), `scripts/lib/node-parity.d.mts` (new, mirror
      `scripts/lib/redact-home.d.mts` so `vitest.config.ts` typechecks), `scripts/lib/node-parity.test.mjs`
      (new), `vitest.config.ts`, `scripts/verify-release.mjs`. The module exports: `readPinnedNode(root)`
      (trimmed content of `<root>/.node-version`); `nodeParity(pinned, actual)` → `{ ok, message }`,
      pure, `ok` when the majors match (`'24.22.1'` vs `'24.9.0'` ok; vs `'26.1.0'` not), `message`
      names both full versions and the fix (`nvm install <pinned>` / `nvm use <pinned>`);
      `warnOnNodeMismatch({ root, actual = process.versions.node, warn = console.warn })` prints one
      warning line when not ok and never throws; `refuseOnNodeMismatch({ root, actual, error })`
      prints the message and returns `false` when not ok, `true` otherwise. `vitest.config.ts` calls
      `warnOnNodeMismatch({ root: __dirname })` at load. `verify-release.mjs` `main()` calls
      `refuseOnNodeMismatch` after the `--status` branch and before anything else; on `false` set
      `process.exitCode = 1` and return. Tests in `node-parity.test.mjs` (inject versions, no
      spawn): "a different local major warns with both versions", "the same major with another
      minor passes silently", "a gate refuses a different local major and names the fix", and
      "every gate script and the test config call the parity check" — for each of `verify:release`
      and `check:runner` that exists in `package.json` `scripts`, the file it runs imports from
      `node-parity.mjs` and calls `refuseOnNodeMismatch`; `vitest.config.ts` calls
      `warnOnNodeMismatch`. Acceptance: `npx vitest run scripts/lib/node-parity.test.mjs` green.

- [x] **D2 — The pinned Node is the Node Electron bundles.** Files: `.node-version`
      (`24.22.1`), `package.json` (`engines.node` `>=24.22.1`, `@types/node` `^24`; check the
      exact latest 24.x on npm), `package-lock.json` (via `npm install`, no other dependency
      moves), `scripts/repo-hygiene.test.mjs`, plus only the source files a typecheck failure
      under `@types/node` 24 names. In `repo-hygiene.test.mjs` update the `engines` assertion
      (`>=24.22.1`, comment: Electron 43 bundles Node 24.22.1) and add test "the pinned Node is the
      Node Electron bundles": a recorded `ELECTRON_NODE = { electronMajor: 43, node: '24.22.1' }`
      (comment: measured with `ELECTRON_RUN_AS_NODE=1 npx electron -p process.versions.node`;
      re-measure on an Electron major bump); assert the lockfile's
      `packages['node_modules/electron'].version` major equals `electronMajor`, `.node-version`
      equals `node`, `engines.node` is `>=${node}` and `@types/node`'s range major equals the Node
      major. No workflow carries a second Node version (`setup-node-electron` already reads
      `.node-version`). Acceptance: `npm run typecheck`, `npm run lint` and
      `npx vitest run scripts/repo-hygiene.test.mjs` green.

- [x] **D3 — One central wait budget of 10 s.** Files: `src/test-support/wait-budget.ts` (new),
      `src/test-support/setup.ts`, `vitest.config.ts`, `src/test-support/wait-budget.test.tsx`
      (new, `// @vitest-environment jsdom`), plus test files whose waits are meant to time out (see
      below). `wait-budget.ts` exports `WAIT_BUDGET_MS = 10_000` and `installWaitBudget()`, which
      (a) wraps `vi.waitFor` and `vi.waitUntil` so a call without a timeout gets the budget while
      keeping every call form: no options, a number (that is the timeout — keep it), an options
      object with only `interval` (add `timeout`), an options object with `timeout` (keep it);
      (b) sets Testing Library's `asyncUtilTimeout` to the budget via `configure` from
      `@testing-library/dom` (the instance `@testing-library/react` uses — verify), imported only
      when `typeof document !== 'undefined'` (dynamic import) so node-environment files do not pay
      for it. `setup.ts` awaits `installWaitBudget()`. `vitest.config.ts` sets
      `test.expect.poll.timeout` to `WAIT_BUDGET_MS` (import the constant). Test "every wait runs
      on the 10 s budget": for each of `vi.waitFor`, `vi.waitUntil`, `expect.poll`, Testing
      Library `waitFor` and a `findBy*` query, a condition that turns true only on its 27th try
      (counter, real timers, `interval: 50` where the form allows; once with no options for
      `vi.waitFor`) resolves, and the try count is asserted `> 25` — the count is the proof, not the
      clock. Fallout: a test that waits for a condition expecting it to time out now takes 10 s; find
      such tests (`rejects` with a wait, `findBy`/`waitFor` inside `expect(...).rejects`) and give
      them an explicit short timeout or a direct assertion. Acceptance:
      `npx vitest run src/test-support/` green and a full `npm test` green.

- [x] **D4 — Test and hook timeouts are 60 s, set once.** Files: `vitest.config.ts`
      (`testTimeout: 60_000`, `hookTimeout: 60_000`; replace the 20 s comment with one line: the
      central hang detector of `test-gates`, never a speed limit),
      `src/test-support/test-timeouts.test.ts` (new; reuse `src/test-support/source-files.ts`), and
      the test files that set a per-test timeout below 60 s — known:
      `src/renderer/src/modules/servers/ServersSettingsSection.test.tsx` (`40_000` + its comment),
      `src/main/modules/servers/scan-runner-loopback.test.ts` (`30_000`),
      `src/main/modules/servers/scan-measurement.perf.test.ts` (`30_000`); remove the argument.
      The guard test scans every `*.test.*` file under `src/`, `scripts/` and `tests/` (perf and
      docs included) for: a numeric last argument of `it`/`test`/`describe`/`beforeEach`/
      `afterEach`/`beforeAll`/`afterAll` (incl. `.skip`/`.only`/`.each(...)`/`.concurrent`), a
      `{ timeout: n }` options argument of those, and `vi.setConfig({ testTimeout|hookTimeout })`;
      any value below 60 000 fails with `file:line`. A numeric argument of another call
      (`view(30_000)`, `advance(1000)`) is not a timeout. Tests: "the central test and hook
      timeouts are 60 s" (reads the resolved config), "no test sets a timeout below the central
      one" (asserts it scanned more than 100 files), "the timeout scan finds trailing and option
      timeouts and ignores other numbers" (sample strings, both ways). Acceptance:
      `npx vitest run src/test-support/test-timeouts.test.ts` green.

- [x] **D5 — A full run writes its margin list.** Files: `scripts/lib/margin-reporter.mjs` (new),
      `scripts/lib/margin-reporter.test.mjs` (new), `vitest.config.ts`
      (`reporters: ['default', './scripts/lib/margin-reporter.mjs']`), `vitest.perf.config.ts` and
      `vitest.docs.config.ts` (`reporters: ['default']`), `.gitignore` (`/.test-margin/`). The
      reporter (Vitest 4 reporter API, `onTestRunEnd`) walks every finished test case, takes its
      duration and writes `.test-margin/unit.txt` (constructor option `{ file, thresholdMs = 20_000 }`
      for the test): a header line (ISO date, count over the threshold, files run), then one line per
      test over the threshold, slowest first: `<ms> ms  <relative file> › <full test name>`.
      Written also when empty; it never throws, never sets an exit code and prints one line
      (`margin: N tests over 20 s — .test-margin/unit.txt`) only when N > 0. Test "a run writes
      every test over 20 s to the margin list and fails nothing": fake test modules/cases with
      injected durations (19 999 ms not listed, 20 001 ms listed), file in a temp dir
      (`installTempDir` from `src/test-support/temp-dir.ts` is TS — use `mkdtempSync` in the .mjs
      test), asserts the content and that `onTestRunEnd` resolves. Acceptance:
      `npx vitest run scripts/lib/margin-reporter.test.mjs` green; a full `npm test` writes the file.
      Record the first full run's count in `## Done`.

## Model Hints

- D3 → deliverable-hard: wrapping `vi.waitFor`/`vi.waitUntil` must keep the number form, the
  interval-only form and explicit timeouts across ~670 wait calls, and Testing Library's
  `configure` must hit the same instance `@testing-library/react` reads — a wrong merge silently
  keeps the 1 s default for the forms the counted test does not try, and tests that expected a wait
  to time out turn into 10 s stalls across the suite.
- Review: → default

## Acceptance Tests

- AC1 → unit `scripts/lib/node-parity.test.mjs` › "a different local major warns with both versions", "a gate refuses a different local major and names the fix", "every gate script and the test config call the parity check"
- AC2 → unit `src/test-support/wait-budget.test.tsx` › "every wait runs on the 10 s budget"
- AC3 → unit `src/test-support/test-timeouts.test.ts` › "the central test and hook timeouts are 60 s", "no test sets a timeout below the central one", "the timeout scan finds trailing and option timeouts and ignores other numbers"
- AC4 → unit `scripts/lib/margin-reporter.test.mjs` › "a run writes every test over 20 s to the margin list and fails nothing"
- AC5 → unit `scripts/repo-hygiene.test.mjs` › "the pinned Node is the Node Electron bundles"

Coverage: AC1 → D1 · AC2 → D3 · AC3 → D4 · AC4 → D5 · AC5 → D2. No criterion is user-facing, so no e2e line.

## Done

Local Node major mismatch now warns in the test config and makes `verify:release` refuse (not `--status`); `.node-version` is 24.22.1 with a recorded Electron-to-Node guard. One 10 s wait budget covers `vi.waitFor`/`waitUntil`, `expect.poll` and Testing Library; test/hook timeouts are 60 s with a scanner guard. Every unit run writes `.test-margin/unit.txt`.

Change type: test
Commit message: 347: Node 24 parity warn/refuse, 10 s wait budget, 60 s timeouts, margin list
Verification (narrow gate: `npx vitest run --changed HEAD`, typecheck, lint, build; no e2e criteria): green except the known pre-existing `repo-hygiene` "every text file is LF" (docs/ROADMAP.md CRLF). Review 1 PASS with findings; fixed prettier, waitUntil/explicit-timeout tests through the installed wrapper, and the parity guard's call-order check. Local Node is 26.1.0, so the warning prints here (expected).
AC map (all ran and passed): AC1 node-parity.test.mjs (3 named tests) · AC2 wait-budget.test.tsx "every wait runs on the 10 s budget" · AC3 test-timeouts.test.ts (3 named) · AC4 margin-reporter.test.mjs · AC5 repo-hygiene.test.mjs "the pinned Node is the Node Electron bundles". No manual residue.
Decisions: added `@testing-library/dom` as an explicit devDependency (setup imports it; was only a peer); removed a fourth sub-60 s timeout in `scan-integration.test.ts` found by the guard; guard test excludes its own file (samples are deliberate violations); the repo-wide format check also flags ROADMAP.md and done/346 (not touched here).
First margin list: 0 tests over 20 s (691 files). Story 345's `check:runner` must call `refuseOnNodeMismatch()` first.
Open: perf file `scan-measurement.perf.test.ts` edited but not run.

tiers: D 5 / hard 1 · review default · cycles 1 · agents 9
