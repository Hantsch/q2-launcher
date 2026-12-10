---
id: 346
title: Test temp paths are canonical and the zone is pinned in the test config
status: done # draft -> ready -> in-progress -> done
kind: debt # feature | debt — debt counts against the profile's tech-debt-limit
created: 2026-12-02
---

## Requirement

A unit test must pass on any Windows TEMP: an 8.3 short name, a junction, or a long path. It must also pass in any zone. Otherwise the path class that broke S37's release check comes back.

Today ([solution review 2026-12-02](../../architecture/2026-12-02-solution-review.md)):

- 93 test files call `mkdtemp` directly (83 under `src/`, 10 under `scripts/`), and 95 of 111 temp-using tests never canonicalise.
- `installTempDir` (`src/test-support/temp-dir.ts:15`) does not canonicalise.
- `vitest.config.ts` pins no TZ; only `verify-release.mjs:116` does.

## Acceptance Criteria

- [x] **AC1** — `src/test-support/temp-dir.ts` returns paths resolved with `fs.realpathSync.native` / `fs.promises.realpath`; its test proves it with a junction under TEMP.
- [x] **AC2** — A guard test fails when a test file outside `src/test-support/` calls `mkdtemp` or `os.tmpdir()`; a search for those calls in test files outside the helper returns nothing.
- [x] **AC3** — `vitest.config.ts` sets `process.env.TZ` at the top; a guard test fails when it is removed.
- [x] **AC4** — `npm run check:runner` (story 345) exits 0 with TEMP set to its 8.3 short form.

## Open Questions

- ~~Should the guard also cover `scripts/**/*.test.mjs`, or only `src/`?~~ answered -> Decisions (Sprint)
- ~~Which product paths get an explicit junction or 8.3 test instead? AC1 only covers the helper.~~ answered -> Decisions (Sprint)

## Decisions (Sprint)

- Guard scope: every `*.test.*` / `*.spec.*` file under `src/`, `scripts/` and `tests/` (perf and docs lane files included), except `src/test-support/` and the guard file itself — they all run under the same `runnerEnv` TEMP, and `scripts/*.test.mjs` already import from `src/test-support/`.
- Explicit product-path test: one, at the S37 site — the mods update job given a game dir reached through a junction (`src/main/modules/mods/update-job.ts:490` realpaths it); a wider survey of product paths belongs to the `/test-review all` the solution review commissions after story 345, not to this story.
- AC4 timing: story 345 is built after this one in S40, so AC4 is proven at the sprint gate by `npm run check:runner` (whose `runnerEnv` TEMP is the 8.3 short form, junction where the volume has none); this story's last D runs the same proof ahead with `npm test` under that TEMP.
- Zone value: `UTC` — the zone `runnerEnv` already sets, under which `verify:release` is green today.
- Both guards live in `scripts/test-kit.test.mjs`, the existing home of the test-kit rules (`docs/ARCHITECTURE.md` § Testing), not in a new file.
- Migration is ratcheted: the guard starts with a frozen list of today's offenders; each migration D removes its files from it, and the guard also fails on a listed file that no longer offends, so the list can only shrink.
- Helper API stays minimal: `installTempDir` (per test), `makeTempDir` / `makeTempDirSync` (caller-owned, for `beforeAll` and inline uses) and `removeTempDir` — a temp _file_ path becomes a file inside such a dir, so no separate file-path helper.

## Plan

1. **Helper (D1):** `src/test-support/temp-dir.ts` canonicalises every dir it makes (`realpath` / `realpathSync.native`), adds `makeTempDir`, `makeTempDirSync`, `removeTempDir`, and carries the migration rules in its doc comment. `temp-dir.test.ts` proves canonical paths with TEMP pointed at a junction. `docs/ARCHITECTURE.md` § Testing names the rule.
2. **Zone (D2):** `process.env.TZ = 'UTC'` as the first statement of `vitest.config.ts` (docs/perf configs import it); guard in `scripts/test-kit.test.mjs`.
3. **Guard (D3):** `scripts/test-kit.test.mjs` fails on `mkdtemp(` / `mkdtempSync(` / `tmpdir()` in a test file outside `src/test-support/`, minus a frozen `PENDING_TEMP_MIGRATION` list of today's 104 offenders (ratchet).
4. **Migration (D4–D15):** 12 mechanical Ds of 6–11 test files each, grouped by directory; each swaps direct temp calls for the helper and deletes its entries from the pending list. D9 (mods) also adds the explicit junction test for the update job.
5. **Close (D16):** delete the pending list (guard is now absolute), then run `npm test` with TEMP/TMP set to a non-canonical form (8.3 short, junction fallback) — the pre-proof of AC4.

Order: D1 → D2 → D3 → D4…D15 (any order) → D16. Everything stays in the test layer; no product code changes. Change type: `test`. No CHANGELOG entry (nothing user-visible); no `docs/systems/` doc covers the test kit.

## Deliverables

**Migration rules (each of D4–D15 applies them; D1 writes them into the doc comment of `src/test-support/temp-dir.ts`, so a migration D reads them there):** per-test dir (`beforeEach` mkdtemp + `afterEach` rm) → `installTempDir(prefix)` at describe/file level; `beforeAll` or inline mkdtemp → `await makeTempDir(prefix)` / `makeTempDirSync(prefix)` with `removeTempDir(dir)` where the old code removed it, keeping the same lifecycle (never turn a shared `beforeAll` dir into a per-test one); a file path `join(tmpdir(), 'name-uuid.json')` → `join(dir(), 'state.json')` inside an `installTempDir`, dropping its own cleanup; a path that is never created (`join(tmpdir(), 'q2l-strict', 'game')`) → under a helper dir. Remove now-redundant local `realpath(...)` wraps and their "canonical: runner tmpdir is 8.3" comments, and unused `node:os` / `mkdtemp` / `rm` imports. A test that only _mentions_ `mkdtemp` in a comment needs no change. `.mjs` tests import the helper by relative path (e.g. `../src/test-support/temp-dir.ts`, as `scripts/design-reference.test.mjs` already imports a `.ts` module). Each migration D ends with its files deleted from `PENDING_TEMP_MIGRATION` in `scripts/test-kit.test.mjs` and `npx vitest run <its files> scripts/test-kit.test.mjs` green.

- [x] D1 — Canonical temp-dir helper. `src/test-support/temp-dir.ts`: `installTempDir(prefix)` returns `await realpath(await mkdtemp(join(tmpdir(), prefix)))`; add `makeTempDir(prefix): Promise<string>` (same, caller removes), `makeTempDirSync(prefix): string` (`realpathSync.native(mkdtempSync(...))`), `removeTempDir(dir)` (the existing `rm` with `maxRetries: 5, retryDelay: 50`, reused by `installTempDir`'s `afterEach`). The file's doc comment states the invariant (every test temp path is its own realpath, because product code realpaths and hashes paths and a runner TEMP is an 8.3 name or junction) and the migration rules above, verbatim. Test in `src/test-support/temp-dir.test.ts`: a describe that, in `beforeAll`, creates a real dir under the OS temp, a junction to it (`symlinkSync(real, link, 'junction')`; on Linux the type is ignored and a dir symlink results) and points `TEMP`, `TMP` and `TMPDIR` at the link (restored in `afterAll`), then, in `it('every dir the kit makes is its own realpath when TEMP is a junction')`, asserts the dir from `installTempDir` and from `makeTempDir` / `makeTempDirSync` equals `realpathSync.native(itself)` and does not start with the link path. Keep the two existing tests. `docs/ARCHITECTURE.md` § Testing: the "Prefer real temp dirs" bullet says temp dirs come only from `src/test-support/temp-dir.ts`, canonical, enforced by `scripts/test-kit.test.mjs`, and that tests run in TZ=UTC. Files: `src/test-support/temp-dir.ts`, `src/test-support/temp-dir.test.ts`, `docs/ARCHITECTURE.md`.
- [x] D2 — Zone pinned. `vitest.config.ts`: first statement after the imports is `process.env.TZ = 'UTC'` with a one-line comment why (tests run in the runner's zone on every machine; `vitest.docs.config.ts` and `vitest.perf.config.ts` import this file, so they inherit it). Guard in `scripts/test-kit.test.mjs`, `it('the unit config pins the zone before it builds the config')`: reads `vitest.config.ts` and asserts the first non-import statement is `process.env.TZ = 'UTC'` (fails when removed or moved below `defineConfig`), and that `Intl.DateTimeFormat().resolvedOptions().timeZone` is `UTC` inside the run. Files: `vitest.config.ts`, `scripts/test-kit.test.mjs`.
- [x] D3 — Temp-call guard with a ratchet. `scripts/test-kit.test.mjs`, `it('no test file outside the kit makes its own temp dir')`: walks `src/`, `scripts/`, `tests/` (skipping `node_modules`), takes files matching `\.(test|spec)\.(ts|tsx|mjs)$`, excludes `src/test-support/` and `scripts/test-kit.test.mjs` itself, and lists those whose text matches `/\bmkdtemp(?:Sync)?\(|\btmpdir\(\)/`. Expected: that list equals `PENDING_TEMP_MIGRATION`, a frozen, sorted array of today's offenders (repo-relative, forward slashes) declared in the same file with a comment that it may only shrink — so a new offender fails, and a listed file that no longer offends fails too until it is deleted from the list. Build the list by running the matcher once and pasting its output (≈104 files today). Files: `scripts/test-kit.test.mjs`.
- [x] D4 — Migrate `scripts/`: `check-docs.test.mjs`, `engine/data.test.mjs`, `engine/fetch-data.test.mjs`, `lib/fixture/fixture-layout.test.mjs`, `lib/release/artifacts.test.mjs`, `lib/state-json.test.mjs`, `rehearsal.test.mjs`, `release.test.mjs`, `repo-hygiene.test.mjs`, `verify-release.test.mjs` (all under `scripts/`). Migration rules above; plus `scripts/test-kit.test.mjs` (pending list).
- [x] D5 — Migrate `src/main/features/gate.test.ts`, `src/main/ipc/installations.test.ts` and under `src/main/lib/`: `archive/extractor.test.ts`, `bsp-title.test.ts`, `content-repo.test.ts`, `demo-bytes.test.ts`, `fs-utils.atomic-write.test.ts`, `net/fetcher.test.ts`, `net/verify.test.ts`, `pak-directory.test.ts`, `ui-harness.test.ts`. Migration rules above; plus `scripts/test-kit.test.mjs`.
- [x] D6 — Migrate `src/main/modules/config/`: `canonical.test.ts`, `cleanup.test.ts`, `core/import-fixtures.test.ts`, `core/import-reader.test.ts`, `file-source-pipeline.test.ts`, `file-source.test.ts`, `import.test.ts`, `profiles.test.ts`, `rebuild.test.ts`, `sync.test.ts`, `writer.test.ts`. Migration rules above; plus `scripts/test-kit.test.mjs`.
- [x] D7 — Migrate `src/main/modules/downloads/`: `bootstrap/assemble.test.ts`, `bootstrap/game-data-source.test.ts`, `bootstrap/r1q2-setup.test.ts`, `bootstrap/retail-source.test.ts`, `bootstrap/target.test.ts` (keep its explicit 8.3 assertions if they build their own short path; only the temp dir source changes), `cache.test.ts`, `engine-options.test.ts`. Migration rules above; plus `scripts/test-kit.test.mjs`.
- [x] D8 — Migrate `src/main/modules/downloads/`: `engine/rollback-job.test.ts`, `engine/update-job.test.ts`, `index.test.ts`, `persisted.test.ts`, `repair/job.test.ts`, `retail/sources.test.ts`, `retail/upgrade-job.test.ts`, `zip-entries-7za.test.ts`. Migration rules above; plus `scripts/test-kit.test.mjs`.
- [x] D9 — Migrate `src/main/modules/mods/`: `catalog-service.test.ts`, `index.test.ts`, `install-job.test.ts`, `map-presence.test.ts`, `remove-job.test.ts`, `remove.test.ts`, `update-job.test.ts`. In `update-job.test.ts` the S37 `realpath(await mkdtemp(...))` wrap and its comment go (the helper is canonical now), and add `it('an update swaps the files of a mod whose game dir is reached through a junction')`: the installation's `rootPath` points at a junction (`symlink(target, link, 'junction')`) to the canonical root; the update still completes and swaps the files, proving the product's own `realpath` (`update-job.ts:490`) — the path class S37 hit, now that test temp paths no longer exercise it. Migration rules above; plus `scripts/test-kit.test.mjs`.
- [x] D10 — Migrate `src/main/modules/fixture-parity.test.ts`, `src/main/modules/handler-coverage.test.ts` and under `src/main/modules/home/`: `images/fetch-image.test.ts`, `images/image-cache.test.ts`, `images/resolve-feed-images.test.ts`, `index.test.ts`, `news/feed-cache.test.ts`, `persisted.test.ts`. Migration rules above; plus `scripts/test-kit.test.mjs`.
- [x] D11 — Migrate `src/main/modules/replays/`: `demo-bulk-tags.test.ts`, `demo-file-ops.test.ts`, `demo-folder-delete.test.ts`, `demo-folders.test.ts`, `demo-move.test.ts`, `demo-rename.test.ts`, `demo-staging.test.ts`, `discovery.test.ts`, `extra-folders.test.ts`, `index-cache.test.ts`, `index.test.ts` (its `rootPath: join(tmpdir(), 'q2-launcher-demo-folders-root')` goes under a helper dir). Migration rules above; plus `scripts/test-kit.test.mjs`.
- [x] D12 — Migrate `src/main/modules/replays/`: `name-templates.test.ts`, `persisted.test.ts`, `playback-channel/linux-channel.test.ts`, `playback-channel/windows-channel.test.ts`, `scan-service.test.ts`, `session-cvar-restore.test.ts`, `sidecar-guard.test.ts`, `sidecar-readonly.test.ts`, `sidecar-store.test.ts`, `zip-demos.test.ts`. Migration rules above; plus `scripts/test-kit.test.mjs`.
- [x] D13 — Migrate `src/main/modules/servers/`: `index.test.ts`, `persisted.test.ts`, `scan-integration.test.ts`, and under `src/main/services/`: `content/manifest-service.test.ts`, `detection/providers.test.ts`, `inspector.test.ts`, `installation-icons.test.ts`, `installation-removal.test.ts`, `installations.test.ts`. Migration rules above; plus `scripts/test-kit.test.mjs`.
- [x] D14 — Migrate `src/main/services/`: `job-runner.test.ts`, `launch.test.ts`, `map-list.test.ts`, `package-staging.test.ts`, `runners.test.ts`, `state.test.ts`. Migration rules above; plus `scripts/test-kit.test.mjs`.
- [x] D15 — Migrate `src/main/services/`: `steam.test.ts`, `unlock/persisted.test.ts`, `unlock/service.test.ts`, `update/service.actions.test.ts`, `update/service.test.ts`, `update/store.test.ts`. Migration rules above; plus `scripts/test-kit.test.mjs`.
- [x] D16 — Close the ratchet and run the suite on a non-canonical TEMP. `scripts/test-kit.test.mjs`: `PENDING_TEMP_MIGRATION` is empty after D4–D15 (any file the guard still lists — one the file lists above missed — is migrated here by the same rules); delete the array and assert the offender list is `[]`. Then run `npm test` (Windows) with `TEMP`/`TMP` set to the 8.3 short form of a fresh dir under TEMP — `for %I in ("<dir>") do @echo %~sI`, as `shortPath()` in `scripts/verify-release.mjs` does — or, where the volume makes no 8.3 names, a junction to it; confirm the TEMP is not its own realpath, and record the command and the green result in `## Done

Every test temp dir now comes from `src/test-support/temp-dir.ts` and is its own realpath; the unit config pins `TZ=UTC`. 105 test files migrated off direct `mkdtemp`/`tmpdir()`; `scripts/test-kit.test.mjs` guards both rules (offender list is `[]`, no ratchet list left). The update job gained an explicit junction test.

Change type: test

Commit message: 346: canonical test temp dirs via helper, TZ pinned, guards in test-kit

Verification (narrow gate: `npx vitest run --changed HEAD`, typecheck, lint, prettier --check on changed files; no e2e mapped):

- typecheck, lint: green. `--changed HEAD`: 105/106 files green; the one red is pre-existing `scripts/repo-hygiene.test.mjs` "every text file is LF in the worktree": `docs/ROADMAP.md` is CRLF in the worktree only (index LF, untouched by this story).
- D16 pre-proof of AC4: `npm test` with `TEMP`/`TMP` = `C:\Users\darkp\AppData\Local\Temp\Q2L-D1~1` (8.3 form of a fresh dir via `cmd /c for %I ... %~sI`; realpath is `...\q2l-d16-longname-f02d18e8`, so TEMP is not its own realpath): 686/687 files, 8283 tests green, same single CRLF red. `npm run check:runner` itself is proven at the sprint gate (story 345).
- AC1 `temp-dir.test.ts` junction test, AC2 `test-kit.test.mjs` "no test file outside the kit makes its own temp dir", AC3 "the unit config pins the zone...", explicit product path `update-job.test.ts` junction test: all ran and passed.
- Review (default tier): PASS. Fixed: two test titles corrupted to "game dir()" in `demo-bytes.test.ts`; `removeTempDir` retries raised to 10 x 200 ms (rehearsal's old setting). Unfixed, deliberate: `update/service.test.ts` creates one never-removed dir in a `vi.mock` factory (tests never touch the filesystem; previously it used the shared OS tmpdir itself).
- Helper decision: files with a `let dir` lifecycle kept it and call `makeTempDir`/`removeTempDir` instead of `installTempDir` (smaller edit, same lifecycle).
- Not done: eslint/product code untouched; open point: none.

tiers: D 16 / hard 0 · review default · cycles 1 · agents 17
