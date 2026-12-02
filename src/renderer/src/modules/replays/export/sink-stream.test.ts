import { describe, expect, it } from 'vitest'
import { fail, ok, type Outcome } from '@shared/types'
import { createSinkStream } from './sink-stream'

type Pending = { position: number; bytes: Uint8Array; resolve: (o: Outcome<void>) => void }

function fakeWriter() {
  const calls: Pending[] = []
  let open = 0
  let peak = 0
  const write = (position: number, bytes: Uint8Array): Promise<Outcome<void>> =>
    new Promise((resolve) => {
      open++
      peak = Math.max(peak, open)
      calls.push({
        position,
        bytes,
        resolve: (o) => {
          open--
          resolve(o)
        },
      })
    })
  return { calls, write, peak: () => peak }
}

const chunk = (position: number) => ({
  type: 'write' as const,
  data: new Uint8Array([position, position + 1]),
  position,
})
const tick = () => new Promise<void>((r) => setTimeout(r, 0))

describe('sink stream', () => {
  it('never more than four writes in flight', async () => {
    const w = fakeWriter()
    const writer = createSinkStream(w.write).getWriter()
    const done = (async () => {
      for (let i = 0; i < 10; i++) await writer.write(chunk(i))
      await writer.close()
    })()
    await tick()
    expect(w.calls).toHaveLength(4)
    while (w.calls.some((c) => c.resolve) && w.calls.length < 10) {
      const before = w.calls.length
      w.calls[before - 4].resolve(ok(undefined))
      await tick()
      expect(w.calls.length).toBe(before + 1)
    }
    w.calls.slice(-4).forEach((c) => c.resolve(ok(undefined)))
    await done
    expect(w.peak()).toBe(4)
  })

  it('close waits for every in-flight write', async () => {
    const w = fakeWriter()
    const writer = createSinkStream(w.write).getWriter()
    await writer.write(chunk(0))
    let closed = false
    const closing = writer.close().then(() => (closed = true))
    await tick()
    expect(closed).toBe(false)
    w.calls[0].resolve(ok(undefined))
    await closing
    expect(closed).toBe(true)
  })

  it('a failed outcome errors the next write with its key', async () => {
    const w = fakeWriter()
    const writer = createSinkStream(w.write).getWriter()
    await writer.write(chunk(0))
    w.calls[0].resolve(fail('replays.export.error.diskFull'))
    await tick()
    await expect(writer.write(chunk(1))).rejects.toMatchObject({
      localized: { key: 'replays.export.error.diskFull' },
    })
  })

  it('a failed outcome errors close with its key', async () => {
    const w = fakeWriter()
    const writer = createSinkStream(w.write).getWriter()
    await writer.write(chunk(0))
    const closing = writer.close()
    w.calls[0].resolve(fail('replays.export.error.diskFull'))
    await expect(closing).rejects.toMatchObject({
      localized: { key: 'replays.export.error.diskFull' },
    })
  })

  it('a rejected write maps to the generic write error', async () => {
    const writer = createSinkStream(() => Promise.reject(new Error('boom'))).getWriter()
    await writer.write(chunk(0))
    await expect(writer.close()).rejects.toMatchObject({
      localized: { key: 'replays.export.error.writeFailed' },
    })
  })

  it('positions and bytes reach the writer intact', async () => {
    const w = fakeWriter()
    const writer = createSinkStream(w.write).getWriter()
    const source = chunk(7)
    await writer.write(source)
    source.data.fill(0)
    w.calls[0].resolve(ok(undefined))
    await writer.close()
    expect(w.calls[0].position).toBe(7)
    expect([...w.calls[0].bytes]).toEqual([7, 8])
  })
})
