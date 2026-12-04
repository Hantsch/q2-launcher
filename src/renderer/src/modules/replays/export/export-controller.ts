import {
  AudioSample,
  AudioSampleSource,
  Mp4OutputFormat,
  Output,
  StreamTarget,
  VideoSample,
  VideoSampleSource,
} from 'mediabunny'
import type * as Mediabunny from 'mediabunny'
import { AUDIO_SAMPLE_RATE, audioFramesForStep, placeStepAudio } from '@shared/replays/audio-frames'
import { exportFrameCount, type ExportFps, type ExportRange } from '@shared/replays/export-config'
import type { ReplaysExportOpenResult } from '@shared/replays/export-sink'
import type { HudOptions, PlayerCommand } from '@shared/replays/player-api'
import { stepCadence } from '@shared/replays/step-cadence'
import { fail, ok, type LocalizedMessage, type Outcome } from '@shared/types'
import { EngineLostError, type EngineCapture } from '../integrated/engine-capture'
import {
  chooseVideoEncoder,
  selectAudioTier,
  type AudioFlags,
  type AudioProbe,
  type AvcProfile,
  type EncoderProbe,
  type HardwareAcceleration,
  type VideoEncoderChoice,
} from './encoder-choice'
import { createSinkStream, SinkWriteError } from './sink-stream'

export type ExportMediabunny = Pick<
  typeof Mediabunny,
  | 'Output'
  | 'Mp4OutputFormat'
  | 'StreamTarget'
  | 'VideoSampleSource'
  | 'VideoSample'
  | 'AudioSample'
  | 'AudioSampleSource'
>

export const MEDIABUNNY: ExportMediabunny = {
  Output,
  Mp4OutputFormat,
  StreamTarget,
  VideoSampleSource,
  VideoSample,
  AudioSample,
  AudioSampleSource,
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
  capture: Pick<EngineCapture, 'begin' | 'step' | 'end'>
  canvas: HTMLCanvasElement
  sink: ExportSink
  probe: () => Promise<EncoderProbe>
  platform: string
  createFrame?: (canvas: HTMLCanvasElement, timing: FrameTiming) => VideoFrame
  mediabunny?: ExportMediabunny
}

export type VideoExportOptions = {
  width: number
  height: number
  fps: number
  /** Video bit/s. */
  videoBitrate: number
  frames: number
  seed: number
  suggestedName: string
  demoId: string
  fastStart?: false | 'fragmented'
}

const CHUNK_SIZE = 2 * 1024 * 1024
const GPU_LOST: LocalizedMessage = { key: 'replays.export.error.gpuLost' }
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

const frameTiming = (i: number, fps: number): FrameTiming => {
  const timestamp = frameTimestamp(i, fps)
  return { timestamp, duration: frameTimestamp(i + 1, fps) - timestamp }
}

function failureOf(error: unknown): LocalizedMessage {
  if (error instanceof SinkWriteError || error instanceof ExportStepError) return error.localized
  if (error instanceof EngineLostError) return GPU_LOST
  return ENCODE_FAILED
}

type MbOutput = InstanceType<ExportMediabunny['Output']>
type MbSource = InstanceType<ExportMediabunny['VideoSampleSource']>

function createOutput(
  mb: ExportMediabunny,
  sink: ExportSink,
  handle: string,
  choice: Extract<VideoEncoderChoice, { tier: 'webcodecs' }>,
  opts: { fps: number; videoBitrate: number; fastStart?: false | 'fragmented' },
): { output: MbOutput; source: MbSource } {
  const stream = createSinkStream((position, bytes) => sink.write({ handle, position, bytes }))
  const output = new mb.Output({
    format: new mb.Mp4OutputFormat({ fastStart: opts.fastStart ?? false }),
    target: new mb.StreamTarget(stream, { chunked: true, chunkSize: CHUNK_SIZE }),
  })
  const source = new mb.VideoSampleSource({
    codec: choice.codec,
    bitrate: opts.videoBitrate,
    hardwareAcceleration: choice.hardwareAcceleration,
    fullCodecString: choice.codecString,
  })
  output.addVideoTrack(source, { frameRate: opts.fps })
  return { output, source }
}

/** Takes ownership of `frame`: it is closed whether or not the encoder accepts it. */
async function encodeFrame(
  mb: ExportMediabunny,
  source: MbSource,
  frame: VideoFrame,
): Promise<void> {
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

/**
 * Renders the demo frame by frame into an MP4 streamed to a user-picked file. Nothing is opened
 * when no encoder is available; any failure after open cancels the muxer and has main delete the
 * partial file, and a begun capture is always ended (story 302)
 */
export async function runVideoExport(
  deps: ExportDeps,
  opts: VideoExportOptions,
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

  let output: MbOutput | null = null
  let captureBegun = false
  try {
    const track = createOutput(mb, deps.sink, handle, choice, opts)
    output = track.output
    await output.start()

    const begun = await deps.capture.begin({ seed: opts.seed, width, height })
    if (!begun.ok) throw new ExportStepError(begun.error)
    captureBegun = true

    const cadence = stepCadence(fps, frames)
    for (let i = 0; i < frames; i++) {
      deps.capture.step(cadence[i])
      // The canvas has no preserved drawing buffer: the picture is only there until this task
      // yields, so the frame must be taken before any await.
      await encodeFrame(mb, track.source, createFrame(deps.canvas, frameTiming(i, fps)))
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

export type ExportEncoder = { profile: AvcProfile; hardwareAcceleration: HardwareAcceleration }

export type ExportProgress = {
  frame: number
  frames: number | null
  elapsedMs: number
  etaMs: number | null
  encoder: ExportEncoder
  /** Which AAC encoder runs; null when the export has no sound. */
  audioEncoder: 'webcodecs' | 'polyfill' | null
}

export type RangeExportResult =
  | { kind: 'done'; handle: string; frames: number }
  | { kind: 'cancelled' }
  | ({ kind: 'failed' } & LocalizedMessage)

export type RangeExportDeps = Omit<ExportDeps, 'capture'> & {
  capture: EngineCapture
  /** The player refuses every command while a capture runs, so all of them bracket it. */
  player: { send(command: PlayerCommand): Outcome<void> }
  now?: () => number
  audioProbe: () => Promise<AudioProbe>
  audioFlags: AudioFlags
  /** Opens the audio track on `output`; defaults to an AAC source at `audioBitrate`. */
  audioTrack?: (output: MbOutput) => {
    add(sample: InstanceType<ExportMediabunny['AudioSample']>): Promise<void>
  }
  /** Resolves after the next engine frame of the real-time loop. */
  nextFrame?: () => Promise<void>
}

export type RangeExportOptions = {
  range: ExportRange
  durationMs: number | null
  width: number
  height: number
  fps: ExportFps
  seed: number
  suggestedName: string
  demoId: string
  fastStart?: false | 'fragmented'
  /** Takes each step's sound into the file; off never touches the capture's audio. */
  audio: boolean
  /** `scr_draw2d` during the capture; null leaves the playback's HUD alone. */
  hudDraw2d: 0 | 1 | null
  /** The HUD setting put back afterwards; the engine offers no way to read a cvar. */
  restoreDraw2d: HudOptions['draw2d']
  /** Engine time per real millisecond during the capture. */
  speed: 0.5 | 1 | 2
  /** The playback speed put back afterwards; the engine offers no way to read it. */
  restoreSpeed: PlayerSpeed
  /** Video bit/s. */
  videoBitrate: number
  /** AAC bit/s; unused when `audio` is off. */
  audioBitrate: number
  signal: AbortSignal
  onProgress: (progress: ExportProgress) => void
}

type PlayerSpeed = Extract<PlayerCommand, { kind: 'setSpeed' }>['value']

const NO_AUDIO_ENCODER_KEY = 'replays.export.error.noAudioEncoder'
const PRE_ROLL_MS = 500
const PROGRESS_INTERVAL_MS = 250
const EMPTY_RANGE: LocalizedMessage = { key: 'replays.export.error.emptyRange' }

const defaultNextFrame = (): Promise<void> =>
  new Promise((resolve) => requestAnimationFrame(() => resolve()))

/** Mediabunny rejects tracks added after `start`, so this runs before it. */
function defaultAudioTrack(
  mb: ExportMediabunny,
  bitrate: number,
): NonNullable<RangeExportDeps['audioTrack']> {
  return (output) => {
    const source = new mb.AudioSampleSource({ codec: 'aac', bitrate })
    output.addAudioTrack(source)
    return { add: (sample) => source.add(sample) }
  }
}

function sendOrThrow(player: RangeExportDeps['player'], command: PlayerCommand): void {
  const sent = player.send(command)
  if (!sent.ok) throw new ExportStepError(sent.error)
}

/**
 * Exports `range` of the loaded demo. The engine advances `ms × speed` per step of `ms`, so frame i
 * shows engine time `fromMs + round(i·speed·1000/fps)` while its video timestamp stays `i/fps`;
 * each step is aimed at that absolute time from the clock the engine reports, so rounding never
 * accumulates, and the frame at `toMs` is not part of the range. An abort is honoured between
 * frames and once more before the file is finalised. Whatever happens, a begun capture is ended
 * once, after the output is cancelled and the partial file aborted, and only then are the speed and
 * HUD put back: the player refuses every command while the capture is open (stories 303, 308)
 */
export async function runRangeExport(
  deps: RangeExportDeps,
  opts: RangeExportOptions,
): Promise<RangeExportResult> {
  const mb = deps.mediabunny ?? MEDIABUNNY
  const createFrame = deps.createFrame ?? defaultCreateFrame
  const now = deps.now ?? (() => performance.now())
  const nextFrame = deps.nextFrame ?? defaultNextFrame
  const { range, fps, signal } = opts

  const choice = chooseVideoEncoder(await deps.probe(), deps.platform)
  if (choice.tier === 'unavailable') return { kind: 'failed', key: choice.reasonKey }

  // The tier is settled before the save dialog: no sound encoder means no file is opened.
  let audioEncoder: ExportProgress['audioEncoder'] = null
  if (opts.audio) {
    const audioChoice = selectAudioTier(await deps.audioProbe(), deps.audioFlags)
    if (audioChoice.tier === 'unavailable') return { kind: 'failed', key: audioChoice.reasonKey }
    if (audioChoice.tier === 'ffmpeg') return { kind: 'failed', key: NO_AUDIO_ENCODER_KEY }
    audioEncoder = audioChoice.tier
  }

  const opened = await deps.sink.open({ demoId: opts.demoId, suggestedName: opts.suggestedName })
  if (!opened.ok) return { kind: 'failed', ...opened.error }
  if ('cancelled' in opened.value) return { kind: 'cancelled' }
  const { handle } = opened.value

  const encoder: ExportEncoder = {
    profile: choice.profile,
    hardwareAcceleration: choice.hardwareAcceleration,
  }
  const total = exportFrameCount(range, fps, opts.durationMs, opts.speed)
  const frameMs = 1000 / fps
  // The engine time one frame covers.
  const engineFrameMs = frameMs * opts.speed
  let output: MbOutput | null = null
  let hudSet = false
  let speedSet = false
  let captureBegun = false

  const discard = async (): Promise<void> => {
    await output?.cancel().catch(() => undefined)
    await deps.sink.abort({ handle }).catch(() => undefined)
  }
  const cancelled = async (): Promise<RangeExportResult> => {
    await discard()
    return { kind: 'cancelled' }
  }

  try {
    const track = createOutput(mb, deps.sink, handle, choice, opts)
    output = track.output
    const audio = opts.audio
      ? (deps.audioTrack ?? defaultAudioTrack(mb, opts.audioBitrate))(output)
      : null
    await output.start()

    sendOrThrow(deps.player, { kind: 'pause' })
    sendOrThrow(deps.player, {
      kind: 'seek',
      target: { kind: 'absolute', ms: Math.max(0, range.fromMs - PRE_ROLL_MS) },
    })
    // The flag may only rise on the frame that applies the seek, so one frame always passes first.
    do {
      await nextFrame()
      if (signal.aborted) return await cancelled()
    } while (deps.capture.clock().seeking)

    if (opts.hudDraw2d !== null) {
      sendOrThrow(deps.player, { kind: 'setHud', options: { draw2d: opts.hudDraw2d } })
      hudSet = true
    }
    sendOrThrow(deps.player, { kind: 'setSpeed', value: opts.speed })
    speedSet = true
    const begun = await deps.capture.begin({
      seed: opts.seed,
      width: opts.width,
      height: opts.height,
    })
    if (!begun.ok) throw new ExportStepError(begun.error)
    captureBegun = true

    // Pre-roll, never captured: it stops once frame 0's own step is at most one frame long, so
    // frame 0 lands on fromMs. Bounded, so an engine clock that does not advance cannot hang it.
    let positionMs = deps.capture.clock().positionMs
    const preRollSteps = Math.ceil(Math.max(0, range.fromMs - positionMs) / engineFrameMs)
    for (let k = 0; k < preRollSteps && range.fromMs - positionMs > engineFrameMs; k++) {
      if (signal.aborted) return await cancelled()
      const stepped = deps.capture.step(Math.round(frameMs))
      if (stepped.ended) throw new ExportStepError(EMPTY_RANGE)
      positionMs = stepped.positionMs
    }

    // Sound made while positioning is not part of the range.
    if (audio) deps.capture.takeAudio()

    const startedAt = now()
    let lastReportAt = startedAt
    let frames = 0
    const report = (at: number, of: number | null): void => {
      const elapsedMs = at - startedAt
      const etaMs =
        of !== null && frames > 0 ? Math.round((elapsedMs / frames) * (of - frames)) : null
      opts.onProgress({ frame: frames, frames: of, elapsedMs, etaMs, encoder, audioEncoder })
    }

    for (let i = 0; total === null || i < total; i++) {
      if (signal.aborted) return await cancelled()
      const targetMs = range.fromMs + Math.round(i * engineFrameMs)
      if (range.toMs !== null && targetMs >= range.toMs) break
      // Real milliseconds: the step, and the sound it yields, last the engine distance over speed.
      const stepMs = Math.max(0, Math.round((targetMs - positionMs) / opts.speed))
      const stepStartMs = positionMs
      const stepped = deps.capture.step(stepMs)
      positionMs = stepped.positionMs
      // The step that runs into the demo's end shows no picture of the demo any more.
      if (stepped.ended) break
      // The canvas has no preserved drawing buffer: the frame is taken before any await.
      const frame = createFrame(deps.canvas, frameTiming(i, fps))
      let pcm: Int16Array | null = null
      if (audio) {
        pcm = deps.capture.takeAudio()
        const expected = audioFramesForStep(stepMs, AUDIO_SAMPLE_RATE)
        if (pcm.length / 2 !== expected) {
          frame.close()
          throw new Error(
            `step ${i} (${stepMs} ms) took ${pcm.length / 2} audio frames, expected ${expected}`,
          )
        }
      }
      await encodeFrame(mb, track.source, frame)
      // Frame i shows the demo at fromMs + i·speed/fps, so the sound is placed by demo time too,
      // mapped onto the video's real-time axis: frame 0's step starts before fromMs and its earlier
      // samples are cut. (story 307)
      const stepStartOnVideoMs = range.fromMs + (stepStartMs - range.fromMs) / opts.speed
      const placed =
        audio && pcm
          ? placeStepAudio(pcm, stepStartOnVideoMs, range.fromMs, AUDIO_SAMPLE_RATE)
          : null
      if (audio && placed) {
        await audio.add(
          new mb.AudioSample({
            data: placed.data,
            format: 's16',
            numberOfChannels: 2,
            sampleRate: AUDIO_SAMPLE_RATE,
            timestamp: placed.timestampS,
          }),
        )
      }
      frames = i + 1
      const at = now()
      if (at - lastReportAt >= PROGRESS_INTERVAL_MS) {
        lastReportAt = at
        report(at, total)
      }
    }
    if (frames === 0) throw new ExportStepError(EMPTY_RANGE)
    if (signal.aborted) return await cancelled()
    report(now(), frames)

    await output.finalize()
    const finished = await deps.sink.finish({ handle })
    if (!finished.ok) return { kind: 'failed', ...finished.error }
    return { kind: 'done', handle, frames }
  } catch (error) {
    await discard()
    return { kind: 'failed', ...failureOf(error) }
  } finally {
    try {
      if (captureBegun) await deps.capture.end()
    } finally {
      if (speedSet) deps.player.send({ kind: 'setSpeed', value: opts.restoreSpeed })
      if (hudSet) deps.player.send({ kind: 'setHud', options: { draw2d: opts.restoreDraw2d } })
    }
  }
}
