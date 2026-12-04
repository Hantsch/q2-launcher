import { randomUUID } from 'node:crypto'
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import type { ReplaysExportOpenResult } from '@shared/replays/export-sink'
import { fail, ok } from '@shared/types/common'
import { unwrapOk } from '../../../test-support/outcome'
import { installTempDir } from '../../../test-support/temp-dir'
import {
  createExportSink,
  exportSaveFilters,
  nodeExportSinkFs,
  type ExportSink,
  type ExportSinkFs,
} from './export-sink'

const DEMO = 'demo-1'
const text = (s: string): Uint8Array => new TextEncoder().encode(s)
// Lets queued promise chains run without involving a clock.
const settle = async (): Promise<void> => {
  for (let i = 0; i < 5; i++) await new Promise<void>((r) => setImmediate(r))
}

function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve!: () => void
  const promise = new Promise<void>((r) => (resolve = r))
  return { promise, resolve }
}

/** Real fs whose writes wait until `release()`. */
function heldWritesFs(): { fs: ExportSinkFs; release: () => void } {
  const gate = deferred()
  const fs: ExportSinkFs = {
    ...nodeExportSinkFs,
    write: async (...args) => {
      await gate.promise
      return nodeExportSinkFs.write(...args)
    },
  }
  return { fs, release: gate.resolve }
}

async function openHandle(sink: ExportSink): Promise<string> {
  const opened = unwrapOk<ReplaysExportOpenResult>(
    await sink.open({ demoId: DEMO, suggestedName: 'clip.mp4' }),
  )
  if (!('handle' in opened)) throw new Error('expected a handle')
  return opened.handle
}

describe('export sink', () => {
  const dir = installTempDir('q2l-export-sink-')

  function makeSink(opts: { fs?: ExportSinkFs; picked?: (string | null)[] } = {}) {
    const picked = opts.picked ?? [join(dir(), 'out.mp4')]
    let calls = 0
    const pickSaveFile = vi.fn(async (_defaultName: string) => picked[calls++ % picked.length])
    const demoKnown = vi.fn(async (demoId: string) => demoId === DEMO)
    const reveal = vi.fn((_path: string): void => {})
    const clock = { ms: 0 }
    const sink = createExportSink({
      pickSaveFile,
      demoKnown,
      fs: opts.fs,
      reveal,
      now: () => clock.ms,
    })
    return { sink, pickSaveFile, reveal, clock, target: join(dir(), 'out.mp4') }
  }

  async function finishOne(sink: ExportSink): Promise<string> {
    const handle = await openHandle(sink)
    expect(await sink.finish({ handle })).toEqual(ok(undefined))
    return handle
  }

  it("reveal shows the finished export's file", async () => {
    const { sink, reveal, target } = makeSink()
    const handle = await finishOne(sink)
    expect(await sink.reveal({ handle })).toEqual(ok(undefined))
    expect(reveal).toHaveBeenCalledWith(target)
  })

  it('reveal refuses an unknown, aborted or expired handle', async () => {
    const { sink, reveal, clock } = makeSink()
    const refused = fail('replays.export.error.unknownHandle')
    expect(await sink.reveal({ handle: 'never-opened' })).toEqual(refused)

    const open = await openHandle(sink)
    expect(await sink.reveal({ handle: open })).toEqual(refused)
    await sink.abort({ handle: open })
    expect(await sink.reveal({ handle: open })).toEqual(refused)

    const done = await finishOne(sink)
    clock.ms = 30 * 60 * 1000
    expect(await sink.reveal({ handle: done })).toEqual(ok(undefined))
    clock.ms = 30 * 60 * 1000 + 1
    expect(await sink.reveal({ handle: done })).toEqual(refused)
    expect(reveal).toHaveBeenCalledTimes(1)
  })

  it('only the last 8 finished exports can be revealed', async () => {
    const { sink, reveal } = makeSink()
    const handles: string[] = []
    for (let i = 0; i < 9; i++) handles.push(await finishOne(sink))
    expect(await sink.reveal({ handle: handles[0] })).toEqual(
      fail('replays.export.error.unknownHandle'),
    )
    expect(await sink.reveal({ handle: handles[1] })).toEqual(ok(undefined))
    expect(await sink.reveal({ handle: handles[8] })).toEqual(ok(undefined))
    expect(reveal).toHaveBeenCalledTimes(2)
  })

  it('a webm open offers the WebM filter and passes the container to the dialog', async () => {
    expect(exportSaveFilters('webm')).toEqual([{ name: 'WebM video', extensions: ['webm'] }])
    expect(exportSaveFilters('mp4')).toEqual([{ name: 'MP4 video', extensions: ['mp4'] }])
    const { sink, pickSaveFile } = makeSink()
    await sink.open({ demoId: DEMO, suggestedName: 'clip.webm', container: 'webm' })
    expect(pickSaveFile).toHaveBeenCalledWith('clip.webm', 'webm')
  })

  it('chunks written out of order, including a jump back to position 0, give the expected file after finish', async () => {
    const { sink, pickSaveFile, target } = makeSink()
    await writeFile(target, 'an older export that is replaced')
    const handle = await openHandle(sink)
    expect(pickSaveFile).toHaveBeenCalledWith('clip.mp4', 'mp4')

    expect(await sink.write({ handle, position: 6, bytes: text('world!') })).toEqual(ok(undefined))
    expect(await sink.write({ handle, position: 0, bytes: text('hel') })).toEqual(ok(undefined))
    expect(await sink.write({ handle, position: 3, bytes: text('lo ') })).toEqual(ok(undefined))
    expect(await sink.finish({ handle })).toEqual(ok(undefined))

    expect(await readFile(target, 'utf8')).toBe('hello world!')
    expect(await readdir(dir())).toEqual(['out.mp4'])
  })

  it('a write that the fs takes only partly is completed', async () => {
    const fs: ExportSinkFs = {
      ...nodeExportSinkFs,
      write: (file, bytes, offset, length, position) =>
        nodeExportSinkFs.write(file, bytes, offset, Math.min(length, 2), position),
    }
    const { sink, target } = makeSink({ fs })
    const handle = await openHandle(sink)
    await sink.write({ handle, position: 0, bytes: text('abcdefg') })
    await sink.finish({ handle })
    expect(await readFile(target, 'utf8')).toBe('abcdefg')
  })

  it('finish waits for writes still in flight', async () => {
    const held = heldWritesFs()
    const { sink, target } = makeSink({ fs: held.fs })
    const handle = await openHandle(sink)

    const written = sink.write({ handle, position: 0, bytes: text('abc') })
    let finished = false
    const finishing = sink.finish({ handle }).then((r) => {
      finished = true
      return r
    })
    await settle()
    expect(finished).toBe(false)
    expect(await readdir(dir())).toEqual(['out.mp4.part'])

    held.release()
    expect(await written).toEqual(ok(undefined))
    expect(await finishing).toEqual(ok(undefined))
    expect(await readFile(target, 'utf8')).toBe('abc')
    expect(await readdir(dir())).toEqual(['out.mp4'])
  })

  it('a dismissed save dialog answers cancelled and creates no file', async () => {
    const { sink } = makeSink({ picked: [null] })
    expect(unwrapOk(await sink.open({ demoId: DEMO, suggestedName: 'clip.mp4' }))).toEqual({
      cancelled: true,
    })
    expect(await readdir(dir())).toEqual([])
  })

  it('an unknown demo opens no dialog', async () => {
    const { sink, pickSaveFile } = makeSink()
    expect(await sink.open({ demoId: 'other', suggestedName: 'clip.mp4' })).toEqual(
      fail('replays.export.error.unknownDemo'),
    )
    expect(pickSaveFile).not.toHaveBeenCalled()
    expect(await readdir(dir())).toEqual([])
  })

  it('a target folder that cannot be opened answers openFailed', async () => {
    const { sink } = makeSink({ picked: [join(dir(), 'missing', 'out.mp4')] })
    expect(await sink.open({ demoId: DEMO, suggestedName: 'clip.mp4' })).toEqual(
      fail('replays.export.error.openFailed'),
    )
  })

  it('abort deletes the partial file', async () => {
    const { sink } = makeSink()
    const handle = await openHandle(sink)
    await sink.write({ handle, position: 0, bytes: text('abc') })
    expect(await readdir(dir())).toEqual(['out.mp4.part'])

    expect(await sink.abort({ handle })).toEqual(ok(undefined))
    expect(await readdir(dir())).toEqual([])
  })

  it('abort while writes are in flight leaves no file', async () => {
    const held = heldWritesFs()
    const { sink } = makeSink({ fs: held.fs })
    const handle = await openHandle(sink)

    const written = sink.write({ handle, position: 0, bytes: text('abc') })
    const aborting = sink.abort({ handle })
    await settle()
    held.release()
    await written
    expect(await aborting).toEqual(ok(undefined))
    expect(await readdir(dir())).toEqual([])
  })

  it('a write after abort is refused as an unknown handle', async () => {
    const { sink } = makeSink()
    const handle = await openHandle(sink)
    await sink.abort({ handle })
    expect(await sink.write({ handle, position: 0, bytes: text('abc') })).toEqual(
      fail('replays.export.error.unknownHandle'),
    )
    expect(await readdir(dir())).toEqual([])
  })

  it('an unknown, finished or never-issued handle is refused and nothing is written', async () => {
    const { sink, target } = makeSink()
    const finished = await openHandle(sink)
    await sink.write({ handle: finished, position: 0, bytes: text('done') })
    await sink.finish({ handle: finished })
    const aborted = await openHandle(sink)
    await sink.abort({ handle: aborted })
    const before = await readdir(dir())

    for (const handle of [aborted, finished, randomUUID()]) {
      expect(await sink.write({ handle, position: 0, bytes: text('xxxx') })).toEqual(
        fail('replays.export.error.unknownHandle'),
      )
      expect(await sink.finish({ handle })).toEqual(fail('replays.export.error.unknownHandle'))
      expect(await sink.abort({ handle })).toEqual(ok(undefined))
    }
    expect(await readdir(dir())).toEqual(before)
    expect(await readFile(target, 'utf8')).toBe('done')
  })

  it('a write failing with ENOSPC answers diskFull and deletes the partial file', async () => {
    const fs: ExportSinkFs = {
      ...nodeExportSinkFs,
      write: () => Promise.reject(Object.assign(new Error('no space'), { code: 'ENOSPC' })),
    }
    const { sink } = makeSink({ fs })
    const handle = await openHandle(sink)

    expect(await sink.write({ handle, position: 0, bytes: text('abc') })).toEqual(
      fail('replays.export.error.diskFull'),
    )
    expect(await readdir(dir())).toEqual([])
    expect(await sink.write({ handle, position: 3, bytes: text('def') })).toEqual(
      fail('replays.export.error.unknownHandle'),
    )
  })

  it('writes and a finish queued behind a failing write are refused and nothing is renamed', async () => {
    const fs: ExportSinkFs = {
      ...nodeExportSinkFs,
      write: () => Promise.reject(Object.assign(new Error('io'), { code: 'EIO' })),
    }
    const { sink } = makeSink({ fs })
    const handle = await openHandle(sink)

    const first = sink.write({ handle, position: 0, bytes: text('abc') })
    const second = sink.write({ handle, position: 3, bytes: text('def') })
    const finishing = sink.finish({ handle })
    expect(await first).toEqual(fail('replays.export.error.writeFailed'))
    expect(await second).toEqual(fail('replays.export.error.unknownHandle'))
    expect(await finishing).toEqual(fail('replays.export.error.writeFailed'))
    expect(await readdir(dir())).toEqual([])
  })

  it("abortAll deletes every open handle's partial file", async () => {
    const { sink } = makeSink({ picked: [join(dir(), 'a.mp4'), join(dir(), 'b.mp4')] })
    const a = await openHandle(sink)
    const b = await openHandle(sink)
    await sink.write({ handle: a, position: 0, bytes: text('aaa') })
    await sink.write({ handle: b, position: 0, bytes: text('bbb') })
    expect((await readdir(dir())).sort()).toEqual(['a.mp4.part', 'b.mp4.part'])

    await sink.abortAll()
    expect(await readdir(dir())).toEqual([])
    expect(await sink.write({ handle: a, position: 3, bytes: text('a') })).toEqual(
      fail('replays.export.error.unknownHandle'),
    )
  })
})
