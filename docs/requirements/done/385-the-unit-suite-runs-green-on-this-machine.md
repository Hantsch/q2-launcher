---
id: 385
title: The unit suite runs green on the maintainer's machine
status: done
kind: debt
prototypes: none
created: 2026-12-13
---

## Requirement

The S50 regression gate ran `npm run check:runner` under Electron's bundled Node 24.22.1, because the
machine has Node 22.14 and the runner refuses a major mismatch. Four tests fail there and are not in
the sprint's diff; it is unknown whether they also fail on a real Node 24.22.1. The local gate has to
give the same answer as CI.

## Acceptance Criteria

- [x] **AC1** — On the maintainer's machine `npm run check:runner` runs on the pinned Node without a shim.
- [x] **AC2** — Each of these is green there, or fixed at its cause:
      `src/architecture.test.ts` (oxlint builtins — Electron lists `electron/js2c/browser_init`),
      `src/main/services/unlock/verify.test.ts` (BoringSSL `NO_DEFAULT_DIGEST` on `sign(null, …, rsa)`),
      `scripts/engine/source-tarball.test.mjs` (EPERM removing `.engine-build` in %TEMP%),
      `src/test-support/temp-dir.test.ts` ("Path is a directory" on a junction TEMP).

## Plan

Triage: trivial. The S50 reds came from the runtime and not from the code. At refine time
(2026-12-13), on real Node 24.22.1 with no shim, `npx vitest run` on the four files gave 62/62 green,
and `npm run check:runner` passed audit, typecheck, lint and `npm test` (251 s, the four files
included). The only red was `format:check`, on five uncommitted sprint card files
(`docs/asks/done/A010–A014`), and that is not this story's code. The story is reduced to
proving this at build time and recording it.

1. On the sprint commit that holds the formatted card files, run `npm run check:runner` on
   Node 24.22.1 (`node --version`, no PATH shim, no `ELECTRON_RUN_AS_NODE`).
2. Record the summary lines and the four files' results under `## Done`.
3. If one of the four is red on the real Node, fix it at its cause in that file or its subject.
   It is then a real defect and is not waved through as environmental.

## Deliverables

- **D1 — The gate on the pinned Node, recorded.** Run `npm run check:runner` with Node 24.22.1 on
  PATH (check `node --version` and that `process.versions.electron` is unset). Do this after
  the sprint's moved card files `docs/asks/done/A010…A014` are prettier-formatted and committed
  by the sprint (run `npx prettier --write docs/asks/done` first if they are still unformatted).
  Expected: every step `passed`, and these four green: `src/architecture.test.ts`,
  `src/main/services/unlock/verify.test.ts`, `scripts/engine/source-tarball.test.mjs`,
  `src/test-support/temp-dir.test.ts`. Write the summary lines plus `node --version` under
  `## Done`. If any of the four is red, fix it at its cause in that test or its subject; do not
  quarantine it, skip it or add a platform branch. Files: this story file only, unless a test is red.

## Model Hints

- No deliverable-hard.
- Review: → default

## Acceptance Tests

- AC1 → gate run `npm run check:runner` (profile `test`) on Node 24.22.1. Its existing guard
  `refuseOnNodeMismatch` (`scripts/check-runner.mjs`) refuses a mismatched major. Story 386's
  `scripts/lib/node-parity.test.mjs` pins the refusal of Electron's Node and of a patch
  mismatch. Manual residue for the "maintainer's machine" part: which runtime is installed is a
  fact of one specific host, not code behaviour, so the evidence is the run recorded under `## Done`.
- AC2 → unit `src/architecture.test.ts`, `src/main/services/unlock/verify.test.ts`,
  `scripts/engine/source-tarball.test.mjs`, `src/test-support/temp-dir.test.ts` (existing, all
  tests in each file), run inside the AC1 gate.

## Open Questions

## Decisions (Sprint)

- Triage trivial, one proving deliverable: the four tests passed on real Node 24.22.1 at refine time, so there is no cause left to fix.
- AC1's "machine" part is a recorded run, not a new test: the refusal code path is story 386's scope, and a test that only names this host would be padding.
- `format:check` red on `docs/asks/done/A010–A014` stays out of 385's diff: those are the sprint's uncommitted card moves, and they are formatted when the sprint commits them.

## Done

Change type: test
Commit message: `385: record unit suite green on pinned Node 24.22.1`
Summary: no code change; the gate was proven on real Node 24.22.1 (no shim, `process.versions.electron` unset).
Verification (narrow gate = `npm run check:runner`, the profile `test`; no source files changed, so `test-story` has nothing to select):

- node v24.22.1 (checked by the verify agent: `node --version`, electron version unset); audit, format:check, typecheck, lint, `npm test` all passed (239 s). Vitest: 762 files passed, 1 skipped; 9011 tests passed, 28 skipped; 237.77 s.
- AC1: gate run on the pinned Node recorded above; manual residue (which runtime is installed on the maintainer's machine) -> A023.
- AC2: `src/architecture.test.ts` (46), `src/main/services/unlock/verify.test.ts` (9), `scripts/engine/source-tarball.test.mjs` (4), `src/test-support/temp-dir.test.ts` (3) all ran and passed inside the gate.
- format:check was green with A010-A014 uncommitted; `prettier --write` was not needed.

### Decisions

- Prettier was not run on the sprint's card files (green without it); they stay untouched.

tiers: D 1 / hard 0 · review default · cycles 0 · agents 3
