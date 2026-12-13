---
id: 372
title: The integrated player uses my installation's packs and config
status: done # draft -> ready -> in-progress -> done
kind: feature
prototypes: none
created: 2026-12-12
---

## Requirement

The integrated player shows a demo the way my active installation would: the same packs and the
same settings from my config, so that what I see matches my own game.

Context:

- User feedback, 2026-12-12: "sync paks and configs of integrated q2 to the active installation;
  if copying takes long, do it in the background after start".
- Packs are already served straight from the active installation, without copying
  (`src/main/modules/replays/integrated-session.ts`, story 289): a session is built per play.
  Config files of the installation are not applied today.
- Related: [[373]] (crosshair) may be a consequence of the missing config.
- If a copy turns out to be needed, it must not block startup or the first play.

## Acceptance Criteria

- [x] **AC1** — A pack added to the active installation's `baseq2` is used by the next integrated
      play without restarting the launcher.
- [x] **AC2** — After switching the active installation, the next integrated play uses the new
      installation's packs.
- [x] **AC3** — A display setting from the active installation's config (for example `fov`,
      `crosshair`) takes effect in the integrated player.
- [x] **AC4** — Settings that would break playback (binds that quit, `exec` of missing files,
      network or video-mode cvars) are not applied.
- [x] **AC5** — Starting the launcher and the first integrated play take no longer than today with
      a large installation (no copy on the critical path).

## Open Questions

- ~~Which config files count: the active config profile's file, `autoexec.cfg`, or both?
  (Default: the active config profile's file, then `autoexec.cfg`, filtered as in AC4.)~~ answered → Decisions (Sprint) → A003

## Decisions (Sprint)

- **(User)** Which config files apply: all `.cfg` files of the active installation (baseq2 and the game dir), still filtered as in AC4.
- No copy at all: packs stay served from the installation per play (story 289) and config is read as cvar values, so nothing moves to the background — AC5 holds by construction and the feedback's "copy in the background" is not needed.
- `.cfg` files are never served to the engine as files; main parses them and the manifest carries the surviving cvar assignments — an engine-side `exec` would run binds/aliases and print plumbing into the console capture (story 291).
- Only cvar assignments are applied (`set`/`seta`/`setu`/`sets`, and a bare `<name> <value>` only when the name is in the shared cvar catalog); every command line — `bind`, `alias`, `exec`, `quit`, `connect`, ... — is dropped, which covers AC4's binds and missing `exec` without a list of dangerous commands.
- A denylist in shared drops cvars that would break playback: video mode, network, filesystem/paths, sound driver, input, server, timing/cheat cvars and every `SESSION_CVARS` name — one list, one test per class, so AC4 is a pure-function property.
- Apply order is lowest priority first, so the higher one wins as in the engine's search path: installation root before write dirs, `baseq2` before the game dir, and inside a folder `default.cfg`, `config.cfg`, other names in ASCII order, `autoexec.cfg` last.
- Config cvars go in before `SESSION_CVARS`, and the HUD menu's own changes (sent after load) win over both — the launcher's session plumbing and the user's explicit HUD choice are newer intent than a cfg line; aligning the HUD menu's crosshair state with the config is story 373's.
- A file over 256 KiB is skipped and config reading stops at 1 MiB in total and 2048 cvars, so a huge or binary `.cfg` cannot slow the first play (AC5).
- A new pack is picked up by starting a fresh engine instance (the loader's `discard`) when the pack set differs from what the instance mounted, not by `fs_restart`: Q2PRO mounts packs only at filesystem init, and a fresh instance is the already-proven recovery path (lost GL, OOM) while an in-place filesystem/renderer restart in WebGL is untested.
- A file's identity crosses IPC as an opaque `stamp` (hash of dev/ino/size/mtime), so the renderer can tell "same name, other installation's file" apart without learning a path; the size-only skip in `writeManifest` is replaced by it.
- An instance is also discarded when a config cvar it applied is absent from the next manifest, instead of relying on an unverified `reset` command in the pinned engine.

## Plan

Today main serves packs per play but no config, and the renderer reuses one engine instance whose
packs were mounted at its first start, skipping files by size only — so a new pack (AC1) or another
installation's packs (AC2) do not reach a running instance.

1. **Shared filter (D1):** pure `integratedConfigCvars(texts)` in
   `src/shared/replays/integrated-config.ts` — tokenises cfg text with the shared command
   tokenizer, keeps cvar assignments only, drops the denylist; last value per name wins.
2. **Main (D2):** `src/main/modules/replays/integrated-config.ts` reads every `.cfg` of `baseq2` and
   the game dir across the same roots `integrated-session.ts` already locates (lowest priority
   first, caps as decided), feeds D1; `prepare` returns `config: {name,value}[]` and every manifest
   entry gets an opaque `stamp`.
3. **Renderer (D3):** `integrated/integrated-session.ts` keeps per instance the mounted pack set
   (vpath→stamp) and the applied config names; when the next manifest's pack set differs or drops an
   applied config cvar, it discards the instance (`engineLoader.discard()`) and starts fresh. Loose
   files are written when their stamp changed and unlinked when gone. Config goes in as `+set`
   pairs before `SESSION_CVARS` on start, through `q2l_set_cvar` on a reused instance. The fake
   engine learns `q2l_set_cvar`.
4. **Flow + docs (D4):** one flow walks AC1–AC4 on the fake engine; `docs/systems/replays-module.md`
   and `CHANGELOG.md` updated.

Order: D1 → D2 → D3 → D4. No UI surface changes; nothing runs at launcher start.
Depends on 374 only loosely: if 374 already discards the instance on Stop, D3's reuse path is
simply taken less often — D3 keeps working either way.

## Deliverables

- **D1 — Shared config filter.** New pure `src/shared/replays/integrated-config.ts` exporting
  `integratedConfigCvars(texts: readonly string[]): { name: string; value: string }[]` and the
  denylist `INTEGRATED_CONFIG_DENIED` (exact names + prefixes). Texts are given lowest priority
  first; the result has one entry per name (ASCII-lower name, last value wins, order of last
  assignment). Reuse `stripLineComment`, `splitTopLevelSemicolons`, `tokenize` from
  `src/shared/config/syntax/command-tokenizer.ts` — do not write a tokenizer. Kept: `set`/`seta`/
  `setu`/`sets <name> <value>` (case-insensitive) and bare `<name> <value>` only when `name` is a
  known cvar of `src/shared/config/catalog/cvar-catalog.ts`. Dropped: every other command (`bind`,
  `unbind*`, `alias`, `exec`, `quit`, `connect`, `cmd`, `wait`, ...), names not matching
  `^[A-Za-z_][A-Za-z0-9_]*$`, values containing `;` or a newline. Denylist classes: video mode
  (`vid_*`, `r_mode`, `gl_mode`, `*fullscreen*`, `gl_driver`, `r_driver`), network (`net_*`, `rate`,
  `port`, `qport`, `ip`, `adr*`, `password`, `cl_timeout`), filesystem/paths (`fs_*`, `basedir`,
  `homedir`, `game`, `gamedir`, `cddir`), sound driver/device (`s_*`), input (`in_*`), server
  (`sv_*`, `dedicated`, `maxclients`, `hostname`, `deathmatch`, `cheats`), timing/debug
  (`timescale`, `fixedtime`, `timedemo`, `cl_paused`, `paused`, `developer`, `logfile`, `sys_*`,
  `cl_demo*`, `cl_autopause`), plus every name in `SESSION_CVARS` — shared cannot import the renderer, so move `SESSION_CVARS` from `src/renderer/src/modules/replays/integrated/integrated-session.ts`
  into this shared file and re-import it there. Tests in `src/shared/replays/integrated-config.test.ts`
  (one per class, see Acceptance Tests). Pure: no node, no DOM.
- **D2 — Main reads the config and stamps the manifest.** New
  `src/main/modules/replays/integrated-config.ts`: `readIntegratedConfig(dirs, fs)` takes the
  located `baseq2`/game dirs (lowest priority first: installation root before write dirs, `baseq2`
  before the game dir), lists `*.cfg` (case-insensitive, regular files inside the root by realpath
  — the same `isInside` check as `collect`), orders each folder `default.cfg`, `config.cfg`, others
  by ASCII-lower name, `autoexec.cfg` last; reads latin-1; skips a file over 256 KiB; stops at
  1 MiB total; caps the result at 2048 cvars; calls D1. A read error skips that file. In
  `src/main/modules/replays/integrated-session.ts` `build`: call it with the roots already located
  (reverse of `roots` order, since `roots` is highest priority first) and add `config` to the
  result; `pinFile` also keeps `mtimeNs` and every manifest entry (files and demo) gets
  `stamp` = hex sha1 of `dev:ino:size:mtimeNs` (a `bytes` source: sha1 of
  its bytes). Extend `ReplaysIntegratedFile` with `stamp: string`
  and `ReplaysIntegratedPrepareResult` with `config: { name: string; value: string }[]` in
  `src/shared/modules/replays.ts`, and pass `config` through where main builds the prepare answer
  (`src/main/modules/replays/index.ts`). Tests in `src/main/modules/replays/integrated-config.test.ts`
  and `integrated-session.test.ts` (mirror its fake-fs setup). Never return a path to the renderer.
- **D3 — Renderer follows the installation's data and config.** In
  `src/renderer/src/modules/replays/integrated/integrated-session.ts`: extend `InstanceState` with
  `packs: Map<vpath, stamp>` (entries matching `^[^/]+/[^/]+\.(pak|pkz)$`), `files: Map<vpath, stamp>`
  and `configNames: Set<string>`. Before writing, if the instance has started and (the manifest's
  pack map differs from `packs` in any key or stamp, or a name in `configNames` is absent from
  `prepared.config`), call `engineLoader.discard()` and load a fresh module (the same path Retry
  after a lost context uses — find it via `engineLoader.load`/`onDiscard`), so `callMain` runs
  once on the new instance. `writeManifest`: write a file when its stamp differs from `files`
  (replaces the size check), unlink a `/q2/<vpath>` in `files` that the manifest no longer lists,
  keep the demo handling. `startDemo`: on first start add `+set name value` for every
  `prepared.config` entry **before** the `SESSION_CVARS` pairs; on a reused instance send each
  through `mod.ccall('q2l_set_cvar', null, ['string','string'], [name, value])` before the
  `SESSION_CVARS` `set` lines. Record `configNames`. In `fake-engine.ts`: `ccall('q2l_set_cvar', …)`
  calls `setCvar`, and `counters` gains nothing new (`instances`, `files`, `cvars` already exist).
  Tests in `integrated-session.test.ts` (mirror its existing fake-module setup). Does not touch
  `integrated-player.ts`'s HUD path: HUD changes still arrive after load and win.
- **D4 — Flow, fixture, docs.** New flow `scripts/flows/replays-integrated-installation-data.mjs`
  (mirror `scripts/flows/replays-play-integrated.mjs`, variant `REPLAYS_INTEGRATED_VARIANT`,
  counters via `scripts/lib/fake-engine.mjs`); extend `writeReplaysIntegratedPlayFixture` in
  `scripts/lib/fixture.mjs` with `baseq2/config.cfg` (`fov 110`, `seta crosshair 2`,
  `bind x quit`, `exec missing.cfg`, `vid_fullscreen 1`, `set rate 25000`) and a second
  installation holding its own extra pack. Steps: play → `cvars.fov === '110'`,
  `cvars.crosshair === '2'`, no `vid_fullscreen`/`rate` cvar, no `quit` reached the console;
  write `baseq2/zz-added.pak` into the active installation, play again → its `/q2/baseq2/…` path is
  in `files` and `instances` grew by one; switch the active installation the way existing flows do,
  play → the second installation's extra pack is in `files`, `zz-added.pak` is not. Register the
  flow in `scripts/flows/areas.json` like its siblings. Update `docs/systems/replays-module.md`
  (`integratedPrepare` answer gains `config` and `stamp`; integrated mode applies the installation's
  filtered `.cfg` cvars; a changed pack set starts a fresh instance) and add one `CHANGELOG.md`
  line under `## Unreleased` (e.g. "Integrated player uses your installation's packs and display
  settings").

## Model Hints

- D3 → deliverable-hard: it changes the engine instance lifecycle (`callMain` once per instance,
  discard-and-reload mid-play, MEMFS reconciliation by stamp) in the file story 374 also reshapes;
  a wrong order leaks a token, calls into a discarded module, or keeps the old installation's packs
  mounted while every per-file test stays green.
- Review: → default

## Acceptance Tests

- AC1 → e2e `scripts/flows/replays-integrated-installation-data.mjs` (step "a pack added to baseq2
  is served to a fresh instance on the next play"); unit
  `src/renderer/src/modules/replays/integrated/integrated-session.test.ts` › "a changed pack set
  starts a fresh engine instance"; unit `src/main/modules/replays/integrated-session.test.ts` ›
  "a pack added between prepares is in the next manifest".
- AC2 → e2e `scripts/flows/replays-integrated-installation-data.mjs` (step "after switching the
  active installation only its packs are served"); unit `integrated-session.test.ts` (renderer) ›
  "a file whose stamp changed is written again and a file no longer listed is removed".
- AC3 → e2e `scripts/flows/replays-integrated-installation-data.mjs` (step "fov and crosshair from
  config.cfg reach the engine"); unit `src/main/modules/replays/integrated-config.test.ts` › "a
  write dir's cfg overrides the installation's and autoexec.cfg is applied last"; unit
  `integrated-session.test.ts` (renderer) › "config cvars are set before the session cvars on start
  and on a reused instance".
- AC4 → unit `src/shared/replays/integrated-config.test.ts` › "binds, aliases, exec and quit are
  never applied", "video mode, network, filesystem, sound, input, server and timing cvars are
  dropped", "a session cvar from a cfg is dropped"; the e2e flow's AC3 step also asserts no
  `vid_fullscreen`/`rate` cvar and no `quit` on the console.
- AC5 → unit `src/main/modules/replays/integrated-config.test.ts` › "config reading skips a file
  over 256 KiB and stops at 1 MiB" (counts bytes read, cost not clock); unit
  `integrated-session.test.ts` (renderer) › "a second play of unchanged data fetches no file and
  keeps the instance"; nothing is added at launcher start (no startup hook in D1–D4).

## Done

Integrated Play now follows the active installation: every `.cfg` of baseq2/game dir is parsed in main into filtered cvar assignments (shared denylist, caps 256 KiB/1 MiB/2048), `integratedPrepare` returns `config` and a per-file `stamp`, and the renderer session discards the engine when the pack set or an applied config cvar changed, writes files by stamp and applies config before the session cvars.

Change type: feat
Commit message: 372: integrated player applies the active installation's packs and filtered .cfg cvars (stamps, fresh instance on pack change)

Verification: narrow gate. typecheck, lint, build green; `vitest --changed HEAD` (90 files, 1308 tests) and `architecture.test.ts` green; scripts flow-select/common/gate/helper-duplication/wait-scan green; flows replays-integrated-installation-data, replays-play-integrated, replays-play-mvd2-integrated, replays-integrated-only/-errors/-canvas green. Review: default tier, PASS; findings fixed (cvar cap kept the lowest-priority entries, test temp dir, ctf-pack game-change test, stale doc paragraph). Not fixed, accepted: flow cannot prove the discard path (story 374 makes every Play fresh; unit tests carry it); symlink-escape test skips silently without privileges on Windows. `check:docs` is red on pre-existing items (TD-128 link, unformatted done/370,371,374,375,384), not run in this gate.
AC mapping (all passed): AC1 flow step + renderer "a changed pack set starts a fresh engine instance" + main "a pack added between prepares is in the next manifest"; AC2 flow step + renderer stamp test; AC3 flow step + main override test + renderer "config cvars are set before the session cvars..."; AC4 three shared tests + flow asserts; AC5 main 256 KiB/1 MiB test + renderer "a second play of unchanged data fetches no file and keeps the instance". No manual residue.

Decisions:

- Player (`integrated-player.ts`) drives its own module; since 374 every Play is a fresh instance, so the session-level discard is not reached in production today. It stays correct and unit-tested; AC1/AC2 hold in production via the fresh instance fed by per-play prepare. Making mid-play discard safe under the player needs a player change (not done).
- The flow asserts what the engine was given per play (counters cleared between plays), not instance growth alone, as `instances` grows every play after 374.
- Renderer pack regex is case-insensitive; main vpaths are lowercase, no behavioural difference.
- Flow-wait allowlist fixed by dropping `timeout: 10_000` literals; replays-play-integrated loading observer now reads mutation records (flaky red once, not reproduced).
- `areas.json`: new row `replays-integrated-data` (row cap 12 flows); `useEndSessionOnLeave.ts` added to `replays-integrated` (required by flow-select coverage test).

tiers: D 4 / hard 1 · review default · cycles 1 · agents 9
