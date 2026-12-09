---
id: 350
title: One full flow run per machine at a time
status: done # draft -> ready -> in-progress -> done
kind: debt # feature | debt — debt counts against the profile's tech-debt-limit
created: 2026-12-05
---

## Requirement

As the maintainer I need a second heavy run to wait for the first, so an overlapping run cannot turn a green gate red.

Today ([solution review 2026-12-05](../../architecture/2026-12-05-solution-review.md)): `scripts/flows-all.mjs` has no lock (no `lock` hit). Gate durations were 28, 22, 30 and 29 min in S41, S42, S44, S45 but 82 min in S43; S45's review records `verify:linux` started during the gate. `test-gates` (Load) requires one full run per machine with a lock that frees itself.

## Acceptance Criteria

- [x] **AC1** — A full `npm run ui:flows`, `npm run verify:release` and `npm run verify:linux` take one machine-wide lock; a second run waits and says so.
- [x] **AC2** — A lock whose holder died frees itself (heartbeat, not pid); a unit test seeds a stale lock and sees it taken.
- [x] **AC3** — Two overlapping full runs serialise: a test starts two and sees the second wait.

## Open Questions

<Leave empty. Filled during refine (`/refine <id>`) if the requirement is still
unclear. Must be resolved before status goes to `ready`. Inside a sprint these are put to the
user in the clarification round.>

- ~~Whether `verify:linux` takes the same lock.~~ answered → Decisions (Sprint)

## Decisions (Sprint)

<Leave empty. Filled by `/sprint`'s clarification round and by `/refine <id>` when it runs
inside a sprint: one line per decision the user made, with the answer and why. Empty outside
a sprint.>

- **(User)** Whether `verify:linux` takes the same lock: yes, same machine-wide lock as `ui:flows` and `verify:release`.
- Every `ui:flows` run that selects at least one flow takes the lock, not only the unfiltered one: an `--affected --parallel=4` story run loads the machine as much as a full one, and waiting costs less than a red gate.
- `ui:flow` (one flow) does not take the lock: `verify:release` runs single flows as its own steps, and a single flow is not a heavy run.
- A run started by a lock holder (the `--parallel` children, every `verify:release` step) inherits `Q2L_RUN_LOCK_HELD=1` and skips the lock: otherwise the nested run would wait for its own parent forever.
- The lock lives in `os.tmpdir()` (override `Q2L_RUN_LOCK_DIR`), not in the repo: `/release-check` runs from a throwaway clone and must still meet the sprint's own runs.
- The heartbeat runs in a `worker_threads` worker, not a `setInterval` on the main thread: all three scripts block their main thread in `spawnSync` for minutes, which would starve a main-thread heartbeat and let a live run's lock look dead.
- Heartbeat every 5 s, stale after 60 s without one: a generous margin for a loaded machine, and a dead holder costs a waiter one minute.
- A waiter waits without a time limit and prints who holds the lock (command, pid, start time) when it starts waiting and once a minute; Ctrl-C ends it, and nothing silently gives up.
- `verify:release`/`verify:linux` take the lock first in `main` (after `--status`, which runs nothing and takes none, and before their act/Docker preflight); `ui:flows` takes it after flow selection, before the first seed or child — so the entry-point test needs neither Docker nor a flow run.
- The note-reading rule of `test-gates` (a waiting run reads the holder's green note instead of running again) is out of scope: no AC asks for it, and `verify:release -- --status` already answers "is HEAD verified".
- No CHANGELOG entry: the lock changes nothing a user of the app sees.

## Plan

One small library owns the lock; the three heavy entry points call it; tests prove stale-freeing, serialisation and that each entry point waits.

1. `scripts/lib/run-lock.mjs` — `acquireRunLock({ command, env, dir, heartbeatMs, staleMs, log })` → `release()`.
   - Lock = a directory created atomically (`mkdirSync`, EEXIST = taken) at `Q2L_RUN_LOCK_DIR` or `join(os.tmpdir(), 'q2-launcher-run.lock')`, with `owner.json` `{ token, command, pid, host, startedAt, heartbeatAt }`.
   - Heartbeat from a `worker_threads` worker that rewrites `heartbeatAt` (survives a main thread blocked in `spawnSync`).
   - Stale = `heartbeatAt` older than `staleMs` (pid is never consulted); stealing is race-safe between two waiters.
   - Release on `release()` and on process `exit`; only the owner's token removes the lock.
   - `env.Q2L_RUN_LOCK_HELD === '1'` → no-op; on acquire it sets `process.env.Q2L_RUN_LOCK_HELD = '1'` so children skip.
2. Wire it into `scripts/flows-all.mjs`, `scripts/verify-release.mjs`, `scripts/verify-linux.mjs`.
3. Docs: `docs/UI-VERIFICATION.md` (the "Do not start two `ui:flows`" paragraph) and the header comments of the three scripts.

Order: D1 (library + its tests) → D2 (wiring + entry test + docs).

## Deliverables

- [x] **D1 — machine-wide run lock with a heartbeat, plus its tests.** New `scripts/lib/run-lock.mjs` and `scripts/lib/run-lock.test.mjs` (Vitest, `scripts/**/*.test.mjs` is in the unit lane). No existing lock helper in the repo to reuse.
  - API: `export async function acquireRunLock({ command, env = process.env, dir = env.Q2L_RUN_LOCK_DIR ?? join(tmpdir(), 'q2-launcher-run.lock'), heartbeatMs = 5_000, staleMs = 60_000, pollMs = 1_000, log = console.log })` resolving to `{ release() }`. Env overrides `Q2L_RUN_LOCK_HEARTBEAT_MS` / `Q2L_RUN_LOCK_STALE_MS` for child-process tests.
  - Acquire: `mkdirSync(dir)` (no `recursive`) is the atomic claim; then write `owner.json` `{ token (randomUUID), command, pid, host, startedAt, heartbeatAt }`. A reader that finds the dir without a readable `owner.json` treats its age (dir mtime) as the heartbeat.
  - Wait: while taken and not stale, log once on entering the wait and then every 60 s: `run lock: waiting for <command> (pid <pid>, started <HH:MM:SS>) - <dir>`; log `run lock: acquired after <n>s` when it gets it after waiting.
  - Stale: `Date.now() - heartbeatAt > staleMs`, never a pid check (a live pid with an old heartbeat is stale; a dead pid with a fresh heartbeat is held). Stealing must be race-safe when two waiters see the same stale lock — e.g. `renameSync(dir, dir + '.stale-' + ownToken)` (only one rename of the same source succeeds), then remove the renamed dir and retry `mkdirSync`; a waiter whose rename fails just loops.
  - Heartbeat: a `worker_threads` `Worker` (inline `eval: true` source is fine) that rewrites `heartbeatAt` every `heartbeatMs` while `owner.json`'s token is still ours; it must keep beating while the main thread is blocked (`spawnSync`, `Atomics.wait`). The worker is `unref()`ed so it never keeps the process alive.
  - Release: stop the worker, remove `dir` only if `owner.json` still carries our token; also registered on `process.on('exit')` (synchronous). Idempotent.
  - Nesting: if `env.Q2L_RUN_LOCK_HELD === '1'` return a no-op `{ release() {} }` without touching `dir`; after a real acquire set `process.env.Q2L_RUN_LOCK_HELD = '1'`.
  - Tests (each uses its own temp `dir`, short `heartbeatMs`/`staleMs` such as 100/1000 ms, and spawns children with an env that **deletes `Q2L_RUN_LOCK_HELD`** — the suite itself runs inside `verify:release`, which sets it). Assert order and outcomes, never a duration:
    - "a lock whose heartbeat stopped is taken even though its pid is alive" — seed `dir/owner.json` with `pid: process.pid` and an old `heartbeatAt`; acquire succeeds.
    - "a holder killed mid-run frees the lock by itself" — child acquires, prints `acquired`, is killed (`SIGKILL`); a later acquire succeeds.
    - "two waiters on one stale lock end with exactly one holder".
    - "a holder blocked in a synchronous call keeps its lock" — child acquires, then blocks its main thread (`Atomics.wait`) for 3x `staleMs`; a second acquire in the test stays waiting until the child releases.
    - "two overlapping runs serialise and the second says it waits" — start child A, wait for its `acquired` line, start child B, see B's `run lock: waiting for` line, A releases, B prints `acquired`; B's acquire comes after A's release.
    - "a run inside a lock holder does not take the lock again" — `env: { Q2L_RUN_LOCK_HELD: '1' }` returns at once with the lock held by someone else.
  - Children: `node --input-type=module -e "<import acquireRunLock via file URL; acquire; print; hold>"` — no new fixture script file.

- [x] **D2 — the three heavy runs take the lock; entry-point test; docs.** Uses `acquireRunLock` from `scripts/lib/run-lock.mjs` (D1) — no second lock code. Files: `scripts/flows-all.mjs`, `scripts/verify-release.mjs`, `scripts/verify-linux.mjs`, new `scripts/run-lock-entry.test.mjs`, `docs/UI-VERIFICATION.md`.
  - `flows-all.mjs` `main()`: after `plan.names` is non-empty and `selected` is computed, before the first `seed.mjs` / child spawn: `await acquireRunLock({ command: 'npm run ui:flows ' + args })`. The `--parallel` children inherit `Q2L_RUN_LOCK_HELD=1` through `{ ...process.env }` and skip it. The "nothing to run" exit takes no lock.
  - `verify-release.mjs` `main()`: right after the `--status` branch (which takes no lock), before fetch/merge-tree/snapshot: `await acquireRunLock({ command: 'npm run verify:release' })` (make `main` async if needed). Check that `runNpm`/`run` pass `process.env` through to the steps so they inherit the held flag; if `runnerEnv` replaces the env instead of merging, merge `Q2L_RUN_LOCK_HELD` in.
  - `verify-linux.mjs` `main()`: first statement, before `resolveAct()`/preflight: `await acquireRunLock({ command: 'npm run verify:linux' })`. Replace the header's "never concurrently with `verify:release`" advice with "takes the machine-wide run lock (scripts/lib/run-lock.mjs) shared with `ui:flows` and `verify:release`". Add one header line to the other two scripts saying the same.
  - Test `scripts/run-lock-entry.test.mjs` › "each heavy run waits for the machine-wide lock": the test holds the lock via `acquireRunLock({ dir: <temp> })`, then for each of `node scripts/flows-all.mjs <an existing flow name, e.g. about-release-notes>`, `node scripts/verify-release.mjs`, `node scripts/verify-linux.mjs` spawns it with `Q2L_RUN_LOCK_DIR=<temp>` and `Q2L_RUN_LOCK_HELD` deleted from its env, waits for the `run lock: waiting for` line, then kills it (it is still only waiting, so no grandchildren). One `it` with three spawns, or `it.each` — no Docker, act or Electron needed.
  - `docs/UI-VERIFICATION.md`: rewrite the paragraph ending "Do not start two `ui:flows` invocations on the same root at once" to say `ui:flows`, `verify:release` and `verify:linux` share one machine-wide lock (where it lives, `Q2L_RUN_LOCK_DIR`, heartbeat 5 s / stale 60 s, a second run waits and prints the holder, `ui:flow` and runs inside a holder skip it).

## Model Hints

- D1 → deliverable-hard: the lock is concurrency code whose plausible wrong versions pass a naive test — a main-thread `setInterval` heartbeat goes silent during the scripts' long `spawnSync` steps and lets a second run steal a live lock, and a remove-then-`mkdir` steal lets two waiters both "win" a stale lock.
- D2 → default.
- Review: → default — D1's tests name both wrong implementations (blocked-holder and two-waiters tests), so a default review against those tests suffices.

## Acceptance Tests

- AC1 → unit `scripts/run-lock-entry.test.mjs` › "each heavy run waits for the machine-wide lock" (all three commands, the waiting line is the "says so"); the waiting text itself also in `scripts/lib/run-lock.test.mjs` › "two overlapping runs serialise and the second says it waits".
- AC2 → unit `scripts/lib/run-lock.test.mjs` › "a lock whose heartbeat stopped is taken even though its pid is alive" (seeded stale lock); backed by "a holder killed mid-run frees the lock by itself", "a holder blocked in a synchronous call keeps its lock" and "two waiters on one stale lock end with exactly one holder".
- AC3 → unit `scripts/lib/run-lock.test.mjs` › "two overlapping runs serialise and the second says it waits".

Coverage: AC1 → D2 (+D1) · AC2 → D1 · AC3 → D1. No e2e line: no criterion is a user action in the app.

## Done

Added `scripts/lib/run-lock.mjs`: a machine-wide run lock (directory claim in `os.tmpdir()`, worker-thread heartbeat, staleness by heartbeat only). `ui:flows` (any selected run), `verify:release` and `verify:linux` take it; a second run prints the holder and waits; runs inside a holder skip it via `Q2L_RUN_LOCK_HELD`. Docs in `docs/UI-VERIFICATION.md`.

Change type: chore

Commit message: `350: machine-wide run lock for ui:flows, verify:release, verify:linux`

Verification (narrow gate): `npm run typecheck`, `npm run lint`, `npx vitest run --changed HEAD` green; `npm run check:runner` green after fixes (wait allowlist entry for `lib/run-lock.mjs`, test-kit temp dirs, prettier on four docs of stories 338/339/342/349). No e2e line mapped. Run via Windows node (WSL lacks the rollup binary). Review: PASS (default tier).
AC -> test, all passed: AC1 `run-lock-entry.test.mjs` "each heavy run waits for the machine-wide lock"; AC2 `run-lock.test.mjs` "a lock whose heartbeat stopped is taken even though its pid is alive" (+ killed holder, blocked holder, two waiters); AC3 `run-lock.test.mjs` "two overlapping runs serialise and the second says it waits". No manual residue.

Decisions:

- Worker uses `execArgv: []`; owner.json is written atomically; waiter skips the waiting line for up to 2 s while a fresh claim has no readable owner.json yet.
- Wait-scan allowlist holds counts only, so `lib/run-lock.mjs` got `{sleep: 2, elapsed: 2}` without a reason field.
- Unfixed review notes (accepted): two-waiters test is probabilistic; tiny rename-aside window; Ctrl-C leaves the lock until stale (~60 s); no CHANGELOG entry (nothing user-visible).

tiers: D 3 / hard 1 · review default · cycles 1 · agents 5
