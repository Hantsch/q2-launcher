import type { LocalizedMessage, Outcome } from '@shared/types'

export type SinkChunk = { type: 'write'; data: Uint8Array; position: number }

export class SinkWriteError extends Error {
  constructor(readonly localized: LocalizedMessage) {
    super(localized.key)
  }
}

const WRITE_FAILED: LocalizedMessage = { key: 'replays.export.error.writeFailed' }

/**
 * A WritableStream awaits each sink write before the next, which would serialise IPC round-trips;
 * writes are started and only awaited once `maxInFlight` are outstanding. The first failure is
 * held and thrown from the next write or close, so a failed export never reports success.
 */
export function createSinkStream(
  write: (position: number, bytes: Uint8Array) => Promise<Outcome<void>>,
  maxInFlight = 4,
): WritableStream<SinkChunk> {
  const inFlight = new Set<Promise<void>>()
  let failure: LocalizedMessage | null = null

  const throwIfFailed = (): void => {
    if (failure) throw new SinkWriteError(failure)
  }

  return new WritableStream<SinkChunk>({
    async write(chunk) {
      throwIfFailed()
      // The muxer may reuse its buffer after this call returns, while the write is still in flight.
      const bytes = chunk.data.slice()
      const task: Promise<void> = (async () => {
        try {
          const outcome = await write(chunk.position, bytes)
          if (!outcome.ok) failure ??= outcome.error
        } catch {
          failure ??= WRITE_FAILED
        }
      })().finally(() => inFlight.delete(task))
      inFlight.add(task)
      if (inFlight.size >= maxInFlight) await Promise.race(inFlight)
      throwIfFailed()
    },
    async close() {
      await Promise.all(inFlight)
      throwIfFailed()
    },
  })
}
