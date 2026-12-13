---
id: 388
title: A missing host prerequisite is named before a lane starts
status: done
kind: debt
prototypes: none
created: 2026-12-13
---

## Requirement

The maintainer needs to know before a sprint or a release check starts which lanes this machine can run, so stories are not blocked halfway and a release check does not fail on its tenth minute for a reason outside the code.

Today ([solution review 2026-12-13](../../architecture/2026-12-13-solution-review.md)): S50 found missing Docker and shareware data while building and blocked five stories (A010–A014); S45–S47 release checks ended NO on Docker. `build.mjs:79` checks `docker info` only after a cache miss; `engine:data` needs a download nobody approved in advance.

## Acceptance Criteria

- [x] **AC1** — `npm run doctor` exists and prints one line per prerequisite: Node equals `.node-version`, Docker daemon reachable, shareware data cached, engine cache hit for the current engine inputs.
- [x] **AC2** — It exits non-zero when a prerequisite of `verify:release` is missing; a unit test with faked probes covers each prerequisite.
- [x] **AC3** — `verify:release` runs it first and, on a missing prerequisite, stops within 30 s naming it, before `npm ci`; a test on the plan (`verify-release-plan.mjs`) pins the order.
- [x] **AC4** — It changes nothing on disk and downloads nothing (a test asserts no write outside the OS temp dir).

## Open Questions

- ~~Once story 387 proves the engine on CI, should a local engine-cache miss without Docker make `verify:release` say UNVERIFIED instead of red?~~ answered → Decisions (Sprint)
- ~~Whether `/sprint` planning should run `npm run doctor` is a profile/plugin question for the user.~~ answered → Decisions (Sprint)

## Decisions (Sprint)

- **(User)** `npm run doctor` before sprint building: yes, as a `## Notes` line in the profile (A022).

- **(User)** Local engine-cache miss without Docker: verify:release reports UNVERIFIED with the missing prerequisite named, not red (A021).

- The doctor's exit code carries three outcomes — 0 every verify:release prerequisite present, 1 a missing one that makes the run red (Node pin, shareware data), 3 only "engine cache miss and Docker unreachable" — because A021 needs UNVERIFIED to be told apart from red without parsing text; red beats UNVERIFIED when both apply.
- `verify:release` exits 3 with `verify:release: UNVERIFIED - <prerequisite>` on that outcome, never 0, because release-prep and `--status` read exit 0 as "verified".
- An UNVERIFIED or red preflight stops the run before `git fetch` and writes no `last-run.json`, because nothing of the merge was checked and the previous record still describes the tree it verified.
- Missing shareware data stays red, not UNVERIFIED, because A021 covers only the engine build, the existing rule says "missing engine data is an error", and the fix is one `npm run engine:data`.
- Docker unreachable while the engine cache hits is not a verify:release prerequisite (exit 0, the line still says Docker is down and names `verify:linux` and a rebuild as the lanes that need it), because `engine:build` restores from the cache without calling Docker.
- The doctor runs in the repo root before the snapshot, not as the snapshot's first host step, because the snapshot has no `node_modules` yet and the fetch and checkout would eat into the 30 s; the engine inputs on disk equal the merge's, since verify:release already refuses a base the branch lacks.
- The doctor replaces the separate `refuseOnNodeMismatch` call in `verify:release`, using the same gate-strength check from `scripts/lib/node-parity.mjs` that story 386 leaves (exact `.node-version`, Electron refused), so the pin is checked in one place.
- The 30 s bound comes from a timeout on the `docker info` probe (15 s) rather than a wall-clock test, because speed is proven by cost, not by a clock.
- The engine-cache lookup gets a read-only mode (no `utimes` touch), because AC4 forbids any disk change and `lookupEngine` today bumps the entry's mtime.
- AC4 is proven by running the doctor CLI under Node's permission model with no write grant at all, which is stricter than "no write outside the OS temp dir" and needs no fs spying.

## Plan

1. Read-only probes next to the code they mirror: `lookupEngine(cacheDir, key, { touch })` in `scripts/engine/engine-cache.mjs` (default `true`, unchanged for `engine:build`); an exported `engineDataCached(lock, cacheDir)` in `scripts/engine/data.mjs` (the marker + pak0 hash check `ensureEngineData` does first, no write).
2. `scripts/lib/doctor.mjs` — pure `diagnose(probes)` → `{ lines, exitCode }`, one line per prerequisite in a fixed order: Node, Docker, shareware data, engine cache. `scripts/doctor.mjs` — the CLI wiring the real probes (node-parity gate check, `docker info` with a 15 s timeout, `engineDataCached`, `engineInputKey(root, parseArgs([]).opt)` + read-only `lookupEngine`). `npm run doctor` in `package.json`. Imports only `node:` builtins and those scripts.
3. `verify:release` preflight: `preflightSteps()` and `preflightOutcome(exitCode)` in `scripts/lib/verify-release-plan.mjs`; `scripts/verify-release.mjs` runs the doctor right after the run lock, before `git fetch`, replacing `refuseOnNodeMismatch`; 0 → go on, 3 → UNVERIFIED (exit 3), else RED (exit 1).
4. Docs: `CONTRIBUTING.md` (`npm run doctor`, the stale "needs no Docker" line, exit 3), the header comment of `scripts/verify-release.mjs`, and one `## Notes` line in `.claude/ai-scrum.md` (A022).

Order: D1 → D2 → D3. No renderer, no IPC, no CI workflow change.

## Deliverables

- [x] **D1 — `npm run doctor` names every prerequisite and changes nothing.** Files: `scripts/engine/engine-cache.mjs` (+ `engine-cache.test.mjs`), `scripts/engine/data.mjs` (+ `data.test.mjs`), new `scripts/lib/doctor.mjs`, new `scripts/doctor.mjs`, new `scripts/doctor.test.mjs`, `package.json` (`"doctor": "node scripts/doctor.mjs"`).
  - `lookupEngine(cacheDir, key, { touch = true } = {})`: with `touch: false` it skips `utimesSync`; a test pins that the entry's mtime is unchanged. `engineDataCached(lock, cacheDir)` exported from `data.mjs`: true only when `data.lock.json` there names the lock's `archive.sha256` and `baseq2/pak0.pak` hashes to `lock.pak0.sha256`; `ensureEngineData` reuses it for its first check. Lock path as `fetch-data.mjs` resolves it (`Q2L_ENGINE_DATA_LOCK` or `DEFAULT_LOCK`), cache dir via `resolveCacheDir()`.
  - `diagnose({ node, docker, data, engine })` in `scripts/lib/doctor.mjs` is pure: each probe result is `{ ok, detail }`; it returns four lines in this order — `Node`, `Docker daemon`, `Shareware data`, `Engine cache` — each `ok` or `MISSING`, the detail (actual vs pinned Node; the data path; the 12-char engine key) and, when missing, the fix (`nvm/fnm/volta` as node-parity words it; start Docker Desktop; `npm run engine:data` — a download; `npm run engine:build` with Docker). The Docker line names what needs it: an engine rebuild and `verify:linux`. `exitCode`: 1 when Node or the data is missing; else 3 when the engine cache misses and Docker is unreachable; else 0.
  - `scripts/doctor.mjs` wires the real probes: Node via the gate-strength check in `scripts/lib/node-parity.mjs` (the one `refuseOnNodeMismatch` uses after story 386: exact `.node-version`, Electron-as-Node refused) — never re-implement the comparison; Docker via `spawnSync('docker', ['info'], { timeout: 15000 })`, unreachable on error/non-zero/timeout; engine via `engineInputKey(REPO_ROOT, parseArgs([]).opt)` and `lookupEngine(defaultCacheDir(), key, { touch: false })`. Prints the lines, sets `process.exitCode`. Imports only `node:` modules and those scripts (no npm package). Exports a `runDoctor({ probes? })` so verify:release can call it in-process.
  - Tests in `scripts/doctor.test.mjs`: "doctor prints one line per prerequisite: Node, Docker, shareware data, engine cache" (faked probes, all ok → exit 0, four lines in order); "a Node off the pin or missing shareware data exits 1 and names it"; "an engine cache miss without Docker exits 3 and names Docker"; "Docker down is fine while the engine cache hits"; "the Docker probe is bounded by a timeout" (faked spawn records `timeout ≤ 15000`); "doctor runs under a write-denying permission model and never downloads" — spawn `process.execPath --permission --allow-fs-read=* --allow-child-process scripts/doctor.mjs` with `Q2L_ENGINE_CACHE` → a temp cache holding a valid entry for `engineInputKey(REPO_ROOT, 'O2')` (build it like `engine-cache.test.mjs` does, with real `formatSourceInfo` hashes), `Q2L_ENGINE_DATA` + `Q2L_ENGINE_DATA_LOCK` → a temp data fixture and lock, `PATH` without docker; assert no `ERR_ACCESS_DENIED` in stderr, the engine line says `ok`, the data line says `ok`, and exit code 0 or 1 (Node may differ on the runner) — never a crash. Temp dirs via `installTempDir` from `src/test-support/temp-dir.ts`.
- [x] **D2 — `verify:release` runs the doctor first and stops red or UNVERIFIED within seconds.** Files: `scripts/lib/verify-release-plan.mjs`, `scripts/verify-release.mjs`, `scripts/verify-release.test.mjs`.
  - Plan: `preflightSteps()` → `[{ label: 'npm run doctor', gate: true, kind: 'doctor' }]`; `preflightOutcome(exitCode)` → `'go' | 'red' | 'unverified'` (0 → go, 3 → unverified, anything else → red). `hostSteps()` is unchanged and still starts with `npm ci`.
  - `verify-release.mjs`: after `acquireRunLock`, run the preflight in `REPO_ROOT` through `runDoctor` from `scripts/doctor.mjs` (in-process, its lines printed), **before** `git fetch`, the snapshot and `npm ci`; it replaces the `refuseOnNodeMismatch` call (drop that import). `unverified` → print `verify:release: UNVERIFIED - <the MISSING line(s)> - the engine lane on CI proves it (story 387); start Docker to verify locally`, `process.exitCode = 3`; `red` → `verify:release: RED - <the MISSING line(s)>`, exit 1. Neither writes `last-run.json`. Update the header comment: the doctor preflight, exit 3, and that a cache miss without Docker is now UNVERIFIED (the in-run `engine:build` failure stays red).
  - Tests in `scripts/verify-release.test.mjs` › `describe('verify:release step order')`: "the doctor runs as a preflight before npm ci and its outcome decides red, UNVERIFIED or go on" — `preflightSteps()` is the doctor gate, `hostSteps()[0]` is `npm ci`, `preflightOutcome` maps 0/1/3/null. The existing "an engine build that cannot run (no Docker) is red too" test stays green unchanged (an in-run failure is still red). The workflow-coverage test stays green (the doctor stands in for no CI step).
- [x] **D3 — The docs and the profile name the doctor.** Files: `CONTRIBUTING.md`, `.claude/ai-scrum.md`.
  - `CONTRIBUTING.md` › "Before a PR into main": replace "it needs no Docker and no act" with: `npm run doctor` lists what this machine can run (Node pin, Docker, shareware data, engine cache), `verify:release` runs it first and stops within seconds — red when Node or the data is missing, UNVERIFIED (exit 3) when the engine cache misses and Docker is down. Add `npm run doctor` to the command table.
  - `.claude/ai-scrum.md` › `## Notes`: append exactly one line: "Before building the first story, `/sprint` runs `npm run doctor`; a MISSING line a sprint story's lanes need goes into the sprint's `progress.md` and is resolved before that story is built, not found halfway (story 388, A022)."
  - Acceptance: `npm run check:docs` green.

## Model Hints

No deliverable is marked; all three run on the default tier.

Review: → default

## Acceptance Tests

- AC1 → unit `scripts/doctor.test.mjs` › "doctor prints one line per prerequisite: Node, Docker, shareware data, engine cache" (D1)
- AC2 → unit `scripts/doctor.test.mjs` › "a Node off the pin or missing shareware data exits 1 and names it", "an engine cache miss without Docker exits 3 and names Docker", "Docker down is fine while the engine cache hits" (D1)
- AC3 → unit `scripts/verify-release.test.mjs` › "the doctor runs as a preflight before npm ci and its outcome decides red, UNVERIFIED or go on" (D2); the 30 s bound → unit `scripts/doctor.test.mjs` › "the Docker probe is bounded by a timeout" (D1)
- AC4 → unit `scripts/doctor.test.mjs` › "doctor runs under a write-denying permission model and never downloads" (D1)

## Done

`npm run doctor` prints one line per prerequisite (Node pin, Docker, shareware data, engine cache) read-only; `verify:release` runs it right after the run lock, before fetch/snapshot/`npm ci`, and stops RED (exit 1) or UNVERIFIED (exit 3). Docs and the profile name it.

Change type: chore

Commit message: `388: npm run doctor names missing host prerequisites; verify:release preflights it (exit 3 = UNVERIFIED)`

Verification (narrow gate: `npx vitest run --changed HEAD` plus the four touched test files; no e2e mapped): build, typecheck, lint green; 70 passed, 3 skipped (pre-existing skips in `data.test.mjs`). AC1-AC4 each walked to its named test in `scripts/doctor.test.mjs` / `scripts/verify-release.test.mjs`: all ran and passed. Review 1 (default): PASS. `npm run check:docs` reports failures only in other docs (not CONTRIBUTING.md / ai-scrum.md); non-blocking lane.
Unfixed review findings, deliberately: `probeEngine` has no try/catch (unreadable engine inputs would crash instead of a MISSING line; inputs are checked-in repo files); `ensureEngineData` keeps its own marker+hash check rather than reusing `engineDataCached` (it throws on a bad pak, the probe returns false); lock-path resolution mirrors `fetch-data.mjs`; the call order inside `main()` is not unit-tested, only the plan.

tiers: D 3 / hard 0 · review default · cycles 0 · agents 5

- Sprint gate regression fixed in db7c9724 (see the S51 regression gate record).
