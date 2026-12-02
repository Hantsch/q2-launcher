import { describe, expect, it, vi } from 'vitest'
import { fail, ok } from '@shared/types'
import type { EngineCapture } from '../integrated/engine-capture'
import type { EncoderProbe } from './encoder-choice'
import {
  runVideoExport,
  type ExportDeps,
  type ExportMediabunny,
  type ExportOptions,
  type FrameTiming,
} from './export-controller'

type Deferred = { promise: Promise<void>; resolve: () => void; reject: (e: unknown) => void }

function deferred(): Deferred {
  let resolve!: () => void
  let reject!: (e: unknown) => void
  const promise = new Promise<void>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

/** Drains every queued microtask; a zero-delay task, never a wait on elapsed time. */
const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0))

const AVAILABLE: EncoderProbe = {
  profiles: { high: true, main: true, baseline: true },
  mediabunny: true,
}
const UNAVAILABLE: EncoderProbe = {
  profiles: { high: false, main: false, baseline: false },
  mediabunny: true,
}

type FakeFrame = FrameTiming & { closed: boolean; close(): void }

function harness(
  opts: {
    add?: (sample: FakeSample, index: number) => Promise<void>
    probe?: EncoderProbe
    open?: ExportDeps['sink']['open']
  } = {},
) {
  const events: string[] = []
  const frames: FakeFrame[] = []
  const samples: FakeSample[] = []
  const outputs: FakeOutput[] = []
  const formats: unknown[] = []
  const sources: unknown[] = []

  class FakeOutput {
    calls: string[] = []
    constructor(readonly options: unknown) {
      outputs.push(this)
    }
    addVideoTrack(): void {
      this.calls.push('addVideoTrack')
    }
    async start(): Promise<void> {
      this.calls.push('start')
    }
    async finalize(): Promise<void> {
      this.calls.push('finalize')
      events.push('finalize')
    }
    async cancel(): Promise<void> {
      this.calls.push('cancel')
    }
  }
  class FakeFormat {
    constructor(readonly options: unknown) {
      formats.push(options)
    }
  }
  class FakeTarget {
    constructor(
      readonly writable: unknown,
      readonly options: unknown,
    ) {}
  }
  class FakeSource {
    constructor(readonly config: unknown) {
      sources.push(config)
    }
    add(sample: FakeSample): Promise<void> {
      events.push('add')
      return opts.add ? opts.add(sample, samples.length - 1) : Promise.resolve()
    }
  }
  class RecordingSample implements FakeSample {
    closed = false
    constructor(readonly frame: FakeFrame) {
      samples.push(this)
    }
    close(): void {
      this.closed = true
    }
  }

  const mediabunny = {
    Output: FakeOutput,
    Mp4OutputFormat: FakeFormat,
    StreamTarget: FakeTarget,
    VideoSampleSource: FakeSource,
    VideoSample: RecordingSample,
  } as unknown as ExportMediabunny

  const capture = {
    begin: vi.fn<EngineCapture['begin']>(async () => {
      events.push('begin')
      return ok(undefined)
    }),
    step: vi.fn<EngineCapture['step']>(() => {
      events.push('step')
      // A controller that awaits between step and frame lets this run first.
      void Promise.resolve().then(() => events.push('tick'))
      return { frameSeq: 0 }
    }),
    end: vi.fn<EngineCapture['end']>(async () => {
      events.push('end')
    }),
  }

  const sink = {
    open: vi.fn<ExportDeps['sink']['open']>(
      opts.open ?? (async () => ok({ handle: '00000000-0000-4000-8000-000000000000' })),
    ),
    write: vi.fn<ExportDeps['sink']['write']>(async () => ok(undefined)),
    finish: vi.fn<ExportDeps['sink']['finish']>(async () => {
      events.push('finish')
      return ok(undefined)
    }),
    abort: vi.fn<ExportDeps['sink']['abort']>(async () => {
      events.push('abort')
      return ok(undefined)
    }),
  }

  const createFrame = (_canvas: HTMLCanvasElement, timing: FrameTiming): VideoFrame => {
    events.push('frame')
    const frame: FakeFrame = {
      ...timing,
      closed: false,
      close() {
        this.closed = true
      },
    }
    frames.push(frame)
    return frame as unknown as VideoFrame
  }

  const deps: ExportDeps = {
    capture,
    canvas: {} as HTMLCanvasElement,
    sink,
    probe: async () => opts.probe ?? AVAILABLE,
    platform: 'win32',
    createFrame,
    mediabunny,
  }
  return { deps, events, frames, samples, outputs, formats, sources, capture, sink }
}

type FakeSample = { frame: FakeFrame; closed: boolean; close(): void }

const OPTS: ExportOptions = {
  width: 1280,
  height: 720,
  fps: 60,
  frames: 3,
  seed: 7,
  suggestedName: 'demo.mp4',
  demoId: 'demo-1',
}

describe('video export backpressure', () => {
  it('no further step while add is pending', async () => {
    const pending: Deferred[] = []
    const h = harness({
      add: () => {
        const d = deferred()
        pending.push(d)
        return d.promise
      },
    })
    const run = runVideoExport(h.deps, OPTS)

    await settle()
    expect(h.capture.step).toHaveBeenCalledTimes(1)
    expect(pending).toHaveLength(1)
    await settle()
    expect(h.capture.step).toHaveBeenCalledTimes(1)

    pending[0].resolve()
    await settle()
    expect(h.capture.step).toHaveBeenCalledTimes(2)

    pending[1].resolve()
    await settle()
    pending[2].resolve()
    expect(await run).toEqual(ok({ frames: 3 }))
  })

  it('each frame is taken in the same task as its step', async () => {
    const h = harness()
    await runVideoExport(h.deps, OPTS)

    const steps = h.events.flatMap((e, i) => (e === 'step' ? [i] : []))
    expect(steps).toHaveLength(3)
    for (const i of steps) expect(h.events[i + 1]).toBe('frame')
  })
})

describe('video export frame lifetime', () => {
  it('every frame is closed after add, none open at the end', async () => {
    const h = harness()
    await runVideoExport(h.deps, OPTS)

    expect(h.frames).toHaveLength(3)
    expect(h.frames.every((f) => f.closed)).toBe(true)
    expect(h.samples.every((s) => s.closed)).toBe(true)
  })

  it('a frame whose add rejects is still closed and no frame follows it', async () => {
    const h = harness({
      add: (_s, i) => (i === 1 ? Promise.reject(new Error('encoder died')) : Promise.resolve()),
    })
    const result = await runVideoExport(h.deps, OPTS)

    expect(result.ok).toBe(false)
    expect(h.frames).toHaveLength(2)
    expect(h.frames.every((f) => f.closed)).toBe(true)
    expect(h.samples.every((s) => s.closed)).toBe(true)
  })

  it('sample timestamps are the rounded microsecond times of each frame', async () => {
    const h = harness()
    await runVideoExport(h.deps, { ...OPTS, fps: 30, frames: 4 })

    expect(h.samples.map((s) => s.frame.timestamp)).toEqual([0, 33333, 66667, 100000])
    expect(h.samples.map((s) => s.frame.duration)).toEqual([33333, 33334, 33333, 33333])
  })
})

describe('video export MP4 layout', () => {
  it('the default output is not fast-start', async () => {
    const h = harness()
    await runVideoExport(h.deps, OPTS)
    expect(h.formats).toEqual([{ fastStart: false }])
  })

  it('a fragmented output only when asked for', async () => {
    const h = harness()
    await runVideoExport(h.deps, { ...OPTS, fastStart: 'fragmented' })
    expect(h.formats).toEqual([{ fastStart: 'fragmented' }])
  })

  it('encodes with the chosen profile, its acceleration and the size-scaled bitrate', async () => {
    const h = harness()
    await runVideoExport({ ...h.deps, platform: 'linux' }, OPTS)
    expect(h.sources).toEqual([
      {
        codec: 'avc',
        bitrate: 7_111_111,
        hardwareAcceleration: 'prefer-software',
        fullCodecString: 'avc1.640028',
      },
    ])
  })
})

describe('video export outcomes', () => {
  it('an unavailable encoder opens nothing and returns its reason', async () => {
    const h = harness({ probe: UNAVAILABLE })
    const result = await runVideoExport(h.deps, OPTS)

    expect(result).toEqual(fail('replays.export.unavailable.noH264'))
    expect(h.sink.open).not.toHaveBeenCalled()
    expect(h.capture.begin).not.toHaveBeenCalled()
    expect(h.outputs).toHaveLength(0)
  })

  it('a cancelled save dialog ends the export without a capture', async () => {
    const h = harness({ open: async () => ok({ cancelled: true as const }) })
    const result = await runVideoExport(h.deps, OPTS)

    expect(result).toEqual(fail('replays.export.cancelled'))
    expect(h.capture.begin).not.toHaveBeenCalled()
    expect(h.capture.end).not.toHaveBeenCalled()
    expect(h.sink.abort).not.toHaveBeenCalled()
  })

  it('a failing add cancels the output, aborts the sink and ends the capture', async () => {
    const h = harness({
      add: (_s, i) => (i === 0 ? Promise.reject(new Error('encoder died')) : Promise.resolve()),
    })
    const result = await runVideoExport(h.deps, OPTS)

    expect(result).toEqual(fail('replays.export.error.encodeFailed'))
    expect(h.outputs[0].calls).toContain('cancel')
    expect(h.outputs[0].calls).not.toContain('finalize')
    expect(h.sink.abort).toHaveBeenCalledWith({ handle: '00000000-0000-4000-8000-000000000000' })
    expect(h.sink.finish).not.toHaveBeenCalled()
    expect(h.capture.end).toHaveBeenCalledTimes(1)
  })

  it('a refused capture size aborts the sink with its reason and never ends a capture', async () => {
    const h = harness()
    h.capture.begin.mockResolvedValueOnce(fail('replays.export.error.resolution'))
    const result = await runVideoExport(h.deps, OPTS)

    expect(result).toEqual(fail('replays.export.error.resolution'))
    expect(h.sink.abort).toHaveBeenCalledTimes(1)
    expect(h.capture.step).not.toHaveBeenCalled()
    expect(h.capture.end).not.toHaveBeenCalled()
  })

  it('a successful export finalizes, then finishes the file, then ends the capture', async () => {
    const h = harness()
    const result = await runVideoExport(h.deps, OPTS)

    expect(result).toEqual(ok({ frames: 3 }))
    expect(h.events.filter((e) => ['finalize', 'finish', 'end'].includes(e))).toEqual([
      'finalize',
      'finish',
      'end',
    ])
    expect(h.sink.abort).not.toHaveBeenCalled()
    expect(h.outputs[0].calls).not.toContain('cancel')
  })
})
