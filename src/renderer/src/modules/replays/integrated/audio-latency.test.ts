import { afterEach, describe, expect, it, vi } from 'vitest'
import { AUDIO_SAMPLE_RATE } from '@shared/replays/audio-frames'
import { SESSION_CVARS } from '@shared/replays/integrated-config'
import { createAudioOutput, TAKE_FRAMES, type AudioOutputModule } from './audio-output'
import { QUANTUM_FRAMES, type AudioRing } from './audio-ring'

const RATE = AUDIO_SAMPLE_RATE
const MIXAHEAD_FRAMES = Math.round(
  Number(SESSION_CVARS.find(([name]) => name === 's_mixahead')?.[1]) * RATE,
)
/** 100 ms: the most the sound may trail the picture. */
const MAX_LAG_FRAMES = RATE / 10
const PRE_SEEK = 1000
const POST_SEEK = -1000
const SCRATCH_PTR = 16

/** One end of a message channel; a message waits in the peer's inbox until the peer delivers it. */
class Port {
  onmessage: ((event: MessageEvent) => void) | null = null
  peer: Port | null = null
  private readonly inbox: unknown[] = []
  postMessage(data: unknown): void {
    this.peer?.inbox.push(data)
  }
  deliver(): void {
    for (const data of this.inbox.splice(0)) this.onmessage?.({ data } as MessageEvent)
  }
  close(): void {
    this.peer = null
  }
}

interface Processor {
  readonly port: Port
  process(inputs: Float32Array[][], outputs: Float32Array[][]): boolean
}

/** The real worklet processor, built from audio-worklet.ts against stand-in worklet globals. */
async function loadProcessor(): Promise<new () => Processor> {
  let registered: (new () => Processor) | null = null
  vi.stubGlobal(
    'AudioWorkletProcessor',
    class {
      readonly port = nextWorkletPort
    },
  )
  vi.stubGlobal('registerProcessor', (_name: string, ctor: new () => Processor) => {
    registered = ctor
  })
  await import('./audio-worklet')
  if (!registered) throw new Error('the worklet registered no processor')
  return registered
}

let nextWorkletPort = new Port()

/**
 * Paints like the web sound driver: each frame up to the reported play position plus s_mixahead,
 * handing out only what it painted. A seek silences what was painted and not yet taken, as the
 * engine's sound reset does.
 */
class ModelEngine implements AudioOutputModule {
  HEAP16 = new Int16Array(SCRATCH_PTR / 2 + TAKE_FRAMES * 2)
  playPos = 0
  painted = 0
  taken = 0
  private readonly segments = [{ from: 0, value: PRE_SEEK }]

  frame(): void {
    this.painted = Math.max(this.painted, this.playPos + MIXAHEAD_FRAMES)
  }

  seek(): void {
    this.segments.push({ from: this.taken, value: 0 }, { from: this.painted, value: POST_SEEK })
  }

  private valueAt(frame: number): number {
    let value = 0
    for (const segment of this.segments) if (segment.from <= frame) value = segment.value
    return value
  }

  _q2l_audio_take = (ptr: number, frames: number): number => {
    const n = Math.min(frames, this.painted - this.taken)
    for (let i = 0; i < n; i++) {
      const v = this.valueAt(this.taken + i)
      this.HEAP16[(ptr >> 1) + 2 * i] = v
      this.HEAP16[(ptr >> 1) + 2 * i + 1] = v
    }
    this.taken += n
    return n
  }

  _q2l_audio_consumed = (frames: number): void => {
    this.playPos = frames
  }

  _malloc = (): number => SCRATCH_PTR
  _free = (): void => undefined
}

/** Deterministic jitter, so a failure replays the same frame times. */
function seeded(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('integrated sound timing', () => {
  it('five minutes of playback with a pause and a seek keep the sound under 100 ms behind', async () => {
    const Processor = await loadProcessor()
    let processor: Processor | null = null
    let mainPort: Port | null = null
    vi.stubGlobal(
      'AudioWorkletNode',
      class {
        readonly port = new Port()
        constructor() {
          nextWorkletPort = new Port()
          this.port.peer = nextWorkletPort
          nextWorkletPort.peer = this.port
          mainPort = this.port
          processor = new Processor()
        }
        connect(): void {}
        disconnect(): void {}
      },
    )
    const ctx = {
      state: 'running' as AudioContextState,
      destination: {},
      audioWorklet: { addModule: async () => undefined },
      suspend: async () => {
        ctx.state = 'suspended'
      },
      resume: async () => {
        ctx.state = 'running'
      },
      close: async () => {
        ctx.state = 'closed'
      },
    }
    const output = createAudioOutput({ createContext: () => ctx as unknown as AudioContext })
    const engine = new ModelEngine()
    await output.start(engine)
    if (!processor || !mainPort) throw new Error('the worklet node was not created')
    const worklet: Processor = processor
    const main: Port = mainPort
    // The ring is the processor's own; read here only to measure what the speakers played.
    const ring = (worklet as unknown as { ring: AudioRing }).ring

    const seconds = (s: number): number => s * RATE
    const end = seconds(300)
    const pauseAt = seconds(120)
    const resumeAt = seconds(130)
    const seekAt = seconds(180)
    const jitter = seeded(377)
    const left = new Float32Array(QUANTUM_FRAMES)
    const right = new Float32Array(QUANTUM_FRAMES)

    let nextEngineFrame = 0
    let worstLag = 0
    let preSeekAfterSeek = 0
    let postSeekPlayed = 0
    let consumedAfterSettle = -1
    for (let now = 0; now < end; now += QUANTUM_FRAMES) {
      if (now === pauseAt) output.pause(true)
      if (now === resumeAt) output.pause(false)
      if (now === seekAt) {
        engine.seek()
        output.flush()
      }
      worklet.port.deliver()
      if (ctx.state === 'running') {
        worklet.process([], [[left, right]])
        if (now >= seekAt) {
          for (const sample of left) {
            if (sample > 0) preSeekAfterSeek++
            else if (sample < 0) postSeekPlayed++
          }
        }
      }
      main.deliver()
      while (nextEngineFrame <= now) {
        engine.frame()
        nextEngineFrame += Math.round(((10 + 30 * jitter()) * RATE) / 1000)
      }
      if (now >= seconds(1)) worstLag = Math.max(worstLag, engine.painted - ring.consumedFrames)
      if (now === seekAt + seconds(1)) consumedAfterSettle = ring.consumedFrames
    }

    expect(worstLag).toBeLessThanOrEqual(MAX_LAG_FRAMES)
    expect(preSeekAfterSeek).toBe(0)
    expect(postSeekPlayed).toBeGreaterThan(0)
    // Real time keeps being played after the flush: the output never stalls on a stale queue count.
    const elapsed = end - (seekAt + seconds(1))
    expect(ring.consumedFrames - consumedAfterSettle).toBeGreaterThanOrEqual(elapsed * 0.99)
    expect(output.stats()).toMatchObject({ flushes: 1 })
    expect(output.stats().queuedFrames).toBeLessThanOrEqual(MAX_LAG_FRAMES)
    output.close()
  })
})
