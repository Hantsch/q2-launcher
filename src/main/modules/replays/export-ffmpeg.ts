import { spawn as nodeSpawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { access } from 'node:fs/promises'
import type { Readable, Writable } from 'node:stream'
import { EXPORT_FFMPEG_MAX_BPS } from '@shared/replays/export-ffmpeg'
import { fail, ok, type Outcome } from '@shared/types/common'
import { nodeExportSinkFs, type ExportSinkFs } from './export-sink'
import { errnoCode } from './fs-steps'

export interface FfmpegEncodeParams {
  fps: number
  videoBps: number
  audioBps: number
}

const isIntIn = (v: number, min: number, max: number): boolean =>
  Number.isInteger(v) && v >= min && v <= max

/**
 * The whole ffmpeg command line. Only the three integers come from the request and the part path
 * from main's own save dialog; a value that is not an in-range integer never reaches argv. The
 * output muxer is named explicitly because ffmpeg cannot infer it from a `.part` extension.
 */
export function ffmpegArgs(partPath: string, p: FfmpegEncodeParams): string[] {
  if (
    !isIntIn(p.fps, 1, 240) ||
    !isIntIn(p.videoBps, 1, EXPORT_FFMPEG_MAX_BPS) ||
    !isIntIn(p.audioBps, 1, EXPORT_FFMPEG_MAX_BPS)
  ) {
    throw new RangeError('ffmpeg encode parameters must be in-range integers')
  }
  return [
    '-hide_banner',
    '-loglevel',
    'error',
    '-f',
    'matroska',
    '-i',
    'pipe:0',
    '-c:v',
    'libx264',
    '-preset',
    'veryfast',
    '-b:v',
    String(p.videoBps),
    '-pix_fmt',
    'yuv420p',
    '-r',
    String(p.fps),
    '-c:a',
    'aac',
    '-b:a',
    String(p.audioBps),
    '-movflags',
    '+faststart',
    '-f',
    'mp4',
    '-y',
    partPath,
  ]
}

/** The slice of a child process the export drives; node's `ChildProcess` satisfies it. */
export interface FfmpegChild {
  readonly pid?: number | undefined
  readonly stdin: Writable | null
  readonly stderr: Readable | null
  kill(): boolean
  once(event: 'exit', listener: (code: number | null) => void): unknown
  on(event: 'error', listener: (err: Error) => void): unknown
}

export interface FfmpegSpawnOptions {
  stdio: ['pipe', 'ignore', 'pipe']
  shell: false
  windowsHide: true
}

export type FfmpegSpawn = (
  command: string,
  args: string[],
  options: FfmpegSpawnOptions,
) => FfmpegChild

export const nodeFfmpegSpawn: FfmpegSpawn = (command, args, options) =>
  nodeSpawn(command, args, options)

export type ExportFfmpegFs = Pick<ExportSinkFs, 'rename' | 'unlink'> & {
  exists(path: string): Promise<boolean>
}

export const nodeExportFfmpegFs: ExportFfmpegFs = {
  exists: (path) =>
    access(path).then(
      () => true,
      () => false,
    ),
  rename: nodeExportSinkFs.rename,
  unlink: nodeExportSinkFs.unlink,
}

export interface FfmpegExportDeps {
  spawn: FfmpegSpawn
  fs: ExportFfmpegFs
  binaryPath: string
  enabled: boolean
  killTimeoutMs?: number
  newHandle?: () => string
  /** Receives ffmpeg's last stderr text when an encode fails; it never crosses IPC. */
  log?: (message: string) => void
}

export interface FfmpegExport {
  open(target: string, params: FfmpegEncodeParams): Promise<Outcome<{ handle: string }>>
  push(handle: string, seq: number, bytes: Uint8Array): Promise<Outcome<void>>
  finish(handle: string): Promise<Outcome<void>>
  abort(handle: string): Promise<Outcome<void>>
  /** Stops every running ffmpeg; resolves once each has exited and its `.part` is gone. */
  abortAll(): Promise<void>
}

const STDERR_TAIL_CHARS = 2000

interface RunningExport {
  readonly handle: string
  readonly target: string
  readonly partPath: string
  readonly child: FfmpegChild
  readonly stdin: Writable
  /** Resolves with the exit code once the process is gone; never rejects. */
  readonly exited: Promise<number | null>
  alive: boolean
  state: 'open' | 'finishing' | 'stopping'
  nextSeq: number
  stderrTail: string
  stopped: Promise<void> | null
}

/**
 * Encodes an export by piping the renderer's Matroska stream into the bundled ffmpeg, which writes
 * `<target>.part`; the part replaces the target only when ffmpeg exits 0, so a cancelled or failed
 * encode never leaves a truncated video. The renderer holds only an opaque handle. (story 313)
 */
export function createFfmpegExport(deps: FfmpegExportDeps): FfmpegExport {
  const killTimeoutMs = deps.killTimeoutMs ?? 3000
  const newHandle = deps.newHandle ?? randomUUID
  // An entry stays until finish or stop has settled its `.part`, so abortAll also reaches a
  // finishing encode and an abort still cleans up after an ffmpeg that crashed on its own.
  const exports = new Map<string, RunningExport>()

  async function removePartQuietly(entry: RunningExport): Promise<void> {
    try {
      await deps.fs.unlink(entry.partPath)
    } catch (err) {
      // the caller is already answering; a stale `.part` must not replace that answer
      if (errnoCode(err) !== 'ENOENT')
        deps.log?.(`ffmpeg export: could not remove ${entry.partPath}`)
    }
  }

  /**
   * Ends stdin so ffmpeg can stop on its own, kills it if it has not exited after the timeout,
   * and unlinks the `.part` only after `exit`: Windows cannot delete a file the child still holds,
   * and returning before `exit` would leave an orphan ffmpeg behind a quitting app.
   */
  function stop(entry: RunningExport): Promise<void> {
    if (entry.stopped !== null) return entry.stopped
    entry.state = 'stopping'
    entry.stopped = (async () => {
      entry.stdin.end()
      const timer = entry.alive ? setTimeout(() => entry.child.kill(), killTimeoutMs) : undefined
      await entry.exited
      clearTimeout(timer)
      await removePartQuietly(entry)
      forget(entry)
    })()
    return entry.stopped
  }

  function forget(entry: RunningExport): void {
    if (exports.get(entry.handle) === entry) exports.delete(entry.handle)
  }

  /** Resolves true once the chunk is flushed to the pipe and the stream has drained below its mark. */
  function write(stdin: Writable, bytes: Uint8Array): Promise<boolean> {
    let needsDrain = false
    const flushed = new Promise<boolean>((resolve) => {
      needsDrain = !stdin.write(bytes, (err) => resolve(err == null))
    })
    if (!needsDrain) return flushed
    const drained = new Promise<void>((resolve) => {
      const done = (): void => {
        stdin.off('drain', done)
        stdin.off('close', done)
        resolve()
      }
      stdin.on('drain', done)
      stdin.on('close', done)
    })
    return Promise.all([flushed, drained]).then(([wrote]) => wrote)
  }

  return {
    async open(target, params) {
      if (!deps.enabled) return fail('replays.export.error.ffmpegDisabled')
      if (!(await deps.fs.exists(deps.binaryPath)))
        return fail('replays.export.error.ffmpegMissing')
      const partPath = `${target}.part`
      let child: FfmpegChild
      try {
        child = deps.spawn(deps.binaryPath, ffmpegArgs(partPath, params), {
          stdio: ['pipe', 'ignore', 'pipe'],
          shell: false,
          windowsHide: true,
        })
      } catch {
        // spawn throws synchronously on an unusable binary; the user sees the same key as any encode failure.
        return fail('replays.export.error.encodeFailed')
      }
      const stdin = child.stdin
      if (stdin === null) {
        child.kill()
        return fail('replays.export.error.encodeFailed')
      }
      const handle = newHandle()
      const exited = new Promise<number | null>((resolve) => {
        child.once('exit', (code) => resolve(code))
        // Without a pid the process never started and no `exit` follows; with one, an `error`
        // (a failed kill) does not mean it is gone, so only `exit` may release the `.part`.
        child.on('error', () => {
          if (child.pid === undefined) resolve(null)
        })
      })
      const entry: RunningExport = {
        handle,
        target,
        partPath,
        child,
        stdin,
        exited,
        alive: true,
        state: 'open',
        nextSeq: 0,
        stderrTail: '',
        stopped: null,
      }
      void exited.then(() => {
        entry.alive = false
      })
      // A write into a pipe whose reader died emits EPIPE here; unhandled it would crash main.
      // The write callbacks already carry the failure to the push that caused it.
      stdin.on('error', () => {})
      // stderr must be consumed or ffmpeg blocks once the pipe buffer fills.
      child.stderr?.setEncoding('utf8')
      child.stderr?.on('data', (text: string) => {
        entry.stderrTail = (entry.stderrTail + text).slice(-STDERR_TAIL_CHARS)
      })
      exports.set(handle, entry)
      return ok({ handle })
    },

    push(handle, seq, bytes) {
      const entry = exports.get(handle)
      if (entry === undefined || entry.state !== 'open') {
        return Promise.resolve(fail('replays.export.error.unknownHandle'))
      }
      if (seq !== entry.nextSeq) return Promise.resolve(fail('replays.export.error.outOfOrder'))
      // Claimed before any await, so a second push with the same seq is refused, not interleaved.
      entry.nextSeq += 1
      return write(entry.stdin, bytes).then(async (wrote) => {
        if (wrote) return ok(undefined)
        deps.log?.(`ffmpeg export failed while encoding: ${entry.stderrTail}`)
        await stop(entry)
        return fail('replays.export.error.encodeFailed')
      })
    },

    async finish(handle) {
      const entry = exports.get(handle)
      if (entry === undefined || entry.state !== 'open') {
        return fail('replays.export.error.unknownHandle')
      }
      entry.state = 'finishing'
      // No kill timeout here: ffmpeg may legitimately need a while for the tail and the faststart pass.
      entry.stdin.end()
      const code = await entry.exited
      // finish outlives stop only to answer; stop forgets the entry itself.
      if (entry.stopped !== null) {
        await entry.stopped
        return fail('replays.export.error.encodeFailed')
      }
      try {
        if (code !== 0) {
          deps.log?.(`ffmpeg export exited with ${String(code)}: ${entry.stderrTail}`)
          await removePartQuietly(entry)
          return fail('replays.export.error.encodeFailed')
        }
        try {
          await deps.fs.rename(entry.partPath, entry.target)
        } catch {
          // The failed rename is reported through the key; the partial file must not outlive it.
          await removePartQuietly(entry)
          return fail('replays.export.error.finishFailed')
        }
        return ok(undefined)
      } finally {
        forget(entry)
      }
    },

    async abort(handle) {
      const entry = exports.get(handle)
      if (entry !== undefined) await stop(entry)
      return ok(undefined)
    },

    async abortAll() {
      await Promise.all([...exports.values()].map(stop))
    },
  }
}
