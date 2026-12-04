import { EventEmitter } from 'node:events'
import { PassThrough, Writable } from 'node:stream'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fail, ok } from '@shared/types/common'
import {
  EXPORT_FFMPEG_PUSH_MAX_BYTES,
  EXPORT_FFMPEG_MAX_BPS,
  replaysExportFfmpegOpenSchema,
  replaysExportFfmpegPushSchema,
} from '@shared/replays/export-ffmpeg'
import { unwrapOk } from '../../../test-support/outcome'
import {
  createFfmpegExport,
  ffmpegArgs,
  type ExportFfmpegFs,
  type FfmpegChild,
  type FfmpegEncodeParams,
  type FfmpegSpawn,
} from './export-ffmpeg'

const BIN = 'C:/q2l/ffmpeg/ffmpeg.exe'
const TARGET = 'C:/videos/clip.mp4'
const PART = `${TARGET}.part`
const PARAMS: FfmpegEncodeParams = { fps: 60, videoBps: 8_000_000, audioBps: 192_000 }
const bytes = (n: number): Uint8Array => new Uint8Array(n).fill(7)

// Lets stream callbacks and promise chains run without involving the (possibly faked) clock.
const settle = async (): Promise<void> => {
  for (let i = 0; i < 5; i++) await new Promise<void>((r) => setImmediate(r))
}

/** A child whose stdin accepts writes only when `release()` is called. */
class FakeChild extends EventEmitter implements FfmpegChild {
  readonly pid = 4242
  readonly stderr = new PassThrough()
  readonly written: Buffer[] = []
  readonly kill = vi.fn(() => true)
  private readonly held: (() => void)[] = []
  readonly stdin: Writable

  constructor(opts: { holdWrites?: boolean; highWaterMark?: number } = {}) {
    super()
    this.stdin = new Writable({
      highWaterMark: opts.highWaterMark ?? 16 * 1024,
      write: (chunk: Buffer, _enc, cb) => {
        this.written.push(chunk)
        if (opts.holdWrites === true) this.held.push(() => cb())
        else cb()
      },
    })
  }

  release(): void {
    for (const cb of this.held.splice(0)) cb()
  }

  exit(code: number | null): void {
    this.emit('exit', code)
  }
}

function makeExport(
  opts: { enabled?: boolean; binaryExists?: boolean; child?: FakeChild; log?: () => void } = {},
) {
  const child = opts.child ?? new FakeChild()
  const spawn = vi.fn<FfmpegSpawn>(() => child)
  const fs = {
    exists: vi.fn(async (p: string) => p === BIN && opts.binaryExists !== false),
    rename: vi.fn(async (_from: string, _to: string) => {}),
    unlink: vi.fn(async (_path: string) => {}),
  } satisfies ExportFfmpegFs
  const service = createFfmpegExport({
    spawn,
    fs,
    binaryPath: BIN,
    enabled: opts.enabled ?? true,
    killTimeoutMs: 3000,
    newHandle: () => '7c1e4c3a-0000-4000-8000-000000000001',
    log: opts.log,
  })
  return { service, spawn, fs, child }
}

async function openHandle(service: ReturnType<typeof makeExport>['service']): Promise<string> {
  return unwrapOk<{ handle: string }>(await service.open(TARGET, PARAMS)).handle
}

describe('ffmpeg export', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('the argument array is fixed and carries only numbers from the request', async () => {
    expect(ffmpegArgs(PART, { fps: 30, videoBps: 5_000_000, audioBps: 128_000 })).toEqual([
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
      '5000000',
      '-pix_fmt',
      'yuv420p',
      '-r',
      '30',
      '-c:a',
      'aac',
      '-b:a',
      '128000',
      '-movflags',
      '+faststart',
      '-f',
      'mp4',
      '-y',
      PART,
    ])
    for (const bad of [
      { ...PARAMS, fps: 0 },
      { ...PARAMS, fps: 241 },
      { ...PARAMS, fps: 29.97 },
      { ...PARAMS, videoBps: Number.NaN },
      { ...PARAMS, audioBps: -1 },
    ]) {
      expect(() => ffmpegArgs(PART, bad)).toThrow(RangeError)
    }

    const { service, spawn } = makeExport()
    await openHandle(service)
    expect(spawn).toHaveBeenCalledWith(BIN, ffmpegArgs(PART, PARAMS), {
      stdio: ['pipe', 'ignore', 'pipe'],
      shell: false,
      windowsHide: true,
    })
  })

  it('with the flag off no process is spawned', async () => {
    const { service, spawn } = makeExport({ enabled: false })
    expect(await service.open(TARGET, PARAMS)).toEqual(fail('replays.export.error.ffmpegDisabled'))
    expect(spawn).not.toHaveBeenCalled()
  })

  it('a missing binary is refused before anything is spawned', async () => {
    const { service, spawn } = makeExport({ binaryExists: false })
    expect(await service.open(TARGET, PARAMS)).toEqual(fail('replays.export.error.ffmpegMissing'))
    expect(spawn).not.toHaveBeenCalled()
  })

  it('a push without an open export is refused', async () => {
    const { service } = makeExport()
    expect(await service.push('7c1e4c3a-0000-4000-8000-00000000ffff', 0, bytes(4))).toEqual(
      fail('replays.export.error.unknownHandle'),
    )
  })

  it('an out-of-order push is refused', async () => {
    const { service, child } = makeExport()
    const handle = await openHandle(service)
    expect(await service.push(handle, 1, bytes(4))).toEqual(fail('replays.export.error.outOfOrder'))
    expect(await service.push(handle, 0, bytes(4))).toEqual(ok(undefined))
    expect(await service.push(handle, 0, bytes(4))).toEqual(fail('replays.export.error.outOfOrder'))
    expect(await service.push(handle, 1, bytes(4))).toEqual(ok(undefined))
    expect(child.written).toHaveLength(2)
  })

  it('a push resolves only after the pipe has drained', async () => {
    const child = new FakeChild({ holdWrites: true, highWaterMark: 4 })
    const { service } = makeExport({ child })
    const handle = await openHandle(service)
    let resolved = false
    const pushed = service.push(handle, 0, bytes(64)).then((r) => {
      resolved = true
      return r
    })
    await settle()
    expect(child.written).toHaveLength(1)
    expect(resolved).toBe(false)
    child.release()
    expect(await pushed).toEqual(ok(undefined))
  })

  it('a push into an ffmpeg that died fails the export and removes the partial file', async () => {
    const child = new FakeChild()
    const { service, fs } = makeExport({ child })
    const handle = await openHandle(service)
    child.exit(1)
    child.stdin.destroy(Object.assign(new Error('write EPIPE'), { code: 'EPIPE' }))
    expect(await service.push(handle, 0, bytes(4))).toEqual(
      fail('replays.export.error.encodeFailed'),
    )
    expect(fs.unlink).toHaveBeenCalledWith(PART)
    expect(await service.push(handle, 1, bytes(4))).toEqual(
      fail('replays.export.error.unknownHandle'),
    )
  })

  it('finish ends stdin and renames the partial file once ffmpeg exits 0', async () => {
    const { service, child, fs } = makeExport()
    const handle = await openHandle(service)
    const finished = service.finish(handle)
    await settle()
    expect(child.stdin.writableEnded).toBe(true)
    expect(fs.rename).not.toHaveBeenCalled()
    child.exit(0)
    expect(await finished).toEqual(ok(undefined))
    expect(fs.rename).toHaveBeenCalledWith(PART, TARGET)
    expect(fs.unlink).not.toHaveBeenCalled()
    expect(await service.push(handle, 0, bytes(4))).toEqual(
      fail('replays.export.error.unknownHandle'),
    )
  })

  it('finish never renames when ffmpeg exits non-zero, deletes the partial file and logs stderr in main', async () => {
    const log = vi.fn()
    const child = new FakeChild()
    const { service, fs } = makeExport({ child, log })
    const handle = await openHandle(service)
    child.stderr.write('Invalid data found when processing input\n')
    const finished = service.finish(handle)
    await settle()
    child.exit(1)
    expect(await finished).toEqual(fail('replays.export.error.encodeFailed'))
    expect(fs.rename).not.toHaveBeenCalled()
    expect(fs.unlink).toHaveBeenCalledWith(PART)
    expect(log).toHaveBeenCalledWith(expect.stringContaining('Invalid data found'))
  })

  it('cancel ends stdin, kills after the timeout and deletes the partial file', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const { service, child, fs } = makeExport()
    const handle = await openHandle(service)
    let aborted = false
    const abort = service.abort(handle).then((r) => {
      aborted = true
      return r
    })
    await settle()
    expect(child.stdin.writableEnded).toBe(true)
    vi.advanceTimersByTime(2999)
    expect(child.kill).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(child.kill).toHaveBeenCalledTimes(1)
    await settle()
    expect(fs.unlink).not.toHaveBeenCalled()
    expect(aborted).toBe(false)

    child.exit(null)
    expect(await abort).toEqual(ok(undefined))
    expect(fs.unlink).toHaveBeenCalledWith(PART)
    expect(fs.rename).not.toHaveBeenCalled()
  })

  it('an ffmpeg that exits on end of input is not killed', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const { service, child, fs } = makeExport()
    const handle = await openHandle(service)
    const abort = service.abort(handle)
    await settle()
    child.exit(0)
    await abort
    vi.advanceTimersByTime(10_000)
    expect(child.kill).not.toHaveBeenCalled()
    expect(fs.unlink).toHaveBeenCalledWith(PART)
  })

  it('abortAll stops a finishing encode and resolves only after it exited', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const { service, child, fs } = makeExport()
    const handle = await openHandle(service)
    const finished = service.finish(handle)
    let allDone = false
    const all = service.abortAll().then(() => {
      allDone = true
    })
    vi.advanceTimersByTime(3000)
    expect(child.kill).toHaveBeenCalledTimes(1)
    await settle()
    expect(allDone).toBe(false)
    expect(fs.unlink).not.toHaveBeenCalled()

    child.exit(null)
    await all
    expect(fs.unlink).toHaveBeenCalledWith(PART)
    expect(await finished).toEqual(fail('replays.export.error.encodeFailed'))
    expect(fs.rename).not.toHaveBeenCalled()
  })
})

describe('ffmpeg export payload schemas', () => {
  const handle = '00000000-0000-4000-8000-000000000000'

  it('a push payload with a path or a bad size is refused by its schema', () => {
    const push = replaysExportFfmpegPushSchema
    expect(push.safeParse({ handle, seq: 0, bytes: bytes(4) }).success).toBe(true)
    expect(push.safeParse({ handle, seq: 0, bytes: bytes(4), path: 'C:/x.mp4' }).success).toBe(
      false,
    )
    expect(push.safeParse({ handle, seq: 0, bytes: new Uint8Array(0) }).success).toBe(false)
    expect(
      push.safeParse({ handle, seq: 0, bytes: new Uint8Array(EXPORT_FFMPEG_PUSH_MAX_BYTES + 1) })
        .success,
    ).toBe(false)
    expect(push.safeParse({ handle, seq: 0, bytes: [1, 2, 3] }).success).toBe(false)
    expect(push.safeParse({ handle, seq: 0, bytes: new Uint16Array(2) }).success).toBe(false)
    expect(push.safeParse({ handle, seq: -1, bytes: bytes(4) }).success).toBe(false)
    expect(push.safeParse({ handle: 'nope', seq: 0, bytes: bytes(4) }).success).toBe(false)
  })

  it('an open payload carries no path and bounds fps', () => {
    const open = replaysExportFfmpegOpenSchema
    const base = { demoId: 'd1', suggestedName: 'clip.mp4', fps: 60, videoBps: 1, audioBps: 1 }
    expect(open.safeParse(base).success).toBe(true)
    expect(open.safeParse({ ...base, path: 'C:/x.mp4' }).success).toBe(false)
    expect(open.safeParse({ ...base, fps: 0 }).success).toBe(false)
    expect(open.safeParse({ ...base, fps: 241 }).success).toBe(false)
    expect(open.safeParse({ ...base, videoBps: EXPORT_FFMPEG_MAX_BPS }).success).toBe(true)
    expect(open.safeParse({ ...base, videoBps: EXPORT_FFMPEG_MAX_BPS + 1 }).success).toBe(false)
    expect(open.safeParse({ ...base, audioBps: EXPORT_FFMPEG_MAX_BPS + 1 }).success).toBe(false)
    expect(open.safeParse({ ...base, suggestedName: '../a.mp4' }).success).toBe(false)
  })
})
