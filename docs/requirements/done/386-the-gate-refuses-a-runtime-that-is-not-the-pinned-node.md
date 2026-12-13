---
id: 386
title: The gate refuses a runtime that is not the pinned Node
status: done
kind: debt
prototypes: none
created: 2026-12-13
---

## Requirement

The maintainer needs the local gate to answer like CI: a red test there is a defect, never "environmental". Today a runtime that only looks like the pin is accepted, so reds get waved through.

Today ([solution review 2026-12-13](../../architecture/2026-12-13-solution-review.md)): `scripts/lib/node-parity.mjs:8-16` compares only the major of `process.versions.node`; Electron run as Node reports 24.22.1 and passes `refuseOnNodeMismatch` (`check-runner.mjs:25`) and `warnOnNodeMismatch` (`vitest.config.ts:12`). S50 ran `check:runner` that way and accepted four reds as environmental (`docs/sprints/done/S50/sprint.md`); S48 and S49 each fixed a test or release step after the gate.

## Acceptance Criteria

- [x] **AC1** — `nodeParity` reports not-ok when `process.versions.electron` is set; a unit test in `scripts/lib/node-parity.test.mjs` pins it.
- [x] **AC2** — On a gate (`check:runner`), the comparison is against the exact `.node-version`, not the major; a unit test fails on a seeded patch-level mismatch.
- [x] **AC3** — The refusal message names how to get the pinned Node (nvm, fnm or volta) and exits non-zero; a unit test asserts both.
- [x] **AC4** — A search for a PATH shim or `ELECTRON_RUN_AS_NODE` in `scripts/` and `docs/` outside this guard and its test returns nothing.

## Open Questions

- ~~Exact version on every gate, or exact on `check:runner` and major-only (warn) in plain `vitest`?~~ answered → Decisions (Sprint)
- ~~If the two `%TEMP%` tests stay red on real Node 24, they are a path-class finding of their own, not part of this story.~~ → Decisions (Sprint)

## Decisions (Sprint)

- **(User)** Where the exact pin is enforced: check:runner and verify:release refuse anything but the pinned version; plain vitest only warns (A018).
- The `%TEMP%` reds (`source-tarball.test.mjs`, `temp-dir.test.ts`) belong to story 385, not here: this story changes only which runtime a gate accepts.
- The Electron check sits in `nodeParity` itself, so the plain-vitest warning also names an Electron-as-Node run: AC1 asks it of `nodeParity`, and a warning that stays silent under the shim is the S50 failure.
- The Electron version is injected (`electron = process.versions.electron`) like `actual` already is, so the tests never depend on the runtime that runs them.
- The refusal names all three managers, one command line each (`nvm install/use`, `fnm install/use`, `volta install node@<pin>`): the maintainer's manager is unknown, and AC3 lists the three.
- AC4's search is a test over `scripts/` and the living docs (`docs/` minus the dated records `docs/requirements/`, `docs/sprints/`, `docs/architecture/`, `docs/reviews/`, `docs/asks/`), and it matches _setting_ `ELECTRON_RUN_AS_NODE` to 1 or a node/PATH shim — never the harness scrubs that delete the variable (`harness.mjs`, `engine/*.mjs`, `docs/UI-VERIFICATION.md`), which are the opposite of a workaround; history is not rewritten.
- One allowlist entry for AC4: `scripts/repo-hygiene.test.mjs`'s comment that measures Electron's bundled Node with `ELECTRON_RUN_AS_NODE=1 npx electron -p process.versions.node` — it reads Electron's version for the Electron→Node pin, it runs no gate.
- `CONTRIBUTING.md` gets one sentence that the gates refuse any other Node, so the rule is findable before the refusal hits; no systems doc covers the gate scripts.

## Plan

1. `scripts/lib/node-parity.mjs` (+ `.d.mts`): `nodeParity(pinned, actual, { exact = false, electron } = {})` → not ok when `electron` is set (message: Electron's Node is not the pinned Node), when `exact` and `actual !== pinned` (v-prefix stripped), or when the majors differ. One message helper builds the refusal text with both versions and the nvm/fnm/volta lines.
2. `warnOnNodeMismatch` passes `exact: false` (major + Electron); `refuseOnNodeMismatch` passes `exact: true` — its only callers are `check:runner` and `verify:release`, both already call it first in `main()` (pinned by the existing call-order test). Both take `electron = process.versions.electron`.
3. `scripts/lib/node-parity.test.mjs`: Electron case, patch-level case on a gate, warn stays silent on a patch mismatch, refusal text names the three managers; the existing "same major passes" test splits into warn-silent / gate-refuses.
4. Exit code: both gates already set `process.exitCode = 1` when `refuseOnNodeMismatch` returns false; the existing source-order test ("every gate script…") is extended to pin that, since `REPO_ROOT` is fixed and a child run cannot seed a mismatch.
5. AC4: a test in `node-parity.test.mjs` walks the scoped files and fails on a match outside the allowlist; `CONTRIBUTING.md` line 18 gains the refusal sentence.

## Deliverables

- [x] D1 — **Exact pin on gates, Electron refused.** Files: `scripts/lib/node-parity.mjs`, `scripts/lib/node-parity.d.mts`, `scripts/lib/node-parity.test.mjs`. Today `nodeParity(pinned, actual)` compares majors only, so Electron run as Node (it reports `process.versions.node` 24.22.1) passes both gates. Change to `nodeParity(pinned, actual, { exact = false, electron } = {})`: not ok when `electron` is a non-empty string (message says Node is Electron's `<electron>` bundled Node, not a standalone Node `<pinned>`), when `exact` and the v-stripped `actual` differs from `pinned`, or when the majors differ. Every not-ok message names `actual` and `pinned` and how to get the pin, one line per manager: `nvm install <pin> && nvm use <pin>`, `fnm install <pin> && fnm use <pin>`, `volta install node@<pin>`. `warnOnNodeMismatch({ root, actual, electron = process.versions.electron, warn })` calls with `exact: false` (unchanged never-throw behaviour); `refuseOnNodeMismatch({ root, actual, electron = process.versions.electron, error })` calls with `exact: true` and still returns `false` after printing. Update the `.d.mts` signatures. Tests (behaviour names, no ids): "a gate refuses Electron run as Node even when its Node version matches the pin" (inject `actual: pinned, electron: '43.8.4'` → refuse false, warn prints one line); "a gate refuses a patch-level mismatch" (`actual` = pin with patch+1 → refuse false, message has both versions); "plain vitest stays silent on a patch-level mismatch" (warn, same input → no line); "a refusal names nvm, fnm and volta" (message contains the three commands; extend the existing "every gate script…" test to assert that in each gate's `main()` the `refuseOnNodeMismatch(` call is followed by `process.exitCode = 1` before the next statement block — the source-order check already in that test is the pattern). Replace the old "the same major with another minor passes silently" test (now false for gates). Acceptance: `npx vitest run scripts/lib/node-parity.test.mjs` green; `node scripts/check-runner.mjs` on the pinned Node 24.22.1 passes the guard.
- [x] D2 — **No shim workaround left in scripts or living docs.** Files: `scripts/lib/node-parity.test.mjs`, `CONTRIBUTING.md`. Add test "no script or living doc runs the repo under Electron as Node": walk `scripts/**` (files `.mjs/.js/.ts/.cjs/.ps1/.sh/.cmd`) and `docs/**/*.md` minus `docs/requirements/`, `docs/sprints/`, `docs/architecture/`, `docs/reviews/`, `docs/asks/` (dated records); fail on `/ELECTRON_RUN_AS_NODE\s*[=:]\s*['"]?1/` or `/\b(PATH|node)[ -]shim\b/i`, reporting `file:line`. Skip `scripts/lib/node-parity.mjs` and its test (the guard itself); allowlist exactly one entry, `scripts/repo-hygiene.test.mjs`, with a comment that it measures Electron's bundled Node and runs no gate. Deleting the variable (`delete env.ELECTRON_RUN_AS_NODE` in `scripts/lib/harness.mjs`, `scripts/engine/*.mjs`) must not match. `CONTRIBUTING.md` after the line "CI runs the Node version in `.node-version`…": one sentence that `check:runner` and `verify:release` refuse any other Node, Electron's bundled Node included, and plain `vitest` only warns. Acceptance: the test green on the current tree; it turns red when a line `ELECTRON_RUN_AS_NODE=1 npm run check:runner` is added to `docs/UI-VERIFICATION.md` (check by hand, then revert).

## Model Hints

Both Ds default tier: a pure function with injected inputs and a file-scanning test, no cross-module behaviour.

Review: → default

## Acceptance Tests

- AC1 → unit `scripts/lib/node-parity.test.mjs` › "a gate refuses Electron run as Node even when its Node version matches the pin"
- AC2 → unit `scripts/lib/node-parity.test.mjs` › "a gate refuses a patch-level mismatch" (and "plain vitest stays silent on a patch-level mismatch" for the warn-only side of A018)
- AC3 → unit `scripts/lib/node-parity.test.mjs` › "a refusal names nvm, fnm and volta" (exit proven with "every gate script and the test config call the parity check")
- AC4 → docs-lane unit `scripts/lib/node-parity.docs.test.mjs` (the unit lane's doc-read-guard forbids reading docs) › "no script or living doc runs the repo under Electron as Node"

## Done

Gates (`check:runner`, `verify:release`) now refuse any Node but the exact `.node-version` and any Electron-run-as-Node; plain vitest warns on a major mismatch or Electron. The refusal names nvm, fnm and volta. A docs-lane scan fails on a shim or `ELECTRON_RUN_AS_NODE=1` in scripts and living docs; CONTRIBUTING.md states the rule.
Change type: chore
Commit message: `386: gates refuse a Node that is not the exact pin, Electron-as-Node refused`
Verification: narrow gate. typecheck, lint, `npx vitest run --changed HEAD` green (35 tests); docs scan `npx vitest run -c vitest.docs.config.ts scripts/lib/node-parity.docs.test.mjs` green and proven to bite (a seeded `ELECTRON_RUN_AS_NODE=1` line turned it red). No e2e (scripts/docs only). Review (default tier): PASS, no blocking findings.
AC → test: AC1, AC2, AC3 → `scripts/lib/node-parity.test.mjs` (named tests above, passed; exit via "every gate script and the test config call the parity check"); AC4 → `scripts/lib/node-parity.docs.test.mjs`, passed. No manual residue.
Decisions: AC4's test lives in a `*.docs.test.mjs` file because the unit lane's doc-read-guard forbids reading docs; it runs in the docs lane (not the PR unit gate). `docs/UI-VERIFICATION.md:219` reworded (it described the harness scrub and matched the scan). Unfixed review notes: Electron warn path and direct `nodeParity` calls are not tested separately; the exit-code check is a source-order check as the plan prescribed.
Open point: `npm run check:docs` is red on broken links in `docs/sprints/done/S50/review.md` (cards moved to `docs/asks/done`, story 385 file moved); not caused by this story, not touched.
tiers: D 2 / hard 0 · review default · cycles 1 · agents 5
