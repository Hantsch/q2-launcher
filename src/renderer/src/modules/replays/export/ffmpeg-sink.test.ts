import { describe, expect, it } from 'vitest'
import { EXPORT_FFMPEG_PUSH_MAX_BYTES } from '@shared/replays/export-ffmpeg'
import { fail, ok, type Outcome } from '@shared/types'
import { createFfmpegSink, type FfmpegPush } from './ffmpeg-sink'

const pushes: { seq: number; size: number }[] = []
function recorder(result: () => Outcome<void> = () => ok(undefined)): FfmpegPush {
  pushes.length = 0
  return async ({ seq, bytes }) => {
    pushes.push({ seq, size: bytes.byteLength })
    return result()
  }
}
const chunk = (position: number, size: number) => ({
  type: 'write' as const,
  data: new Uint8Array(size),
  position,
})

describe('ffmpeg sink', () => {
  it('pushes carry consecutive seq numbers in chunk order', async () => {
    const writer = createFfmpegSink(recorder(), 'h').getWriter()
    await writer.write(chunk(0, 3))
    await writer.write(chunk(3, 5))
    await writer.close()
    expect(pushes).toEqual([
      { seq: 0, size: 3 },
      { seq: 1, size: 5 },
    ])
  })

  it('a chunk that does not continue the previous one is refused', async () => {
    const writer = createFfmpegSink(recorder(), 'h').getWriter()
    await writer.write(chunk(0, 3))
    await writer.write(chunk(10, 2)).catch(() => undefined)
    await expect(writer.close()).rejects.toMatchObject({
      localized: { key: 'replays.export.error.writeFailed' },
    })
    expect(pushes).toHaveLength(1)
  })

  it('a chunk over 8 MiB is split into pushes with their own seq', async () => {
    const writer = createFfmpegSink(recorder(), 'h').getWriter()
    await writer.write(chunk(0, EXPORT_FFMPEG_PUSH_MAX_BYTES * 2 + 1))
    await writer.write(chunk(EXPORT_FFMPEG_PUSH_MAX_BYTES * 2 + 1, 4))
    await writer.close()
    expect(pushes).toEqual([
      { seq: 0, size: EXPORT_FFMPEG_PUSH_MAX_BYTES },
      { seq: 1, size: EXPORT_FFMPEG_PUSH_MAX_BYTES },
      { seq: 2, size: 1 },
      { seq: 3, size: 4 },
    ])
  })

  it('a failed push fails the stream with its message', async () => {
    const writer = createFfmpegSink(
      recorder(() => fail('replays.export.error.encodeFailed')),
      'h',
    ).getWriter()
    await writer.write(chunk(0, 3)).catch(() => undefined)
    await expect(writer.close()).rejects.toMatchObject({
      localized: { key: 'replays.export.error.encodeFailed' },
    })
  })
})
