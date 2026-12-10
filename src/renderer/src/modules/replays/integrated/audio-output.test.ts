import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createAudioOutput,
  TAKE_FRAMES,
  TARGET_BUFFERED_FRAMES,
  type AudioOutputModule,
} from './audio-output'

class FakePort {
  readonly posted: unknown[] = []
  readonly transfers: Transferable[][] = []
  onmessage: ((event: MessageEvent) => void) | null = null
  closed = false
  postMessage(message: unknown, transfer: Transferable[] = []): void {
    this.posted.push(message)
    this.transfers.push(transfer)
  }
  close(): void {
    this.closed = true
  }
  status(consumedFrames: number, buffered = 0, underruns = 0): void {
    this.onmessage?.({
      data: { type: 'status', consumedFrames, underruns, buffered },
    } as MessageEvent)
  }
  gains(): number[] {
    return this.posted.flatMap((m) =>
      (m as { type: string }).type === 'gain' ? [(m as { value: number }).value] : [],
    )
  }
  blocks(): { left: Float32Array; right: Float32Array }[] {
    return this.posted.filter((m) => (m as { type: string }).type === 'block') as {
      left: Float32Array
      right: Float32Array
    }[]
  }
}

let nodes: FakeNode[] = []

class FakeNode {
  readonly port = new FakePort()
  connectedTo: unknown = null
  disconnected = false
  constructor(
    readonly context: unknown,
    readonly name: string,
    readonly options: AudioWorkletNodeOptions,
  ) {
    nodes.push(this)
  }
  connect(destination: unknown): void {
    this.connectedTo = destination
  }
  disconnect(): void {
    this.disconnected = true
  }
}

function fakeContext(addModule: () => Promise<void> = async () => undefined) {
  const ctx = {
    state: 'running' as AudioContextState,
    destination: { kind: 'destination' },
    audioWorklet: { addModule: vi.fn(addModule) },
    suspend: vi.fn(async () => {
      ctx.state = 'suspended'
    }),
    resume: vi.fn(async () => {
      ctx.state = 'running'
    }),
    close: vi.fn(async () => {
      ctx.state = 'closed'
    }),
  }
  return ctx
}

const SCRATCH_PTR = 64

/** An engine with `queued` stereo frames ready; every frame is left 0.5, right -0.5. */
function fakeModule(queued = 0) {
  const calls: (string | number)[][] = []
  const module = {
    queued,
    HEAP16: new Int16Array(SCRATCH_PTR / 2 + TAKE_FRAMES * 2),
    _malloc: vi.fn(() => SCRATCH_PTR),
    _free: vi.fn(),
    _q2l_audio_consumed: vi.fn((frames: number) => {
      calls.push(['consumed', frames])
    }),
    _q2l_audio_take: vi.fn((ptr: number, frames: number) => {
      calls.push(['take', ptr, frames])
      const n = Math.min(frames, module.queued)
      for (let i = 0; i < n; i++) {
        module.HEAP16[(ptr >> 1) + 2 * i] = 16384
        module.HEAP16[(ptr >> 1) + 2 * i + 1] = -16384
      }
      module.queued -= n
      return n
    }),
  } satisfies AudioOutputModule & { queued: number }
  return { module, calls }
}

async function started(queued = 0) {
  const ctx = fakeContext()
  const output = createAudioOutput({ createContext: () => ctx as unknown as AudioContext })
  const engine = fakeModule(queued)
  await output.start(engine.module)
  return { ctx, output, ...engine, node: nodes[0] }
}

beforeEach(() => {
  nodes = []
  vi.stubGlobal('AudioWorkletNode', FakeNode)
})

afterEach(() => {
  vi.unstubAllGlobals()
  delete (globalThis as { __q2lAudio?: unknown }).__q2lAudio
})

describe('audio output', () => {
  it('connects a stereo q2l-audio worklet to the destination on start', async () => {
    const { ctx, node } = await started()
    expect(ctx.audioWorklet.addModule).toHaveBeenCalledTimes(1)
    expect(node.name).toBe('q2l-audio')
    expect(node.options.outputChannelCount).toEqual([2])
    expect(node.connectedTo).toBe(ctx.destination)
  })

  it('close disconnects the worklet, closes its port and closes the context', async () => {
    const { ctx, output, module, node } = await started()
    output.close()
    output.close()
    expect(node.disconnected).toBe(true)
    expect(node.port.closed).toBe(true)
    expect(node.port.onmessage).toBeNull()
    expect(ctx.close).toHaveBeenCalledTimes(1)
    expect(module._free).toHaveBeenCalledTimes(1)
    expect(module._free).toHaveBeenCalledWith(SCRATCH_PTR)
    expect(output.stats().state).toBe('closed')
  })

  it('a close while the worklet loads never creates the node', async () => {
    let load!: () => void
    const ctx = fakeContext(() => new Promise<void>((resolve) => (load = resolve)))
    const output = createAudioOutput({ createContext: () => ctx as unknown as AudioContext })
    const { module } = fakeModule()
    const starting = output.start(module)
    output.close()
    load()
    await starting
    expect(nodes).toHaveLength(0)
    expect(module._malloc).not.toHaveBeenCalled()
    expect(ctx.close).toHaveBeenCalledTimes(1)
  })

  it('pause suspends the context and resume resumes it', async () => {
    const { ctx, output } = await started()
    output.pause(true)
    expect(ctx.suspend).toHaveBeenCalledTimes(1)
    output.pause(false)
    expect(ctx.resume).toHaveBeenCalledTimes(1)
  })

  it('a held output never takes or reports consumption, even for a status already queued', async () => {
    const { ctx, output, module, node } = await started(10)
    const takes = module._q2l_audio_take.mock.calls.length
    output.hold(true)
    expect(ctx.suspend).toHaveBeenCalled()
    module.queued = 5000
    node.port.status(2000)
    expect(module._q2l_audio_consumed).not.toHaveBeenCalled()
    expect(module._q2l_audio_take.mock.calls.length).toBe(takes)
  })

  it('after release the next status pumps again', async () => {
    const { output, module, node } = await started(0)
    output.hold(true)
    output.hold(false)
    module.queued = 100
    node.port.status(2000)
    expect(module._q2l_audio_consumed).toHaveBeenCalledWith(2000)
    expect(module.queued).toBe(0)
  })

  it('a volume change posts the new gain at once; mute posts 0 and keeps the level', async () => {
    const ctx = fakeContext()
    const output = createAudioOutput({ createContext: () => ctx as unknown as AudioContext })
    output.setVolume({ percent: 80, muted: false })
    await output.start(fakeModule().module)
    const port = nodes[0].port
    expect(port.gains()).toEqual([0.8])

    output.setVolume({ percent: 50, muted: false })
    expect(port.gains()).toEqual([0.8, 0.5])
    output.setVolume({ percent: 50, muted: true })
    expect(port.gains()).toEqual([0.8, 0.5, 0])
    expect(output.stats().gain).toBe(0)

    expect(output.takeChangedVolume()).toBe(50)
    expect(output.takeChangedVolume()).toBeNull()
  })

  it('start primes the worklet with what the engine has queued', async () => {
    const { node, calls } = await started(1500)
    expect(calls).toEqual([
      ['take', SCRATCH_PTR, TAKE_FRAMES],
      ['take', SCRATCH_PTR, TAKE_FRAMES],
      ['take', SCRATCH_PTR, TAKE_FRAMES],
    ])
    expect(node.port.blocks().map((b) => b.left.length)).toEqual([1024, 476])
  })

  it('a status message reports consumption before it takes, in frames', async () => {
    const { module, node, calls } = await started(2048)
    calls.length = 0
    module.queued = 8192

    node.port.status(1024, 1024)

    expect(calls[0]).toEqual(['consumed', 1024])
    // 2048 posted − 1024 played leaves 1024 queued: three takes reach the target, no more.
    expect(calls.slice(1)).toEqual([
      ['take', SCRATCH_PTR, TAKE_FRAMES],
      ['take', SCRATCH_PTR, TAKE_FRAMES],
      ['take', SCRATCH_PTR, TAKE_FRAMES],
    ])
    const blocks = node.port.blocks()
    expect(blocks).toHaveLength(2 + 3)
    expect(blocks.reduce((sum, b) => sum + b.left.length, 0) - 1024).toBe(TARGET_BUFFERED_FRAMES)
    const last = blocks[blocks.length - 1]
    // One frame is one left and one right sample, de-interleaved from S16LE.
    expect(last.left.length).toBe(TAKE_FRAMES)
    expect(last.right.length).toBe(TAKE_FRAMES)
    expect(last.left[TAKE_FRAMES - 1]).toBe(0.5)
    expect(last.right[TAKE_FRAMES - 1]).toBe(-0.5)
    expect(node.port.transfers[node.port.transfers.length - 1]).toEqual([
      last.left.buffer,
      last.right.buffer,
    ])
  })

  it('a status sent before the last blocks arrived does not fill the same gap twice', async () => {
    const { module, node, calls } = await started(TARGET_BUFFERED_FRAMES)
    calls.length = 0
    module.queued = 8192

    // The worklet reports an empty ring, but all 4096 posted frames are still in flight.
    node.port.status(0, 0)

    expect(calls).toEqual([['consumed', 0]])
  })

  it('a context that cannot start leaves playback silent without throwing', async () => {
    const output = createAudioOutput({
      createContext: () => {
        throw new Error('no audio device')
      },
    })
    const { module } = fakeModule(4096)
    await expect(output.start(module)).resolves.toBeUndefined()
    expect(() => {
      output.setVolume({ percent: 40, muted: false })
      output.pause(true)
      output.pause(false)
      output.close()
    }).not.toThrow()
    expect(module._q2l_audio_take).not.toHaveBeenCalled()
    expect(output.stats().state).toBe('closed')
  })

  it('a worklet that fails to load closes the context and stays silent', async () => {
    vi.stubGlobal('__q2lFakeEngine', {})
    const ctx = fakeContext(async () => {
      throw new Error('addModule failed')
    })
    const output = createAudioOutput({ createContext: () => ctx as unknown as AudioContext })
    const { module } = fakeModule(4096)
    await expect(output.start(module)).resolves.toBeUndefined()
    expect(nodes).toHaveLength(0)
    expect(ctx.close).toHaveBeenCalledTimes(1)
    expect(module._malloc).not.toHaveBeenCalled()
    expect('__q2lAudio' in globalThis).toBe(false)
  })

  it('the fixture hook mirrors the worklet status only under the fake engine', async () => {
    const plain = await started()
    plain.node.port.status(512, 0, 1)
    expect('__q2lAudio' in globalThis).toBe(false)
    plain.output.close()

    nodes = []
    vi.stubGlobal('__q2lFakeEngine', {})
    const { output, node } = await started()
    node.port.status(512, 0, 2)
    expect((globalThis as { __q2lAudio?: unknown }).__q2lAudio).toEqual({
      underruns: 2,
      consumedFrames: 512,
      gain: 1,
      state: 'running',
    })
    output.close()
    expect((globalThis as { __q2lAudio?: { state: string } }).__q2lAudio?.state).toBe('closed')
  })
})
