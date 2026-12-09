---
id: 351
title: The release check reuses an unchanged engine instead of needing Docker
status: done # draft -> ready -> in-progress -> done
kind: debt # feature | debt — debt counts against the profile's tech-debt-limit
created: 2026-12-09
---

## Requirement

As the maintainer I need the sprint-end release check to reach its real steps (unit, UI, flows, packaged smoke, dry run) whenever the engine has not changed, so "the sprint ends releasable" is checked instead of stopped by a host prerequisite.

Today ([solution review 2026-12-09](../../architecture/2026-12-09-solution-review.md)): S45, S46 and S47 ended `releasable: NO — engine:build: Docker Desktop not running` (`.git/ai-scrum/trail.md`); `engine:build` is a `gate: true` step (`scripts/lib/verify-release-plan.mjs:34`), so 20 of 23 steps never ran (`.verify-release/last-run.json`). Engine inputs unchanged since 2026-12-04; nothing is reused (`build.sh:53`, `scripts/lib/snapshot.mjs:47`). `release.yml:175`'s cache key omits `engine/patches/**` and `engine/cross/**` (TD-115).

## Acceptance Criteria

- [x] **AC1** — `npm run engine:build` with Docker stopped and a cache entry whose key matches every engine input (engine/UPSTREAM, engine/patches/**, engine/docker/**, engine/cross/**, the build scripts) restores the artefact and exits 0; a unit test proves it with a faked docker that is never called.
- [x] **AC2** — A change to any single one of those inputs changes the key: a unit test per input class.
- [x] **AC3** — On a key miss with Docker unreachable, `engine:build` exits non-zero with a message naming Docker (a `docker info` preflight), and `verify:release` stays red; a unit test proves the miss is never a skip.
- [x] **AC4** — The restored artefact passes `assert-artifacts` inside the `verify:release` snapshot.
- [x] **AC5** — `release.yml`'s `.engine-build` cache key includes `engine/patches/**` and `engine/cross/**`; a workflow guard test fails without them.

## Open Questions

- ~~Where the cache lives (outside the repo, per machine) and how it is pruned.~~ answered → Decisions (Sprint)
- ~~Whether the key is derived from `SOURCE.txt`'s fields (`build.mjs:128-137`) or hashed directly from the files.~~ answered → Decisions (Sprint)
- ~~Alternative left open: a `docker info` preflight alone, if engine inputs turn out to change in most sprints.~~ answered → Decisions (Sprint)

## Decisions (Sprint)

- **Cache location:** `Q2L_ENGINE_CACHE` if set, else `%LOCALAPPDATA%/q2-launcher/engine-cache` on Windows and `${XDG_CACHE_HOME:-~/.cache}/q2-launcher/engine-cache` elsewhere — because `verify:release` checks out a fresh snapshot under `tmpdir()` every run, so only a per-machine directory outside the checkout survives, and the env override lets tests use a temp dir.
- **Pruning:** after every store keep the 3 most recently used entries (a hit touches the entry's mtime) — an entry is ~2 MB of artefacts plus the ~2 MB upstream `.git`, and three covers switching between dev, main and one branch.
- **Key:** sha256 over the sorted list of `relative path + sha256(raw bytes)` of every input file, plus the `--opt` level — hashed from the files, not from `SOURCE.txt`, because `SOURCE.txt` is an output and carries neither `engine/cross/**`, `build.sh` nor the build scripts.
- **Input set:** `engine/UPSTREAM`, `engine/patches/**`, `engine/docker/**`, `engine/cross/**`, `scripts/engine/{build,lib,source-info,engine-cache}.mjs` — the files that reach the container or shape the output; `engine/budgets.json` and `engine/q2l_state_layout.json` are not build inputs.
- **Preflight vs. cache:** take the cache, not a preflight alone — engine inputs changed in bursts (S36–S44) and not at all since 2026-12-04 across S45–S47, so a cache turns most sprint-end checks green while a preflight alone only reports the same NO sooner.
- **Entry content:** `q2pro.js`, `q2pro.wasm`, `SOURCE.txt`, `COPYING` and the upstream checkout's `.git` — `engine:source` (the step right after `engine:build` in `verify:release`) packs from `.engine-build/src`, so a hit without it would only move the red one step down.
- **Scope of the cache:** only the plain release build uses it; `--debug`, `--check-config` and `--patches-dir` always build in Docker — no consumer runs them without Docker, and caching them adds key dimensions for nothing.
- **Integrity:** an entry is written to a temp dir and renamed into place, and a hit is only taken when the entry's `SOURCE.txt` hashes match its artefacts — a killed build or a damaged entry is a miss, never a stale engine.
- **Miss:** a `docker info` preflight replaces `docker --version` and fails with "Docker is not reachable (`docker info` failed) and no cached engine matches key <short key> - start Docker and run npm run engine:build"; `engine:build` stays `gate: true`, so a miss is red, never a skip.
- **First run after this story is a miss:** the key includes `build.mjs` and `engine-cache.mjs`, which this story changes, so one Docker-backed `engine:build` (main checkout or snapshot) seeds the cache — accepted, it is a one-time cost per input change.
- **GitHub release job:** `release.yml` keeps its `.engine-build` cache and does not use the per-machine cache (fresh runner, always a miss); only its key gains `engine/patches/**` and `engine/cross/**` (TD-115's first item).

## Plan

1. `scripts/engine/engine-cache.mjs` (new): `engineInputKey(root, opt)`, `defaultCacheDir(env, platform)`, `lookupEngine(cacheDir, key)`, `storeEngine(cacheDir, key, from)`, `restoreEngine(entry, root)`, `pruneEngineCache(cacheDir, keep = 3)`.
2. `scripts/engine/build.mjs`: `runEngineBuild(argv, { root, docker, cacheDir } = {})` — defaults keep today's behaviour; for a plain release build compute the key, restore on a hit and return before any docker call; on a miss run `docker info` (fail naming Docker), build as today, then store + prune.
3. `.github/workflows/release.yml` cache key + `scripts/workflows.test.mjs`; `docs/TECH-DEBT.md` TD-115 loses its first item.
4. `docs/systems/replays-module.md` engine-build line names the cache.

Order: D1 → D2 → D3. Everything stays in `scripts/` and the workflow; no app code, no IPC, no UI.

## Deliverables

- [x] D1 — **Engine cache module.** New `scripts/engine/engine-cache.mjs` plus `scripts/engine/engine-cache.test.mjs` (use `installTempDir` from `src/test-support/temp-dir.ts`, as `scripts/engine/engine-inputs.test.mjs` does). Exports:
  - `ENGINE_INPUTS` and `engineInputKey(root, opt)`: walk `engine/UPSTREAM`, `engine/patches/**`, `engine/docker/**`, `engine/cross/**` and `scripts/engine/{build,lib,source-info,engine-cache}.mjs` under `root`; key = sha256 of the sorted lines `<posix relative path> <sha256(raw bytes)>` plus `opt:<opt>`. A missing required file (UPSTREAM, Dockerfile, build.sh) throws.
  - `defaultCacheDir(env = process.env, platform = process.platform)`: `env.Q2L_ENGINE_CACHE`, else Windows `join(env.LOCALAPPDATA, 'q2-launcher/engine-cache')`, else `join(env.XDG_CACHE_HOME || join(homedir(), '.cache'), 'q2-launcher/engine-cache')`.
  - `storeEngine(cacheDir, key, { artefactDir, licenceFile, upstreamGitDir })`: copies `q2pro.js`, `q2pro.wasm`, `SOURCE.txt` (from `artefactDir`), `COPYING`, and `upstreamGitDir` as `src.git/` into `<cacheDir>/<key>.tmp-<pid>`, then `renameSync` to `<cacheDir>/<key>` (replace an existing entry).
  - `lookupEngine(cacheDir, key)`: the entry path when every file exists and `SOURCE.txt`'s artefact hashes match (`parseSourceInfo`, `sha256`, `ARTEFACTS` from `./source-info.mjs`), else `null`; touches the entry's mtime on a hit.
  - `restoreEngine(entry, root)`: copies artefacts + `SOURCE.txt` to `resources/engine/`, `COPYING` to `resources/licenses/q2pro/COPYING`, `src.git/` to `.engine-build/src/.git` (replacing any existing one).
  - `pruneEngineCache(cacheDir, keep = 3)`: removes all but the `keep` newest entry dirs by mtime; ignores `*.tmp-*` of other pids younger than an hour.
  - Tests: one key-change test per input class (UPSTREAM, a patch edited, a patch added, Dockerfile, build.sh, cross ini, each build script, opt); a damaged entry (wasm byte flipped) is a miss; a half-written `*.tmp-*` dir is never a hit; prune keeps the 3 newest; a restore into a fresh temp root (no `resources/engine`, no `.engine-build`) passes `checkEngineArtifacts` from `scripts/engine/assert-artifacts.mjs` and `buildSourceTarball` from `scripts/engine/source-tarball.mjs` succeeds against the restored `.git` (seed it with a real one-commit `git init` repo whose commit is written into the temp `engine/UPSTREAM`).
- [x] D2 — **`engine:build` uses the cache; a miss without Docker is red.** Touches `scripts/engine/build.mjs`, `scripts/engine/build.test.mjs`, `docs/systems/replays-module.md`.
  - Signature `runEngineBuild(argv, { root = ROOT, docker = spawnDocker, cacheDir = defaultCacheDir() } = {})`; replace every `ROOT` use inside with `root`; `docker(args, opts)` keeps its current spawn semantics as the default.
  - Plain release build (no `--debug`, no `--check-config`, no `--patches-dir`): `key = engineInputKey(root, args.opt)`; `lookupEngine` hit → `restoreEngine`, log `engine: restored from cache <key.slice(0,12)>` and return `{ restored: true, wasmBytes }` without calling `docker`.
  - Otherwise / on a miss: replace the `docker --version` check with `docker(['info'])`; on `error` or non-zero status throw `Docker is not reachable (docker info failed) and no cached engine matches key <short key> - start Docker and run npm run engine:build` (for non-cached modes without the key part). Build as today; after a successful plain release build `storeEngine(cacheDir, key, { artefactDir: join(root,'resources/engine'), licenceFile: join(root,'resources/licenses/q2pro/COPYING'), upstreamGitDir: join(root,'.engine-build/src/.git') })`, then `pruneEngineCache(cacheDir)`. A store failure logs a warning and does not fail the build.
  - Tests in `build.test.mjs` (temp root with fake engine inputs, a temp `cacheDir` passed in, a `vi.fn()` docker): a seeded matching entry restores and the fake docker is never called; with an empty cache and a docker whose `info` returns status 1, `runEngineBuild` throws a message matching `/Docker/`, docker was called only with `['info']`, and `resources/engine/q2pro.wasm` does not exist; `--debug` with a seeded entry still calls `docker info`.
  - `docs/systems/replays-module.md` line on the engine build: add that a plain release build is restored from the per-machine engine cache (`Q2L_ENGINE_CACHE`, keyed on every engine input) when its key matches, and that a miss needs Docker.
- [x] D3 — **release.yml's engine cache key covers patches and cross files.** Touches `.github/workflows/release.yml`, `scripts/workflows.test.mjs`, `docs/TECH-DEBT.md`.
  - Key becomes `engine-build-${{ hashFiles('engine/UPSTREAM', 'engine/patches/**', 'engine/docker/**', 'engine/cross/**') }}`; adjust the step comment above it to say every engine input keys it.
  - In the test `build-engine builds the engine once and uploads the artefacts, the Q2PRO licence and the source tarball`, replace the exact-key expectation with one asserting the key's `hashFiles(...)` includes each of `engine/UPSTREAM`, `engine/patches/**`, `engine/docker/**`, `engine/cross/**`.
  - TD-115 row: drop "the `build-engine` cache key omits `engine/patches/**`", keep its other two items.

## Model Hints

All Ds default tier — the stale-engine risk is local only (the GitHub release job never reads the per-machine cache) and every input class has its own key test.

Review: → default

## Acceptance Tests

- AC1 → unit `scripts/engine/build.test.mjs` › "a matching cache entry restores the engine without calling docker"
- AC2 → unit `scripts/engine/engine-cache.test.mjs` › "changing any engine input changes the key" (one `test.each` row per input class: UPSTREAM, patch edited, patch added, Dockerfile, build.sh, cross ini, each build script, opt)
- AC3 → unit `scripts/engine/build.test.mjs` › "a cache miss with Docker unreachable fails naming Docker and writes no engine"; the "stays red" half is the existing `scripts/verify-release.test.mjs` › "a failing engine step turns the run red; an engine build that cannot run (no Docker) is red too"
- AC4 → unit `scripts/engine/engine-cache.test.mjs` › "a restored engine passes the artefact check and packs its source in a fresh checkout"
- AC5 → unit `scripts/workflows.test.mjs` › "build-engine builds the engine once and uploads the artefacts, the Q2PRO licence and the source tarball" (key assertion extended)

Coverage: AC1 → D2 · AC2 → D1 · AC3 → D2 (+ existing plan test) · AC4 → D1 · AC5 → D3. No criterion is a user action on the app surface, so no e2e line.

## Done

`engine:build` now keys a per-machine cache (`Q2L_ENGINE_CACHE`, default under LOCALAPPDATA / XDG cache, 3 entries kept) on a hash of every engine input and restores a matching plain release build without Docker; a miss runs a `docker info` preflight and fails naming Docker (still a gate, never a skip). `release.yml`'s `.engine-build` key now includes `engine/patches/**` and `engine/cross/**` (TD-115 item dropped).

Change type: build

Commit: 351: engine:build restores an unchanged engine from a per-machine cache, miss without Docker is red; release.yml key covers patches and cross

Verification (narrow gate, run via powershell): typecheck, lint, prettier green; `vitest run --changed HEAD` 49 tests green plus build, engine-cache, workflows, verify-release files 68 tests green. No e2e (no app surface); build skipped (scripts only). Review: clean-agent PASS, no blockers.
AC -> test, all passed: AC1 build.test.mjs "a matching cache entry restores the engine without calling docker"; AC2 engine-cache.test.mjs "changing any engine input changes the key"; AC3 build.test.mjs "a cache miss with Docker unreachable fails naming Docker and writes no engine" + verify-release.test.mjs "a failing engine step turns the run red..."; AC4 engine-cache.test.mjs "a restored engine passes the artefact check and packs its source in a fresh checkout"; AC5 workflows.test.mjs "build-engine builds the engine once...". No manual residue.

Decisions: unfixed review notes, all minor: the half-written tmp-dir test is weak; `touch on hit` and an old foreign tmp dir prune are untested; build.test.mjs uses raw mkdtempSync without cleanup; a failed store leaves its tmp dir until the next prune; the dated solution review still names the TD-115 omission. `pruneEngineCache` takes an injectable `now`; `lookupEngine` also requires `src.git/`. The first run after this story is a cache miss and needs Docker once.

tiers: D 3 / hard 0 · review default · cycles 1 · agents 5
