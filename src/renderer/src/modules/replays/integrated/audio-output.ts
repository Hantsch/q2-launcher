// oxlint-disable-next-line import/default -- Vite's `?worker&url` yields the bundled worklet's URL as the default export, not the module's own exports.
import workletUrl from './audio-worklet.ts?worker&url'
import type { RawEngineModule } from './engine-module'

/** The pump keeps at least this many stereo frames queued for the worklet (~85 ms at 48 kHz). */
export const TARGET_BUFFERED_FRAMES = 4096
/** Stereo frames per `_q2l_audio_take` call; the scratch buffer holds exactly one take. */
export const TAKE_FRAMES = 1024
/** One S16LE stereo frame: two 16-bit samples. */
const BYTES_PER_FRAME = 4

export type AudioOutputModule = Pick<
  RawEngineModule,
  '_q2l_audio_take' | '_q2l_audio_consumed' | '_malloc' | '_free' | 'HEAP16'
>

export type AudioOutputState = AudioContextState | 'closed'

export interface AudioOutputStats {
  underruns: number
  consumedFrames: number
  gain: number
  state: AudioOutputState
}

export interface AudioOutput {
  /** Never rejects: a worklet that cannot load leaves the output silent. */
  start(module: AudioOutputModule): Promise<void>
  setVolume(volume: { percent: number; muted: boolean }): void
  pause(paused: boolean): void
  /** While held the context is suspended and the capture owns the engine's sound; release only clears the gate. (story 305) */
  hold(held: boolean): void
  /** Idempotent; releases the worklet, the context and the engine-side scratch buffer. */
  close(): void
  stats(): AudioOutputStats
  /** The level (never the muted 0) last set, once. Null when unchanged since the last take. */
  takeChangedVolume(): number | null
  /** The engine's sound as a stream, at the same gain as the speakers; one stream per output. (story 314) */
  captureStream(): MediaStream
}

interface StatusMessage {
  type: 'status'
  consumedFrames: number
  underruns: number
  buffered: number
}

export function createAudioOutput({
  createContext = () => new AudioContext({ sampleRate: 48000 }),
}: { createContext?: () => AudioContext } = {}): AudioOutput {
  let context: AudioContext | null = null
  try {
    context = createContext()
  } catch {
    context = null
  }
  let node: AudioWorkletNode | null = null
  // Created on first capture only, so a play that records nothing feeds no second destination.
  let capture: MediaStreamAudioDestinationNode | null = null
  let module: AudioOutputModule | null = null
  let ptr = 0
  let started = false
  let closed = false
  let held = false
  // The hook is fed only once the worklet loaded, so a fixture run never sees a half-built output.
  let hooked = false
  let gain = 1
  let changedVolume: number | null = null
  let postedFrames = 0
  let consumedFrames = 0
  let underruns = 0

  const stats = (): AudioOutputStats => ({
    underruns,
    consumedFrames,
    gain,
    state: closed || !context ? 'closed' : context.state,
  })

  const publish = (): void => {
    // Only the fixture engine announces itself on `__q2lFakeEngine`; production exposes nothing.
    if (!hooked || !('__q2lFakeEngine' in globalThis)) return
    ;(globalThis as unknown as { __q2lAudio?: AudioOutputStats }).__q2lAudio = stats()
  }

  const fill = (): void => {
    if (!module || !node || ptr === 0) return
    // posted − consumed counts blocks still in flight to the worklet too, so a status the worklet
    // sent before it received the last posts does not trigger a second fill for the same gap.
    while (postedFrames - consumedFrames < TARGET_BUFFERED_FRAMES) {
      const frames = module._q2l_audio_take(ptr, TAKE_FRAMES)
      if (frames <= 0) break
      // HEAP16 is replaced when the wasm memory grows: read it after every take, never cache it.
      const heap = module.HEAP16
      const base = ptr >> 1
      const left = new Float32Array(frames)
      const right = new Float32Array(frames)
      for (let i = 0; i < frames; i++) {
        left[i] = heap[base + 2 * i] / 32768
        right[i] = heap[base + 2 * i + 1] / 32768
      }
      node.port.postMessage({ type: 'block', left, right }, [left.buffer, right.buffer])
      postedFrames += frames
    }
  }

  const close = (): void => {
    if (closed) return
    closed = true
    if (node) {
      node.port.onmessage = null
      try {
        node.port.close()
        node.disconnect()
      } catch {
        // Teardown never throws: sound must never cost the picture.
      }
      node = null
    }
    capture = null
    if (context) void context.close().catch(() => undefined)
    if (module && ptr !== 0) {
      try {
        module._free(ptr)
      } catch {
        // The engine may already be gone; its heap went with it.
      }
    }
    ptr = 0
    module = null
    publish()
  }

  const onStatus = (status: StatusMessage): void => {
    if (!module || held) return
    consumedFrames = status.consumedFrames
    underruns = status.underruns
    try {
      // Consumption first: the engine paces its mixer by what was played before it is asked for more.
      module._q2l_audio_consumed(status.consumedFrames)
      fill()
    } catch {
      close()
      return
    }
    publish()
  }

  return {
    async start(engine) {
      if (started || closed || !context) return
      started = true
      const ctx = context
      try {
        await ctx.audioWorklet.addModule(workletUrl)
        if (closed) return
        const created = new AudioWorkletNode(ctx, 'q2l-audio', { outputChannelCount: [2] })
        created.connect(ctx.destination)
        if (capture) created.connect(capture)
        node = created
        hooked = true
        created.port.onmessage = (event: MessageEvent<StatusMessage>) => {
          if (event.data?.type === 'status') onStatus(event.data)
        }
        created.port.postMessage({ type: 'gain', value: gain })
        const scratch = engine._malloc(TAKE_FRAMES * BYTES_PER_FRAME)
        if (!scratch) throw new Error('audio scratch allocation failed')
        module = engine
        ptr = scratch
        fill()
        publish()
      } catch {
        close()
      }
    },

    setVolume({ percent, muted }) {
      changedVolume = percent
      gain = muted ? 0 : percent / 100
      if (closed) return
      node?.port.postMessage({ type: 'gain', value: gain })
      publish()
    },

    pause(paused) {
      if (closed || !context) return
      const ctx = context
      void (paused ? ctx.suspend() : ctx.resume()).then(publish, () => undefined)
    },

    hold(next) {
      held = next
      if (held && !closed && context) void context.suspend().then(publish, () => undefined)
    },

    close,
    stats,

    captureStream() {
      if (!context || closed) return new MediaStream()
      if (!capture) {
        capture = context.createMediaStreamDestination()
        node?.connect(capture)
      }
      return capture.stream
    },

    takeChangedVolume() {
      const level = changedVolume
      changedVolume = null
      return level
    },
  }
}
