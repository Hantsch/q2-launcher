import { Mp4OutputFormat, Output, StreamTarget, VideoSample, VideoSampleSource } from 'mediabunny'
import type * as Mediabunny from 'mediabunny'
import type { ReplaysExportOpenResult } from '@shared/replays/export-sink'
import { stepCadence } from '@shared/replays/step-cadence'
import { fail, ok, type LocalizedMessage, type Outcome } from '@shared/types'
import type { EngineCapture } from '../integrated/engine-capture'
import { chooseVideoEncoder, exportBitrate, type EncoderProbe } from './encoder-choice'
import { createSinkStream, SinkWriteError } from './sink-stream'

export type ExportMediabunny = Pick<
  typeof Mediabunny,
  'Output' | 'Mp4OutputFormat' | 'StreamTarget' | 'VideoSampleSource' | 'VideoSample'
>

export const MEDIABUNNY: ExportMediabunny = {
  Output,
  Mp4OutputFormat,
  StreamTarget,
  VideoSampleSource,
  VideoSample,
}

/** The renderer side of the export.open/write/finish/abort handlers. */
export interface ExportSink {
  open(req: { demoId: string; suggestedName: string }): Promise<Outcome<ReplaysExportOpenResult>>
  write(req: { handle: string; position: number; bytes: Uint8Array }): Promise<Outcome<void>>
  finish(req: { handle: string }): Promise<Outcome<void>>
  abort(req: { handle: string }): Promise<Outcome<void>>
}

export type FrameTiming = { timestamp: number; duration: number }

export type ExportDeps = {
  capture: EngineCapture
  canvas: HTMLCanvasElement
  sink: ExportSink
  probe: () => Promise<EncoderProbe>
  platform: string
  createFrame?: (canvas: HTMLCanvasElement, timing: FrameTiming) => VideoFrame
  mediabunny?: ExportMediabunny
}

export type ExportOptions = {
  width: number
  height: number
  fps: number
  frames: number
  seed: number
  suggestedName: string
  demoId: string
  fastStart?: false | 'fragmented'
}

const CHUNK_SIZE = 2 * 1024 * 1024
const ENCODE_FAILED: LocalizedMessage = { key: 'replays.export.error.encodeFailed' }

class ExportStepError extends Error {
  constructor(readonly localized: LocalizedMessage) {
    super(localized.key)
  }
}

const defaultCreateFrame = (canvas: HTMLCanvasElement, timing: FrameTiming): VideoFrame =>
  new VideoFrame(canvas, timing)

/** Microseconds; rounding the absolute time, not each duration, keeps the timeline drift-free. */
const frameTimestamp = (i: number, fps: number): number => Math.round((i * 1e6) / fps)

function failureOf(error: unknown): LocalizedMessage {
  if (error instanceof SinkWriteError || error instanceof ExportStepError) return error.localized
  return ENCODE_FAILED
}

/**
 * Renders the demo frame by frame into an MP4 streamed to a user-picked file. Nothing is opened
 * when no encoder is available; any failure after open cancels the muxer and has main delete the
 * partial file, and a begun capture is always ended (story 302)
 */
export async function runVideoExport(
  deps: ExportDeps,
  opts: ExportOptions,
): Promise<Outcome<{ frames: number }>> {
  const mb = deps.mediabunny ?? MEDIABUNNY
  const createFrame = deps.createFrame ?? defaultCreateFrame
  const { width, height, fps, frames } = opts

  const choice = chooseVideoEncoder(await deps.probe(), deps.platform)
  if (choice.tier === 'unavailable') return fail(choice.reasonKey)

  const opened = await deps.sink.open({ demoId: opts.demoId, suggestedName: opts.suggestedName })
  if (!opened.ok) return opened
  if ('cancelled' in opened.value) return fail('replays.export.cancelled')
  const { handle } = opened.value

  let output: InstanceType<ExportMediabunny['Output']> | null = null
  let captureBegun = false
  try {
    const stream = createSinkStream((position, bytes) =>
      deps.sink.write({ handle, position, bytes }),
    )
    output = new mb.Output({
      format: new mb.Mp4OutputFormat({ fastStart: opts.fastStart ?? false }),
      target: new mb.StreamTarget(stream, { chunked: true, chunkSize: CHUNK_SIZE }),
    })
    const source = new mb.VideoSampleSource({
      codec: choice.codec,
      bitrate: exportBitrate(width, height, fps),
      hardwareAcceleration: choice.hardwareAcceleration,
      fullCodecString: choice.codecString,
    })
    output.addVideoTrack(source, { frameRate: fps })
    await output.start()

    const begun = await deps.capture.begin({ seed: opts.seed, width, height })
    if (!begun.ok) throw new ExportStepError(begun.error)
    captureBegun = true

    const cadence = stepCadence(fps, frames)
    for (let i = 0; i < frames; i++) {
      deps.capture.step(cadence[i])
      // The canvas has no preserved drawing buffer: the picture is only there until this task
      // yields, so the frame must be taken before any await.
      const timestamp = frameTimestamp(i, fps)
      const frame = createFrame(deps.canvas, {
        timestamp,
        duration: frameTimestamp(i + 1, fps) - timestamp,
      })
      let sample: InstanceType<ExportMediabunny['VideoSample']> | null = null
      try {
        sample = new mb.VideoSample(frame)
        // Awaiting add is the backpressure: the engine never runs ahead of the encoder.
        await source.add(sample)
      } finally {
        sample?.close()
        frame.close()
      }
    }

    await output.finalize()
    const finished = await deps.sink.finish({ handle })
    if (!finished.ok) return finished
    return ok({ frames })
  } catch (error) {
    await output?.cancel().catch(() => undefined)
    await deps.sink.abort({ handle }).catch(() => undefined)
    return { ok: false, error: failureOf(error) }
  } finally {
    if (captureBegun) await deps.capture.end()
  }
}
