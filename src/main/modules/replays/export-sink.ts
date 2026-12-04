import { randomUUID } from 'node:crypto'
import {
  open as fsOpen,
  rename as fsRename,
  unlink as fsUnlink,
  type FileHandle,
} from 'node:fs/promises'
import type { ExportContainer, ReplaysExportOpenResult } from '@shared/replays/export-sink'
import { fail, ok, type Outcome } from '@shared/types/common'
import { errnoCode } from './fs-steps'

/** The file operations the sink needs; injected so tests can hold or fail a write. */
export interface ExportSinkFs {
  open(path: string, flags: 'w'): Promise<FileHandle>
  write(
    file: FileHandle,
    bytes: Uint8Array,
    offset: number,
    length: number,
    position: number,
  ): Promise<{ bytesWritten: number }>
  close(file: FileHandle): Promise<void>
  rename(from: string, to: string): Promise<void>
  unlink(path: string): Promise<void>
}

export const nodeExportSinkFs: ExportSinkFs = {
  open: (path, flags) => fsOpen(path, flags),
  write: (file, bytes, offset, length, position) => file.write(bytes, offset, length, position),
  close: (file) => file.close(),
  rename: (from, to) => fsRename(from, to),
  unlink: (path) => fsUnlink(path),
}

/** Native save-dialog filter per container; names stay i18n-free like the dialog's other filters. */
export function exportSaveFilters(
  container: ExportContainer,
): { name: string; extensions: string[] }[] {
  return container === 'webm'
    ? [{ name: 'WebM video', extensions: ['webm'] }]
    : [{ name: 'MP4 video', extensions: ['mp4'] }]
}

export interface ExportSinkDeps {
  pickSaveFile(defaultName: string, container: ExportContainer): Promise<string | null>
  demoKnown(demoId: string): Promise<boolean>
  fs?: ExportSinkFs
  newHandle?: () => string
  reveal(path: string): void | Promise<void>
  now?: () => number
}

const FINISHED_LIMIT = 8
const FINISHED_TTL_MS = 30 * 60 * 1000

export interface ExportSink {
  open(req: {
    demoId: string
    suggestedName: string
    container?: ExportContainer
  }): Promise<Outcome<ReplaysExportOpenResult>>
  write(req: { handle: string; position: number; bytes: Uint8Array }): Promise<Outcome<void>>
  finish(req: { handle: string }): Promise<Outcome<void>>
  abort(req: { handle: string }): Promise<Outcome<void>>
  /** Shows a recently finished export's file; the path never leaves main. */
  reveal(req: { handle: string }): Promise<Outcome<void>>
  /** Aborts every open export; resolves once their `.part` files are gone. */
  abortAll(): Promise<void>
}

interface OpenExport {
  readonly target: string
  readonly partPath: string
  readonly file: FileHandle
  /**
   * Every write of this export runs on this chain, in call order, and finish/abort wait for it
   * before closing: closing or renaming under a queued write would truncate the file, and Windows
   * cannot unlink a file that is still open. The chain never rejects.
   */
  queue: Promise<void>
  /** Set by the write that failed; that write has already closed the file and removed the `.part`. */
  failure: Outcome<never> | null
}

/**
 * Streams an export into a file the user picked. The bytes land in `<target>.part` and replace the
 * target only on finish, so an aborted or failed export never leaves a truncated video behind; the
 * picked path stays in main and the renderer holds only an opaque handle. (story 299)
 */
export function createExportSink(deps: ExportSinkDeps): ExportSink {
  const fs = deps.fs ?? nodeExportSinkFs
  const newHandle = deps.newHandle ?? randomUUID
  const now = deps.now ?? Date.now
  const exports = new Map<string, OpenExport>()
  // Map order is insertion order, so the first key is always the oldest finished export.
  const finished = new Map<string, { targetPath: string; finishedAt: number }>()

  // Removing the handle before any await is what refuses every write that arrives afterwards.
  function take(handle: string): OpenExport | undefined {
    const entry = exports.get(handle)
    if (entry !== undefined) exports.delete(handle)
    return entry
  }

  async function closeQuietly(entry: OpenExport): Promise<void> {
    try {
      await fs.close(entry.file)
    } catch {
      // a close that fails leaves nothing to release; removing the `.part` is what matters
    }
  }

  async function removePart(entry: OpenExport): Promise<void> {
    try {
      await fs.unlink(entry.partPath)
    } catch (err) {
      if (errnoCode(err) !== 'ENOENT') throw err
    }
  }

  async function removePartQuietly(entry: OpenExport): Promise<void> {
    try {
      await removePart(entry)
    } catch {
      // the caller is already answering a failure; a stale `.part` must not replace that answer
    }
  }

  async function writeAll(entry: OpenExport, position: number, bytes: Uint8Array): Promise<void> {
    let written = 0
    while (written < bytes.byteLength) {
      const { bytesWritten } = await fs.write(
        entry.file,
        bytes,
        written,
        bytes.byteLength - written,
        position + written,
      )
      if (bytesWritten <= 0) throw new Error('export write made no progress')
      written += bytesWritten
    }
  }

  async function writeChunk(
    handle: string,
    entry: OpenExport,
    position: number,
    bytes: Uint8Array,
  ): Promise<Outcome<void>> {
    if (entry.failure !== null) return fail('replays.export.error.unknownHandle')
    try {
      await writeAll(entry, position, bytes)
      return ok(undefined)
    } catch (err) {
      entry.failure =
        errnoCode(err) === 'ENOSPC'
          ? fail('replays.export.error.diskFull')
          : fail('replays.export.error.writeFailed')
      if (exports.get(handle) === entry) exports.delete(handle)
      await closeQuietly(entry)
      await removePartQuietly(entry)
      return entry.failure
    }
  }

  const sink: ExportSink = {
    async open({ demoId, suggestedName, container = 'mp4' }) {
      if (!(await deps.demoKnown(demoId))) return fail('replays.export.error.unknownDemo')
      const target = await deps.pickSaveFile(suggestedName, container)
      if (target === null) return ok({ cancelled: true })
      const partPath = `${target}.part`
      let file: FileHandle
      try {
        file = await fs.open(partPath, 'w')
      } catch {
        // the folder is gone, read-only or the name is refused - all one answer to the user
        return fail('replays.export.error.openFailed')
      }
      const handle = newHandle()
      exports.set(handle, { target, partPath, file, queue: Promise.resolve(), failure: null })
      return ok({ handle })
    },

    write({ handle, position, bytes }) {
      const entry = exports.get(handle)
      if (entry === undefined) return Promise.resolve(fail('replays.export.error.unknownHandle'))
      const result = entry.queue.then(() => writeChunk(handle, entry, position, bytes))
      entry.queue = result.then(
        () => undefined,
        () => undefined,
      )
      return result
    },

    async finish({ handle }) {
      const entry = take(handle)
      if (entry === undefined) return fail('replays.export.error.unknownHandle')
      await entry.queue
      if (entry.failure !== null) return entry.failure
      try {
        await fs.close(entry.file)
        await fs.rename(entry.partPath, entry.target)
      } catch {
        // close or rename refused (target locked, volume gone): the export is lost either way
        await removePartQuietly(entry)
        return fail('replays.export.error.finishFailed')
      }
      finished.set(handle, { targetPath: entry.target, finishedAt: now() })
      while (finished.size > FINISHED_LIMIT) finished.delete(finished.keys().next().value as string)
      return ok(undefined)
    },

    async reveal({ handle }) {
      const entry = finished.get(handle)
      if (entry === undefined) return fail('replays.export.error.unknownHandle')
      if (now() - entry.finishedAt > FINISHED_TTL_MS) {
        finished.delete(handle)
        return fail('replays.export.error.unknownHandle')
      }
      await deps.reveal(entry.targetPath)
      return ok(undefined)
    },

    async abort({ handle }) {
      const entry = take(handle)
      if (entry === undefined) return ok(undefined)
      await entry.queue
      if (entry.failure === null) {
        await closeQuietly(entry)
        await removePart(entry)
      }
      return ok(undefined)
    },

    async abortAll() {
      await Promise.all([...exports.keys()].map((handle) => sink.abort({ handle })))
    },
  }
  return sink
}
