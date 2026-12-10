import {
  EXPORT_CHUNK_MAX_BYTES,
  type ExportContainer,
  type ReplaysExportOpenResult,
} from '@shared/replays/export-sink'
import type { LocalizedMessage, Outcome } from '@shared/types'

/** A clip is bounded so the in-memory buffer can never grow without end. */
export const CLIP_MAX_MS = 10 * 60 * 1000
export const CLIP_MAX_BYTES = 1024 * 1024 * 1024
const CLIP_FPS = 30
const TIMESLICE_MS = 1000

const MP4_MIME = 'video/mp4;codecs=avc1,mp4a.40.2'
const WEBM_MIME = 'video/webm;codecs=vp9,opus'

export type ClipFormat = { mimeType: string; container: ExportContainer }

export function chooseClipMime(isTypeSupported: (mime: string) => boolean): ClipFormat {
  return isTypeSupported(MP4_MIME)
    ? { mimeType: MP4_MIME, container: 'mp4' }
    : { mimeType: WEBM_MIME, container: 'webm' }
}

/** The main-side sink accepts a name only without path or reserved characters, ending in the container's extension. */
export function clipFileName(demoName: string, container: ExportContainer): string {
  const leaf = demoName.split(/[/\\]/).pop() ?? ''
  const base = [...leaf.replace(/\.[^.]*$/, '')]
    .map((c) =>
      c.charCodeAt(0) < 0x20 || c.charCodeAt(0) === 0x7f || ':*?"<>|'.includes(c) ? '_' : c,
    )
    .join('')
    .replace(/\.{2,}/g, '.')
    .slice(0, 180)
  return `${base || 'demo'}-clip.${container}`
}

export type ClipSources = { canvas: HTMLCanvasElement; audio: MediaStream }

export function clipStream(
  sources: ClipSources,
  combine: (tracks: MediaStreamTrack[]) => MediaStream = (tracks) => new MediaStream(tracks),
): MediaStream {
  return combine([
    ...sources.canvas.captureStream(CLIP_FPS).getVideoTracks(),
    ...sources.audio.getAudioTracks(),
  ])
}

/** The slice of `MediaRecorder` a clip uses; a real recorder satisfies it. */
export interface ClipMediaRecorder {
  readonly state: RecordingState
  ondataavailable: ((event: BlobEvent) => void) | null
  onstop: ((event: Event) => void) | null
  onerror: ((event: Event) => void) | null
  start(timeslice?: number): void
  stop(): void
}

type ClipChunk = Pick<Blob, 'size' | 'arrayBuffer'>

/** The renderer side of export.open/write/finish/abort, with the container the clip was recorded in. */
export interface ClipSink {
  open(req: {
    demoId: string
    suggestedName: string
    container: ExportContainer
  }): Promise<Outcome<ReplaysExportOpenResult>>
  write(req: {
    handle: string
    position: number
    bytes: Uint8Array<ArrayBuffer>
  }): Promise<Outcome<void>>
  finish(req: { handle: string }): Promise<Outcome<void>>
  abort(req: { handle: string }): Promise<Outcome<void>>
}

export type ClipStopReason = 'user' | 'limit' | 'ended'

export type ClipSaveResult =
  | { status: 'saved' }
  | { status: 'cancelled' }
  | { status: 'empty' }
  | { status: 'failed'; error: LocalizedMessage }

const WRITE_FAILED: LocalizedMessage = { key: 'replays.export.error.writeFailed' }
const OPEN_FAILED: LocalizedMessage = { key: 'replays.export.error.openFailed' }
const FINISH_FAILED: LocalizedMessage = { key: 'replays.export.error.finishFailed' }

export interface ClipRecorderOptions {
  stream: MediaStream
  format: ClipFormat
  createRecorder?: (stream: MediaStream, mimeType: string) => ClipMediaRecorder
  now?: () => number
  onProgress?: (progress: { elapsedMs: number; bytes: number }) => void
  /** Called once when the recorder stopped without `stop()`: the buffer limit, or its tracks ended. */
  onSelfStop?: (reason: Exclude<ClipStopReason, 'user'>) => void
}

export class ClipRecorder {
  readonly format: ClipFormat
  private readonly recorder: ClipMediaRecorder
  private readonly now: () => number
  private readonly options: ClipRecorderOptions
  private readonly chunks: ClipChunk[] = []
  private bytes = 0
  private startedAt = 0
  private reason: ClipStopReason | null = null
  private stopEventSeen = false
  private lastChunkSeen = false
  private settle: () => void = () => undefined
  private readonly done: Promise<void>

  constructor(options: ClipRecorderOptions) {
    this.options = options
    this.format = options.format
    this.now = options.now ?? (() => performance.now())
    const create =
      options.createRecorder ??
      ((stream, mimeType) => new MediaRecorder(stream, { mimeType }) as ClipMediaRecorder)
    this.recorder = create(options.stream, options.format.mimeType)
    this.done = new Promise<void>((resolve) => {
      this.settle = resolve
    })
  }

  get stopReason(): ClipStopReason | null {
    return this.reason
  }

  start(): void {
    const r = this.recorder
    r.ondataavailable = (event) => this.onData(event.data)
    // The final chunk may arrive after `stop` on some engines: only both together end the recording.
    r.onstop = () => {
      this.stopEventSeen = true
      if (this.reason === null) this.selfStop('ended')
      this.maybeSettle()
    }
    r.onerror = () => {
      if (this.reason === null) this.selfStop('ended')
      this.settle()
    }
    this.startedAt = this.now()
    r.start(TIMESLICE_MS)
  }

  /** Idempotent; resolves only once the recorder delivered its last chunk, so a save never misses the tail. */
  stop(reason: ClipStopReason = 'user'): Promise<void> {
    if (this.reason === null) {
      this.reason = reason
      if (this.recorder.state !== 'inactive') this.recorder.stop()
    }
    return this.done
  }

  async save(sink: ClipSink, demoId: string, suggestedName: string): Promise<ClipSaveResult> {
    try {
      return await this.write(sink, demoId, suggestedName)
    } finally {
      // Only the canvas tracks are stopped: the audio track is shared across clips.
      for (const track of this.options.stream.getVideoTracks()) track.stop()
    }
  }

  private async write(
    sink: ClipSink,
    demoId: string,
    suggestedName: string,
  ): Promise<ClipSaveResult> {
    if (this.bytes === 0) return { status: 'empty' }
    let opened: Outcome<ReplaysExportOpenResult>
    try {
      opened = await sink.open({ demoId, suggestedName, container: this.format.container })
    } catch {
      return { status: 'failed', error: OPEN_FAILED }
    }
    if (!opened.ok) return { status: 'failed', error: opened.error }
    if ('cancelled' in opened.value) return { status: 'cancelled' }
    const { handle } = opened.value
    const abort = () => sink.abort({ handle }).catch(() => undefined)
    // Sequential: each write's position is the running offset, so the file is the chunks in order.
    let offset = 0
    try {
      for (const chunk of this.chunks) {
        const data = new Uint8Array(await chunk.arrayBuffer())
        for (let at = 0; at < data.byteLength; at += EXPORT_CHUNK_MAX_BYTES) {
          const bytes = data.subarray(at, at + EXPORT_CHUNK_MAX_BYTES)
          const written = await sink.write({ handle, position: offset, bytes })
          if (!written.ok) {
            await abort()
            return { status: 'failed', error: written.error }
          }
          offset += bytes.byteLength
        }
      }
    } catch {
      await abort()
      return { status: 'failed', error: WRITE_FAILED }
    }
    try {
      const finished = await sink.finish({ handle })
      if (finished.ok) return { status: 'saved' }
      await abort()
      return { status: 'failed', error: finished.error }
    } catch {
      await abort()
      return { status: 'failed', error: FINISH_FAILED }
    }
  }

  private onData(data: ClipChunk): void {
    if (this.reason !== null || this.recorder.state === 'inactive') this.lastChunkSeen = true
    if (data.size > 0) {
      this.chunks.push(data)
      this.bytes += data.size
    }
    const elapsedMs = this.now() - this.startedAt
    this.options.onProgress?.({ elapsedMs, bytes: this.bytes })
    if (this.reason === null && (elapsedMs >= CLIP_MAX_MS || this.bytes >= CLIP_MAX_BYTES)) {
      this.selfStop('limit')
      if (this.recorder.state !== 'inactive') this.recorder.stop()
    }
    this.maybeSettle()
  }

  private selfStop(reason: Exclude<ClipStopReason, 'user'>): void {
    this.reason = reason
    this.options.onSelfStop?.(reason)
  }

  private maybeSettle(): void {
    if (this.stopEventSeen && this.lastChunkSeen) this.settle()
  }
}
