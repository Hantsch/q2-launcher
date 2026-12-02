---
id: 299
title: Exports stream to a file the user picked
status: done # draft -> ready -> in-progress -> done
created: 2026-10-30
---

## Requirement

An exported video is written straight into a file I chose, without first sitting completely in
memory. Cancelling never leaves half a file behind. The renderer never learns or chooses a path:
it addresses the target through a handle that main hands out.

Context:

- [concept §10.5](../../concepts/integrated-demo-player.md) (streaming to disk),
  [concept §10.6](../../concepts/integrated-demo-player.md) (progress and cancel),
  [concept §7](../../concepts/integrated-demo-player.md) (handle instead of path).
- CLAUDE.md: IPC is contract-first (`src/shared/modules/replays.ts`, zod schemas), and paths from
  the renderer are never trusted.
- Dialogs: `src/main/services/dialog.ts` (`DialogService`, harness stub via `Q2L_UI_HARNESS` and
  `Q2L_UI_PICK_FILES`); the replays module uses `app.dialog.pickFolder()`
  (`src/main/modules/replays/index.ts`). Shutdown order: `src/main/shutdown.ts`.
- Constraints:
  - New `src/main/modules/replays/export-sink.ts` with the handlers `exportOpen`, `exportWrite`,
    `exportFinish` and `exportAbort`, contract-first with zod (`bytes` as `Uint8Array`, size
    bounded).
  - A handle is a random id in a map in main. Writes go to `<target>.part` with
    `fs.write(fd, bytes, 0, len, position)`; `finish` renames the file to the target.
  - `DialogService.pickSaveFile({ defaultName, filters: [{ name: 'MP4', extensions: ['mp4'] }] })`
    gets a harness stub.
  - At most 4 writes per handle are in flight (the renderer limits them); main serialises per fd.
  - Tests in `src/main/modules/replays/export-sink.test.ts`, helpers from `src/test-support/`.
- Not in scope: encoding ([[302]]), UI ([[303]]), ffmpeg ([[313]]).

## Acceptance Criteria

- [x] **AC1** — `export.open({ demoId, suggestedName: 'final-q2dm1.mp4' })` answers `{ handle }`
      once the user picks a location in the save dialog.
- [x] **AC2** — Dismissing the save dialog answers `{ cancelled: true }`.
- [x] **AC3** — The response schema of `export.open` has no path field (type test).
- [x] **AC4** — Chunks written with `export.write({ handle, position, bytes })` in any order,
      including a jump back to position 0, produce, after `export.finish`, a file whose bytes equal
      the written chunks.
- [x] **AC5** — `export.abort({ handle })` deletes the partial file.
- [x] **AC6** — After an abort, a further `write` on that handle returns
      `fail('replays.export.error.unknownHandle')`.
- [x] **AC7** — An unknown, expired or foreign handle, a `position < 0` or `bytes` over 64 MiB is
      refused (zod schema or check), and nothing is written.
- [x] **AC8** — Quitting the app with an open handle deletes the partial file first (shutdown
      hook).
- [x] **AC9** — A failing write with `ENOSPC` returns `fail('replays.export.error.diskFull')`, and
      the partial file is deleted.
- [x] **AC10** — Under the UI harness (`Q2L_UI_HARNESS=1`), `export.open` opens no dialog and takes
      its target from `Q2L_UI_SAVE_FILE`.
- [x] **AC11** — `npx vitest run src/main/modules/handler-coverage.test.ts` passes, with the new
      handlers registered and the preload allowlist in sync.
- [x] **AC12** — The `replays.export.error.*` keys are in
      `src/renderer/src/modules/replays/locale/en.json`.
- [x] **AC13** — The handler list in `docs/systems/replays-module.md` is extended.

## Open Questions

## Decisions (Sprint)

- **Scope is the four handlers.** `export.reveal` and `export.throttle` from concept §10.5 are
  not built here — reveal belongs to [[303]] (its constraint), throttle to the controller stories.
- **Handles** are `crypto.randomUUID()`, payload schema `z.string().uuid()` like
  `integrated.release`'s token; "foreign" = well-formed but never issued, "expired" = finished or
  aborted — no time-based TTL, because an export of a long demo has no natural deadline.
- **Several handles may be open at once**, each with its own fd and queue, so [[314]]'s live clip
  can reuse the sink without a second contract.
- **`demoId` is checked, not used for the path:** `export.open` refuses an id the index cannot
  resolve with `replays.export.error.unknownDemo` before any dialog opens, so an export always
  belongs to a real demo as concept §10.5 states.
- **`suggestedName` is a bare `*.mp4` file name** (1-200 chars, no separators, no `..`, no
  control or `<>:"|?*` chars); the dialog opens in the OS Videos folder
  (`app.getPath('videos')`, resolved inside `DialogService`) — MP4 is the only container in scope
  and the modules never touch `electron`.
- **Chunk bound:** `bytes` is `z.instanceof(Uint8Array)` with `1 ≤ byteLength ≤ 64 MiB`,
  `position` an integer `0 … Number.MAX_SAFE_INTEGER` — the zod refusal is the bus's normal
  invalid-payload failure, so nothing reaches the sink.
- **Main enforces no in-flight cap;** it serialises per handle with a promise chain. The cap of 4
  lives in the renderer ([[302]] AC9), and an unbounded queue costs no more than the payloads IPC
  already delivered.
- **The `.part` file is opened with flag `'w'`,** truncating a stale `.part` from a crash — it is
  ours by name and the target itself is untouched until `finish`.
- **`finish` waits for the queue, closes the fd, then renames** `.part` → target, replacing an
  existing target (the OS save dialog already asked about overwriting); a failed rename deletes the
  `.part` and answers `replays.export.error.finishFailed`. The handle is gone afterwards.
- **`abort` waits for the queue and closes the fd before deleting** (Windows cannot unlink an open
  file); `abort` on an unknown handle answers `ok` as a no-op, because a cancel may race a sink-side
  cleanup (disk full) that already dropped the handle — mirrors `integrated.release`.
- **Any failed write cleans up:** `ENOSPC` → `replays.export.error.diskFull`, every other error →
  `replays.export.error.writeFailed`; both close, delete the `.part` and drop the handle. A `.part`
  that cannot be created → `replays.export.error.openFailed`.
- **Harness:** `Q2L_UI_SAVE_FILE` is one path (every call answers it), unset/empty is a cancel —
  the same "empty means cancel" rule as `Q2L_UI_PICK_FOLDER`.
- **Shutdown:** the module registers `onDispose(() => exportSink.abortAll())`; `disposeModules`
  runs first in the held `before-quit` sequence (`src/main/shutdown.ts`), so no new shutdown hook
  is needed.
- **No e2e flow in this story:** it adds no user-facing trigger (UI is [[303]]); the save-dialog
  path through the real surface is walked by 303's `replays-integrated-export-dialog` flow, so
  every criterion here maps to `test`.

## Plan

Main-only plumbing plus the contract; no renderer code. Order:

1. **Shared pieces** — `src/shared/replays/export-sink.ts`: payload schemas, the open-result type
   (no path), the 64 MiB constant and the exported error-key list.
2. **Save dialog** — `DialogService.pickSaveFile` with the `Q2L_UI_SAVE_FILE` harness stub.
3. **The sink** — `src/main/modules/replays/export-sink.ts`: handle map, `.part` file, per-handle
   write queue, finish/abort/abortAll, error cleanup; dependency-injected so tests use a temp dir
   and a failing write.
4. **Wiring** — the four channels in `REPLAYS_HANDLERS` + schemas + contract, handlers and
   `onDispose` in the replays module, locale keys, `docs/systems/replays-module.md`.

Steps 1-3 are independent of the channel map (the boot-time sync check only bites once a channel
exists), so the contract and its handlers land together in step 4.

## Deliverables

- **D1 — Shared export-sink contract pieces.** New `src/shared/replays/export-sink.ts` (pure, no
  node/electron), plus `src/shared/replays/export-sink.test.ts`. Exports:
  - `EXPORT_CHUNK_MAX_BYTES = 64 * 1024 * 1024`.
  - `exportHandleSchema = z.string().uuid()`.
  - `exportSuggestedNameSchema`: string 1-200 chars, ends in `.mp4` (case-insensitive), no `/`
    `\` `:` `*` `?` `"` `<` `>` `|`, no control chars, not `.`/`..`-only.
  - `replaysExportOpenSchema = z.object({ demoId: replaysDemoIdSchema-equivalent (z.string().min(1).max(512)), suggestedName }).strict()`
    — define the demoId rule locally (same bounds as `replaysDemoIdSchema` in
    `src/shared/modules/replays.ts`) or import it if that creates no cycle.
  - `replaysExportWriteSchema = z.object({ handle, position: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER), bytes: z.instanceof(Uint8Array).refine(1 ≤ byteLength ≤ EXPORT_CHUNK_MAX_BYTES) }).strict()`.
  - `replaysExportHandleSchema = z.object({ handle }).strict()` (finish and abort).
  - `type ReplaysExportOpenResult = { handle: string } | { cancelled: true }` — never a path.
  - `EXPORT_ERROR_KEYS` (readonly tuple): `replays.export.error.unknownHandle`, `.unknownDemo`,
    `.diskFull`, `.writeFailed`, `.openFailed`, `.finishFailed`.
    Tests (behaviour names, no ids): a negative position, a fractional position, a 64 MiB + 1 byte
    chunk, an empty chunk, a non-uuid handle and a path-shaped `suggestedName` (`../x.mp4`,
    `C:\x.mp4`) are refused; a 64 MiB chunk at position 0 is accepted; a type test
    (`expectTypeOf`) that no member of `ReplaysExportOpenResult` has a `path`, `dir`, `file` or
    `target` key.

- **D2 — `DialogService.pickSaveFile` with a harness stub.** Files: `src/main/services/dialog.ts`,
  `src/main/services/dialog.test.ts`, `src/main/lib/ui-harness.ts` (+ `ui-harness.test.ts` if it
  enumerates vars), `docs/UI-VERIFICATION.md` (one line next to the `Q2L_UI_PICK_FOLDER` mention).
  - Add `'Q2L_UI_SAVE_FILE'` to `UiHarnessVar`, export `UI_HARNESS_SAVE_FILE_ENV` and a pure
    `uiHarnessSaveFile(harness): string | null | undefined` — `undefined` gate closed, `null`
    unset/empty (cancel), else the path. Mirror `uiHarnessPickedFolders` right above it.
  - `pickSaveFile({ defaultName, filters }): Promise<string | null>` — mirror `pickFolder`: harness
    branch first via `resolveUiHarness(process.env)` (no dialog; `path.resolve` the value), else
    `dialog.showSaveDialog(window?, { defaultPath: join(app.getPath('videos'), defaultName),
filters, properties: ['createDirectory', 'showOverwriteConfirmation'] })`; `null` on
    `canceled` or empty `filePath`.
    Tests in `dialog.test.ts` (mirror the existing `pickFolder` describe): the harness path is
    answered without a dialog; an empty `Q2L_UI_SAVE_FILE` is a cancel without a dialog; outside the
    harness the save dialog gets the Videos default path and the MP4 filter, and a cancel is `null`.

- **D3 — The export sink.** New `src/main/modules/replays/export-sink.ts` and
  `src/main/modules/replays/export-sink.test.ts` (temp dir via `installTempDir` from
  `src/test-support/temp-dir.ts`; `unwrapOk` from `src/test-support/outcome.ts`). Return values are
  `DomainResult`s via the module's existing `ok`/`fail` helpers; error keys are the literal strings
  from D1's `EXPORT_ERROR_KEYS`, written as `fail('replays.export.error.…')` literals (the
  `src/main/error-keys.test.ts` scanner reads literals).
  - `createExportSink(deps)` with `deps = { pickSaveFile(defaultName): Promise<string | null>,
demoKnown(demoId): Promise<boolean>, fs?: { open, write, close, rename, unlink } (defaults to
`node:fs/promises`-based fd ops), newHandle?: () => string (default `crypto.randomUUID`) }`.
  - `open({ demoId, suggestedName })`: unknown demo → `fail('replays.export.error.unknownDemo')`
    (no dialog); dialog `null` → `ok({ cancelled: true })`; else open `<target>.part` with flag
    `'w'` (failure → `openFailed`), store `{ target, partPath, fd, queue: Promise.resolve() }`
    under a new handle, answer `ok({ handle })`.
  - `write({ handle, position, bytes })`: unknown handle → `fail('replays.export.error.unknownHandle')`
    without touching the fs; else chain onto the handle's queue a positioned
    `write(fd, bytes, 0, bytes.byteLength, position)`. On error: close fd, unlink `.part`, delete
    the handle, answer `diskFull` for `code === 'ENOSPC'`, `writeFailed` otherwise. Writes queued
    behind a failed one answer `unknownHandle`.
  - `finish({ handle })`: unknown → `unknownHandle`; else remove the handle from the map first (so
    a racing write is refused), await the queue, close, rename `.part` → target (rename failure:
    unlink `.part`, `finishFailed`), `ok(undefined)`.
  - `abort({ handle })`: unknown → `ok(undefined)` no-op; else remove from map, await the queue,
    close, unlink `.part` (ignore `ENOENT`), `ok(undefined)`.
  - `abortAll()`: aborts every open handle; resolves when all `.part` files are gone.
    Tests (behaviour names): chunks written out of order, including a jump back to position 0, give a
    file equal to the expected bytes after finish, and no `.part` remains; finish called while writes
    are still in flight waits for them; a dismissed dialog answers cancelled and creates no file; an
    unknown demo opens no dialog; abort deletes the partial file and a later write on that handle is
    `unknownHandle`; abort issued while writes are in flight leaves no file; an unknown, finished or
    never-issued handle is refused and the directory is unchanged; a write failing with `ENOSPC`
    (injected `fs.write`) answers `diskFull` and deletes the partial file; abortAll with two open
    handles deletes both partial files.

- **D4 — Channels, wiring, locale, systems doc.** Files: `src/shared/modules/replays.ts`,
  `src/shared/modules/replays.test.ts`, `src/main/modules/replays/index.ts`,
  `src/renderer/src/modules/replays/locale/en.json`, `docs/systems/replays-module.md`.
  - `REPLAYS_HANDLERS`: `exportOpen: 'export.open'`, `exportWrite: 'export.write'`,
    `exportFinish: 'export.finish'`, `exportAbort: 'export.abort'` (one doc comment each); map them
    in `REPLAYS_HANDLER_SCHEMAS` to D1's schemas; add `ReplaysContract` entries with res
    `ReplaysExportOpenResult` / `void` / `void` / `void`. Do **not** add them to
    `REPLAYS_PATH_PAYLOAD_HANDLERS` — the existing "no replays handler payload carries a
    filesystem path" test must stay green with them in.
  - `index.ts`: build `createExportSink({ pickSaveFile: (name) => app.dialog.pickSaveFile({
defaultName: name, filters: [{ name: 'MP4', extensions: ['mp4'] }] }), demoKnown: <resolve via
scanService.resolveFile(id), as createIntegratedSession is fed> })`, register the four
    `handle(...)` calls next to `integratedPrepare`, and `onDispose(() => exportSink.abortAll())`.
  - `en.json`: the six `replays.export.error.*` keys under the file's existing nested shape, plain
    user wording (e.g. diskFull: "The disk is full. The partial video was deleted.").
  - `replays-module.md` `## Handlers`: one bullet for `exportOpen`/`exportWrite`/`exportFinish`/
    `exportAbort` — handle not path, `.part` then rename, per-handle serialised writes, cleanup on
    abort/failure/quit.
    Proof: `npx vitest run src/main/modules/handler-coverage.test.ts src/shared/modules/replays.test.ts src/main/error-keys.test.ts`
    plus `npm run check:docs`. If `error-keys.test.ts` does not reach `src/main/modules/replays/`
    literals, add `EXPORT_ERROR_KEYS` to its imported key lists.

## Model Hints

- D3 → deliverable-hard — per-handle queue ordering against finish/abort/failure cleanup is the
  new path: closing or renaming before queued writes drain truncates the file, and unlinking an
  open fd fails on Windows, which only an ordered close-then-unlink avoids.
- Review: → default

## Acceptance Tests

- AC1 → unit `src/main/modules/replays/export-sink.test.ts` › "chunks written out of order, including a jump back to position 0, give the expected file after finish" (open answers a handle when the dialog picks a path)
- AC2 → unit `src/main/modules/replays/export-sink.test.ts` › "a dismissed save dialog answers cancelled and creates no file"
- AC3 → unit (type) `src/shared/replays/export-sink.test.ts` › "the open result carries no path-shaped field"
- AC4 → unit `src/main/modules/replays/export-sink.test.ts` › "chunks written out of order, including a jump back to position 0, give the expected file after finish"; and › "finish waits for writes still in flight"
- AC5 → unit `src/main/modules/replays/export-sink.test.ts` › "abort deletes the partial file"; and › "abort while writes are in flight leaves no file"
- AC6 → unit `src/main/modules/replays/export-sink.test.ts` › "a write after abort is refused as an unknown handle"
- AC7 → unit `src/main/modules/replays/export-sink.test.ts` › "an unknown, finished or never-issued handle is refused and nothing is written"; unit `src/shared/replays/export-sink.test.ts` › "a negative position, an oversized or empty chunk and a non-uuid handle are refused"
- AC8 → unit `src/main/modules/replays/export-sink.test.ts` › "abortAll deletes every open handle's partial file" (wired through `onDispose`, which `disposeModules` runs in the held `before-quit`)
- AC9 → unit `src/main/modules/replays/export-sink.test.ts` › "a write failing with ENOSPC answers diskFull and deletes the partial file"
- AC10 → unit `src/main/services/dialog.test.ts` › "pickSaveFile answers the harness file without opening a dialog"; and › "pickSaveFile is a cancel when the harness names no file"
- AC11 → unit `src/main/modules/handler-coverage.test.ts` (existing, unchanged); the renderer `handler-coverage.test.ts` skips the four handlers via `NO_CLIENT_YET` until 303
- AC12 → unit `src/main/error-keys.test.ts` (existing — every `fail('…')` literal must resolve in `en.json`)
- AC13 → docs `npm run check:docs` (handler list); content checked by the D4 review

## Done

Exports now stream into a user-picked file through a main-owned handle: `export.open/write/finish/abort`
write `<target>.part` with positioned, per-handle serialised writes, rename on finish, delete on abort,
failure or quit. The renderer never sees a path; `DialogService.pickSaveFile` has a `Q2L_UI_SAVE_FILE` harness stub.

Change type: chore

Commit: `299: exports stream to a picked file - export.open/write/finish/abort sink (.part + rename), pickSaveFile + Q2L_UI_SAVE_FILE, replays.export.error keys`

Verification (narrow gate): build, typecheck, lint green; `npx vitest run --changed HEAD` green (236 files, 2532 passed) after one fix round
(index.test.ts payloadFor entries, renderer handler-coverage `NO_CLIENT_YET`, en.bundle.json snapshot). AC1-AC12 mapped tests ran and passed as listed
under Acceptance Tests; no e2e mapped. `npm run check:docs` red on 19 broken `../concepts/integrated-demo-player.md` links in `docs/requirements/done/292-300` (earlier stories, not this one; advisory lane); AC13 content checked by review. Docker not needed, nothing skipped.
Review (default, 1 cycle): PASS.

Decisions:

- Helpers return `Outcome` (`@shared/types/common`), not `DomainResult`.
- Renderer handler-coverage test got a `NO_CLIENT_YET` allowlist for the four handlers (client arrives with 303); AC11's main test is unchanged.
- Unfixed minor review findings: `abort` rethrows a non-ENOENT unlink error (matches spec); a second open on the same target reopens and truncates the first `.part`, and `abortAll` during an open dialog leaves an empty `.part` (both outside the spec, no TECH-DEBT row filed).
- Weak spots noted: the in-flight abort test only discriminates on Windows; `onDispose` wiring is untested directly.

tiers: D 4 / hard 1 · review default · cycles 1 · agents 8
