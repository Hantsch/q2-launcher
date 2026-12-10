import { EXPORT_FFMPEG_PUSH_MAX_BYTES } from '@shared/replays/export-ffmpeg'
import { fail, ok, type Outcome } from '@shared/types'
import { createSinkStream, type SinkChunk } from './sink-stream'

export type FfmpegPush = (req: {
  handle: string
  seq: number
  bytes: Uint8Array<ArrayBuffer>
}) => Promise<Outcome<void>>

const WRITE_FAILED_KEY = 'replays.export.error.writeFailed'

/**
 * The pipe to ffmpeg has no seeking: chunks must arrive back to back, and main rejects a gap in
 * `seq`. Both counters advance synchronously per call, before the first await, because
 * `createSinkStream` starts up to four writes concurrently (story 313)
 */
export function createFfmpegSink(push: FfmpegPush, handle: string): WritableStream<SinkChunk> {
  let seq = 0
  let offset = 0
  return createSinkStream(async (position, bytes) => {
    if (position !== offset) return fail(WRITE_FAILED_KEY)
    offset += bytes.byteLength
    const pushes: Promise<Outcome<void>>[] = []
    for (let at = 0; at < bytes.byteLength; at += EXPORT_FFMPEG_PUSH_MAX_BYTES) {
      const part = bytes.slice(at, at + EXPORT_FFMPEG_PUSH_MAX_BYTES) as Uint8Array<ArrayBuffer>
      pushes.push(push({ handle, seq: seq++, bytes: part }))
    }
    for (const outcome of await Promise.all(pushes)) if (!outcome.ok) return outcome
    return ok(undefined)
  })
}

/** Mediabunny's append-only target hands over bare bytes; their positions are the running total. */
export function createAppendOnlyFfmpegTarget(
  push: FfmpegPush,
  handle: string,
): WritableStream<Uint8Array> {
  const writer = createFfmpegSink(push, handle).getWriter()
  let position = 0
  return new WritableStream<Uint8Array>({
    async write(data) {
      const at = position
      position += data.byteLength
      await writer.write({ type: 'write', data, position: at })
    },
    close: () => writer.close(),
    abort: (reason) => writer.abort(reason),
  })
}
