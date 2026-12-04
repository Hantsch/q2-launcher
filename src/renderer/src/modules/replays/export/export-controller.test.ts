import { describe, expect, it, vi } from 'vitest'
import type { PlayerCommand } from '@shared/replays/player-api'
import { fail, ok } from '@shared/types'
import {
  EngineLostError,
  type CaptureClock,
  type EngineCapture,
} from '../integrated/engine-capture'
import type { EncoderProbe } from './encoder-choice'
import {
  runRangeExport,
  runVideoExport,
  type ExportDeps,
  type ExportMediabunny,
  type ExportProgress,
  type FrameTiming,
  type RangeExportDeps,
  type RangeExportOptions,
  type VideoExportOptions,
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
  const audioSources: unknown[] = []

  class FakeOutput {
    calls: string[] = []
    constructor(readonly options: unknown) {
      outputs.push(this)
    }
    addVideoTrack(): void {
      this.calls.push('addVideoTrack')
    }
    addAudioTrack(): void {
      this.calls.push('addAudioTrack')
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
      events.push('cancel')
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
  class FakeAudioSource {
    constructor(readonly config: unknown) {
      audioSources.push(config)
    }
    async add(): Promise<void> {}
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
    MkvOutputFormat: FakeFormat,
    AppendOnlyStreamTarget: FakeTarget,
    StreamTarget: FakeTarget,
    VideoSampleSource: FakeSource,
    VideoSample: RecordingSample,
    AudioSampleSource: FakeAudioSource,
    AudioSample: class {
      constructor(init: FakeAudioSample) {
        Object.assign(this, init)
      }
    },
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
      return { frameSeq: 0, positionMs: 0, seeking: false, ended: false }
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
  return { deps, events, frames, samples, outputs, formats, sources, audioSources, capture, sink }
}

type FakeAudioSample = {
  data: Int16Array
  format: string
  numberOfChannels: number
  sampleRate: number
  timestamp: number
}

type FakeSample = { frame: FakeFrame; closed: boolean; close(): void }

const OPTS: VideoExportOptions = {
  width: 1280,
  height: 720,
  fps: 60,
  videoBitrate: 6_000_000,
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

  it('encodes with the chosen profile, its acceleration and the given bitrate', async () => {
    const h = harness()
    await runVideoExport({ ...h.deps, platform: 'linux' }, OPTS)
    expect(h.sources).toEqual([
      {
        codec: 'avc',
        bitrate: 6_000_000,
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

  it('an encoder error reports encodeFailed and aborts the file', async () => {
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

  it('an engine lost during the capture cancels the output, aborts the file and reports gpuLost', async () => {
    const h = harness()
    h.capture.step.mockImplementation(() => {
      throw new EngineLostError()
    })
    const result = await runVideoExport(h.deps, OPTS)

    expect(result).toEqual(fail('replays.export.error.gpuLost'))
    expect(h.outputs[0].calls).toContain('cancel')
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

const HANDLE = '00000000-0000-4000-8000-000000000000'

/**
 * A paused demo at `startMs` whose engine clock advances by exactly the stepped milliseconds times
 * the speed last set, and stops at `demoEndMs`. A seek only lands after `seekFrames` real-time frames, raising `seeking`
 * until then, as a seek the engine applies on a later frame does.
 */
function rangeHarness(
  opts: {
    startMs?: number
    demoEndMs?: number | null
    seekFrames?: number
    audioShortBy?: number
    add?: (sample: FakeSample, index: number) => Promise<void>
  } = {},
) {
  const h = harness({ add: opts.add })
  const demoEndMs = opts.demoEndMs ?? null
  const engine = {
    positionMs: opts.startMs ?? 42_000,
    pendingSeekMs: 0,
    seekFramesLeft: 0,
    speed: 1,
  }
  const time = { ms: 0 }
  // The engine time each captured picture shows.
  const shownAt: number[] = []
  let positionAtBegin: number | null = null
  // Every step the controller asked for, and how many of them the audio already answered.
  const stepLog: number[] = []
  const takeLog: number[] = []
  const audioAdds: FakeAudioSample[] = []

  const clock = (): CaptureClock => ({
    positionMs: engine.positionMs,
    seeking: engine.seekFramesLeft > 0,
    ended: demoEndMs !== null && engine.positionMs >= demoEndMs,
  })
  const capture: EngineCapture = {
    begin: async (args) => {
      positionAtBegin = engine.positionMs
      return h.capture.begin(args)
    },
    step: (ms) => {
      h.events.push('step')
      stepLog.push(ms)
      const next = engine.positionMs + ms * engine.speed
      engine.positionMs = demoEndMs === null ? next : Math.min(next, demoEndMs)
      return { frameSeq: 0, ...clock() }
    },
    clock,
    end: h.capture.end,
    takeAudio: vi.fn(() => {
      const ms = stepLog[stepLog.length - 1] ?? 0
      takeLog.push(stepLog.length)
      const frames = 48 * ms - (opts.audioShortBy ?? 0)
      return new Int16Array(Math.max(0, frames) * 2)
    }),
  }
  const player = {
    send: vi.fn((command: PlayerCommand) => {
      if (command.kind === 'seek' && command.target.kind === 'absolute') {
        engine.pendingSeekMs = command.target.ms
        engine.seekFramesLeft = opts.seekFrames ?? 2
        h.events.push(`seek:${command.target.ms}`)
      } else if (command.kind === 'setHud') {
        h.events.push(`hud:${command.options.draw2d}`)
      } else if (command.kind === 'setSpeed') {
        engine.speed = command.value
        h.events.push(`speed:${command.value}`)
      } else {
        h.events.push(command.kind)
      }
      return ok(undefined)
    }),
  }
  const deps: RangeExportDeps = {
    ...h.deps,
    capture,
    player,
    audioProbe: async () => ({ webcodecs: true, polyfill: false }),
    audioFlags: {
      polyfill: true,
      ffmpeg: false,
      video: { ffmpeg: 'off', forceVideoTier: null },
      force: null,
    },
    audioTrack: () => ({
      add: async (sample) => {
        audioAdds.push(sample as unknown as FakeAudioSample)
      },
    }),
    createFrame: (canvas, timing) => {
      shownAt.push(engine.positionMs)
      return h.deps.createFrame!(canvas, timing)
    },
    now: () => time.ms,
    nextFrame: async () => {
      if (engine.seekFramesLeft === 0) return
      engine.seekFramesLeft -= 1
      if (engine.seekFramesLeft === 0) engine.positionMs = engine.pendingSeekMs
    },
  }
  return {
    ...h,
    deps,
    player,
    shownAt,
    stepLog,
    takeLog,
    audioAdds,
    time,
    positionAtBegin: () => positionAtBegin,
  }
}

function rangeOpts(over: Partial<RangeExportOptions> = {}): RangeExportOptions {
  return {
    range: { fromMs: 10_000, toMs: 20_000 },
    durationMs: 60_000,
    width: 1280,
    height: 720,
    fps: 30,
    seed: 7,
    suggestedName: 'demo_10-20s.mp4',
    demoId: 'demo-1',
    audio: false,
    hudDraw2d: 0,
    restoreDraw2d: 2,
    speed: 1,
    restoreSpeed: 1,
    videoBitrate: 4_000_000,
    audioBitrate: 192_000,
    signal: new AbortController().signal,
    onProgress: () => {},
    ...over,
  }
}

describe('range export timing', () => {
  it('a 10 s range at 30 fps captures exactly 300 frames', async () => {
    const t = rangeHarness({ demoEndMs: 60_000 })
    const result = await runRangeExport(t.deps, rangeOpts())

    expect(result).toEqual({ kind: 'done', handle: HANDLE, frames: 300 })
    expect(t.samples).toHaveLength(300)
    expect(t.shownAt[0]).toBe(10_000)
    expect(t.shownAt[299]).toBe(19_967)
    // Every frame sits on its own absolute time: no rounding carried from one step to the next.
    expect(t.shownAt.every((ms, i) => ms === 10_000 + Math.round((i * 1000) / 30))).toBe(true)
    expect(t.samples[299].frame.timestamp).toBe(9_966_667)
  })

  it.each([
    { speed: 0.5 as const, frames: 600 },
    { speed: 2 as const, frames: 150 },
  ])(
    'at $speed x the frame count is the range over the speed and the engine runs at that timescale',
    async ({ speed, frames }) => {
      const t = rangeHarness({ demoEndMs: 60_000 })
      const result = await runRangeExport(t.deps, rangeOpts({ speed }))

      expect(result.kind).toBe('done')
      const n = t.samples.length
      expect(Math.abs(n - frames)).toBeLessThanOrEqual(1)
      expect(t.events.indexOf(`speed:${speed}`)).toBeLessThan(t.events.indexOf('begin'))
      expect(t.positionAtBegin()).toBe(9_500)
      // Frame i shows engine time fromMs + i·speed/fps, never more than half a real ms off it.
      for (let i = 0; i < n; i++) {
        const target = 10_000 + Math.round((i * 1000 * speed) / 30)
        expect(Math.abs(t.shownAt[i] - target)).toBeLessThanOrEqual(speed / 2)
      }
      expect(t.shownAt[n - 1]).toBeLessThan(20_000)
      // The video timeline stays real time: one frame every 1/fps.
      expect(t.samples[n - 1].frame.timestamp).toBe(Math.round(((n - 1) * 1e6) / 30))
      const firstFrame = t.events.indexOf('frame')
      const preRoll = t.events.slice(0, firstFrame).filter((e) => e === 'step').length - 1
      const realMs = t.stepLog.slice(preRoll).reduce((a, b) => a + b, 0)
      expect(Math.abs(realMs - ((n - 1) * 1000) / 30)).toBeLessThanOrEqual(1000 / 30)
    },
  )

  it("the video track is encoded at the preset's bitrate", async () => {
    const t = rangeHarness({ demoEndMs: 60_000 })
    await runRangeExport(t.deps, rangeOpts({ videoBitrate: 8_000_000 }))
    expect(t.sources).toEqual([expect.objectContaining({ bitrate: 8_000_000 })])
  })

  it('capture starts at the range start after an uncaptured 500 ms pre-roll', async () => {
    const t = rangeHarness({ startMs: 42_000, demoEndMs: 60_000, seekFrames: 3 })
    await runRangeExport(t.deps, rangeOpts())

    expect(t.events.filter((e) => e.startsWith('seek:'))).toEqual(['seek:9500'])
    expect(t.positionAtBegin()).toBe(9_500)
    const firstFrame = t.events.indexOf('frame')
    const preRollSteps = t.events.slice(0, firstFrame).filter((e) => e === 'step').length - 1
    expect(preRollSteps).toBeGreaterThan(0)
    expect(t.shownAt[0]).toBe(10_000)
    expect(t.shownAt.every((ms) => ms >= 10_000)).toBe(true)
    expect(t.samples[0].frame.timestamp).toBe(0)
  })

  it('the end of the demo ends an open-ended range', async () => {
    const t = rangeHarness({ demoEndMs: 2_000 })
    const result = await runRangeExport(
      t.deps,
      rangeOpts({ range: { fromMs: 1_000, toMs: null }, durationMs: null }),
    )

    expect(result).toEqual({ kind: 'done', handle: HANDLE, frames: 30 })
    expect(t.shownAt.every((ms) => ms < 2_000)).toBe(true)
  })

  it('progress is reported at most every 250 ms and once at the end', async () => {
    const progress: ExportProgress[] = []
    const t: ReturnType<typeof rangeHarness> = rangeHarness({
      demoEndMs: 60_000,
      add: async () => {
        t.time.ms += 100
      },
    })
    await runRangeExport(
      t.deps,
      rangeOpts({ range: { fromMs: 0, toMs: 1_000 }, onProgress: (p) => progress.push(p) }),
    )

    expect(progress.map((p) => p.frame)).toEqual([3, 6, 9, 12, 15, 18, 21, 24, 27, 30, 30])
    expect(progress[0]).toMatchObject({ frames: 30, elapsedMs: 300, etaMs: 2_700 })
    expect(progress.at(-1)).toMatchObject({ frame: 30, frames: 30, elapsedMs: 3_000, etaMs: 0 })
    expect(progress[0].encoder).toMatchObject({ tier: 'webcodecs', profile: 'high' })
  })
})

describe('range export cancel and cleanup', () => {
  it('an abort during a frame finishes that frame and steps no further', async () => {
    const controller = new AbortController()
    const t = rangeHarness({
      demoEndMs: 60_000,
      add: async (_s, i) => {
        if (i === 4) controller.abort()
      },
    })
    const result = await runRangeExport(t.deps, rangeOpts({ signal: controller.signal }))

    expect(result).toEqual({ kind: 'cancelled' })
    expect(t.events.filter((e) => e === 'add')).toHaveLength(5)
    expect(t.frames).toHaveLength(5)
    expect(t.frames.every((f) => f.closed)).toBe(true)
    expect(t.samples.every((s) => s.closed)).toBe(true)
    expect(t.events.slice(t.events.lastIndexOf('frame')).filter((e) => e === 'step')).toEqual([])
  })

  it('an abort during the last frame still cancels the export', async () => {
    const controller = new AbortController()
    const t = rangeHarness({
      demoEndMs: 60_000,
      add: async (_s, i) => {
        if (i === 299) controller.abort()
      },
    })
    const result = await runRangeExport(t.deps, rangeOpts({ signal: controller.signal }))

    expect(result).toEqual({ kind: 'cancelled' })
    expect(t.sink.finish).not.toHaveBeenCalled()
    expect(t.sink.abort).toHaveBeenCalledWith({ handle: HANDLE })
    expect(t.events.filter((e) => ['finalize', 'finish'].includes(e))).toEqual([])
    expect(t.capture.end).toHaveBeenCalledTimes(1)
  })

  it('a cancel aborts the sink handle and ends the capture', async () => {
    const controller = new AbortController()
    const t = rangeHarness({
      demoEndMs: 60_000,
      add: async (_s, i) => {
        if (i === 2) controller.abort()
      },
    })
    const result = await runRangeExport(t.deps, rangeOpts({ signal: controller.signal }))

    expect(result).toEqual({ kind: 'cancelled' })
    expect(
      t.events.filter((e) => ['cancel', 'abort', 'end', 'finalize', 'finish'].includes(e)),
    ).toEqual(['cancel', 'abort', 'end'])
    expect(t.sink.abort).toHaveBeenCalledWith({ handle: HANDLE })
    expect(t.sink.finish).not.toHaveBeenCalled()
    expect(t.capture.end).toHaveBeenCalledTimes(1)
    expect(t.events.at(-1)).toBe('hud:2')
  })

  it('a HUD-off export sets scr_draw2d 0 before the capture begins', async () => {
    const t = rangeHarness({ demoEndMs: 60_000 })
    await runRangeExport(t.deps, rangeOpts({ hudDraw2d: 0, restoreDraw2d: 1 }))

    const seek = t.events.findIndex((e) => e.startsWith('seek:'))
    expect(t.events.indexOf('hud:0')).toBeGreaterThan(seek)
    expect(t.events.filter((e) => ['hud:0', 'begin', 'end', 'hud:1'].includes(e))).toEqual([
      'hud:0',
      'begin',
      'end',
      'hud:1',
    ])
  })

  it('an as-in-playback export sends no HUD command', async () => {
    const t = rangeHarness({ demoEndMs: 60_000 })
    const result = await runRangeExport(t.deps, rangeOpts({ hudDraw2d: null }))

    expect(result.kind).toBe('done')
    expect(t.player.send.mock.calls.filter(([c]) => c.kind === 'setHud')).toEqual([])
  })

  it('the HUD and speed the playback had are restored after done, cancel and failure', async () => {
    const run = async (
      over: Parameters<typeof rangeHarness>[0],
      setup: (t: ReturnType<typeof rangeHarness>, abort: AbortController) => void = () => {},
    ) => {
      const t = rangeHarness({ demoEndMs: 60_000, ...over })
      const controller = new AbortController()
      setup(t, controller)
      const result = await runRangeExport(
        t.deps,
        rangeOpts({
          hudDraw2d: 1,
          restoreDraw2d: 0,
          speed: 2,
          restoreSpeed: 0.5,
          signal: controller.signal,
        }),
      )
      const sent = t.events.filter((e) => e.startsWith('hud:') || e.startsWith('speed:'))
      return { kind: result.kind, sent, endedBeforeRestore: t.events.at(-3) === 'end' }
    }
    const bracket = ['hud:1', 'speed:2', 'speed:0.5', 'hud:0']

    expect(await run({})).toEqual({ kind: 'done', sent: bracket, endedBeforeRestore: true })
    const controller: { current: AbortController | null } = { current: null }
    expect(
      await run(
        { add: async (_s, i) => void (i === 3 && controller.current?.abort()) },
        (_t, c) => {
          controller.current = c
        },
      ),
    ).toEqual({ kind: 'cancelled', sent: bracket, endedBeforeRestore: true })
    expect(
      await run({
        add: (_s, i) => (i === 1 ? Promise.reject(new Error('died')) : Promise.resolve()),
      }),
    ).toEqual({ kind: 'failed', sent: bracket, endedBeforeRestore: true })
    // A refused capture never begins, so nothing is ended, but the bracket still closes.
    expect(
      await run({}, (t) =>
        t.capture.begin.mockResolvedValueOnce(fail('replays.export.error.resolution')),
      ),
    ).toEqual({ kind: 'failed', sent: bracket, endedBeforeRestore: false })
  })

  it('a failing encoder discards the file, ends the capture and restores the HUD', async () => {
    const t = rangeHarness({
      demoEndMs: 60_000,
      add: (_s, i) => (i === 1 ? Promise.reject(new Error('encoder died')) : Promise.resolve()),
    })
    const result = await runRangeExport(t.deps, rangeOpts())

    expect(result).toEqual({ kind: 'failed', key: 'replays.export.error.encodeFailed' })
    expect(
      t.events.filter((e) => ['cancel', 'abort', 'end', 'finish', 'hud:2'].includes(e)),
    ).toEqual(['cancel', 'abort', 'end', 'hud:2'])
  })
})

describe('range export audio', () => {
  const opts60 = (over: Partial<RangeExportOptions> = {}) =>
    rangeOpts({ fps: 60, range: { fromMs: 10_000, toMs: 10_500 }, audio: true, ...over })
  /** The steps of the captured frames: everything after the uncaptured pre-roll. */
  const captured = (t: ReturnType<typeof rangeHarness>): number[] => {
    const beforeFirstFrame = t.events.slice(0, t.events.indexOf('frame'))
    return t.stepLog.slice(beforeFirstFrame.filter((e) => e === 'step').length - 1)
  }
  const stampsOf = (t: ReturnType<typeof rangeHarness>) =>
    t.audioAdds.map((a) => Math.round(a.timestamp * 1e6))

  it('with sound, each step becomes an s16 stereo 48 kHz sample stamped at its demo time from the range start', async () => {
    const t = rangeHarness({ demoEndMs: 60_000 })
    await runRangeExport(t.deps, opts60({ range: { fromMs: 10_000, toMs: 10_070 } }))

    const first = t.audioAdds[0]
    expect([first.format, first.numberOfChannels, first.sampleRate]).toEqual(['s16', 2, 48_000])
    const steps = captured(t)
    expect(steps.slice(1, 4)).toEqual([17, 16, 17])
    // Step i >= 1 starts at the demo time frame i - 1 shows: fromMs + round((i - 1) * 1000 / 60).
    expect(stampsOf(t)).toEqual([0, 17_000, 33_000])
  })

  it('audio of the first step is stamped where its samples end up on the video timeline', async () => {
    const t = rangeHarness({ demoEndMs: 60_000 })
    await runRangeExport(t.deps, opts60({ range: { fromMs: 10_000, toMs: 10_050 } }))

    // The seek lands at 9500 and the 17 ms pre-roll stops at 9993: frame 0's 7 ms step plays
    // 9993..10000, all before the picture's t = 0, so none of it reaches the track.
    const steps = captured(t)
    expect(steps[0]).toBe(7)
    expect(stampsOf(t)[0]).toBe(0)
    expect(t.audioAdds[0].data.length / 2).toBe(48 * steps[1])
    const total = t.audioAdds.reduce((n, a) => n + a.data.length / 2, 0)
    expect(total).toBe(48 * steps.slice(1).reduce((a, b) => a + b, 0))
  })

  it('60 steps leave no gap between consecutive samples', async () => {
    const t = rangeHarness({ demoEndMs: 60_000 })
    await runRangeExport(t.deps, opts60({ range: { fromMs: 10_000, toMs: 11_000 } }))

    expect(t.audioAdds.length).toBeGreaterThanOrEqual(59)
    for (let i = 0; i < t.audioAdds.length - 1; i++) {
      const a = t.audioAdds[i]
      const end = a.timestamp + a.data.length / 2 / 48_000
      expect(Math.round(end * 1e6)).toBe(Math.round(t.audioAdds[i + 1].timestamp * 1e6))
    }
  })

  it('with sound off, no audio is taken and no track is opened', async () => {
    const t = rangeHarness({ demoEndMs: 60_000 })
    const audioTrack = vi.fn(t.deps.audioTrack!)
    await runRangeExport({ ...t.deps, audioTrack }, rangeOpts({ audio: false }))

    expect(audioTrack).not.toHaveBeenCalled()
    expect(t.deps.capture.takeAudio).not.toHaveBeenCalled()
  })

  it('pre-roll audio never reaches the track', async () => {
    const t = rangeHarness({ demoEndMs: 60_000 })
    await runRangeExport(t.deps, opts60())

    const preRoll = t.stepLog.length - captured(t).length
    expect(preRoll).toBeGreaterThan(2)
    // One take after the pre-roll (dropped), then one per captured frame.
    expect(t.takeLog[0]).toBe(preRoll)
    expect(t.takeLog).toHaveLength(captured(t).length + 1)
    expect(t.audioAdds.length).toBeLessThanOrEqual(captured(t).length)
    expect(stampsOf(t)[0]).toBe(0)
  })

  it('a short take fails the export', async () => {
    const t = rangeHarness({ demoEndMs: 60_000, audioShortBy: 1 })
    const result = await runRangeExport(t.deps, opts60())

    expect(result.kind).toBe('failed')
    expect(t.audioAdds).toHaveLength(0)
    expect(t.sink.abort).toHaveBeenCalled()
  })

  it('with WebCodecs AAC the export reports the webcodecs audio encoder', async () => {
    const t = rangeHarness({ demoEndMs: 60_000 })
    const progress: ExportProgress[] = []
    await runRangeExport(t.deps, opts60({ onProgress: (p) => progress.push(p) }))
    expect(progress.length).toBeGreaterThan(0)
    expect(progress.every((p) => p.audioEncoder === 'webcodecs')).toBe(true)
  })

  it('without WebCodecs AAC it reports the polyfill', async () => {
    const t = rangeHarness({ demoEndMs: 60_000 })
    const progress: ExportProgress[] = []
    await runRangeExport(
      { ...t.deps, audioProbe: async () => ({ webcodecs: false, polyfill: true }) },
      opts60({ onProgress: (p) => progress.push(p) }),
    )
    expect(progress.every((p) => p.audioEncoder === 'polyfill')).toBe(true)
  })

  it('with sound off the progress reports no audio encoder', async () => {
    const t = rangeHarness({ demoEndMs: 60_000 })
    const progress: ExportProgress[] = []
    await runRangeExport(t.deps, rangeOpts({ onProgress: (p) => progress.push(p) }))
    expect(progress.every((p) => p.audioEncoder === null)).toBe(true)
  })

  it('sound without an audio tier fails with noAudioEncoder before the save dialog', async () => {
    const t = rangeHarness({ demoEndMs: 60_000 })
    const result = await runRangeExport(
      { ...t.deps, audioProbe: async () => ({ webcodecs: false, polyfill: false }) },
      opts60(),
    )
    expect(result).toEqual({ kind: 'failed', key: 'replays.export.error.noAudioEncoder' })
    expect(t.sink.open).not.toHaveBeenCalled()
  })

  it('at 2x consecutive sound samples still leave no gap on the video timeline', async () => {
    const t = rangeHarness({ demoEndMs: 60_000 })
    await runRangeExport(t.deps, opts60({ speed: 2, range: { fromMs: 10_000, toMs: 12_000 } }))

    expect(t.audioAdds.length).toBeGreaterThanOrEqual(59)
    expect(stampsOf(t)[0]).toBe(0)
    for (let i = 0; i < t.audioAdds.length - 1; i++) {
      const a = t.audioAdds[i]
      const end = a.timestamp + a.data.length / 2 / 48_000
      expect(Math.round(end * 1e6)).toBe(Math.round(t.audioAdds[i + 1].timestamp * 1e6))
    }
  })

  it("the AAC track is created at the preset's audio bitrate before the output starts", async () => {
    const t = rangeHarness({ demoEndMs: 60_000 })
    const { audioTrack: _unused, ...deps } = t.deps
    await runRangeExport(deps, opts60({ audioBitrate: 128_000 }))
    expect(t.audioSources).toEqual([{ codec: 'aac', bitrate: 128_000 }])
    const calls = t.outputs[0].calls
    expect(calls.indexOf('addAudioTrack')).toBeGreaterThanOrEqual(0)
    expect(calls.indexOf('addAudioTrack')).toBeLessThan(calls.indexOf('start'))
  })
})

describe('tier-3 export', () => {
  const FFMPEG_FLAGS = { ffmpeg: 'ready', forceVideoTier: 'ffmpeg' } as const
  function tier3(add?: (sample: FakeSample, index: number) => Promise<void>) {
    const t = rangeHarness({ demoEndMs: 60_000, add })
    const ffmpeg = {
      open: vi.fn(async () => ok({ handle: HANDLE })),
      push: vi.fn(async () => ok(undefined)),
      finish: vi.fn(async () => {
        t.events.push('ffmpeg-finish')
        return ok(undefined)
      }),
      abort: vi.fn(async () => {
        t.events.push('ffmpeg-abort')
        return ok(undefined)
      }),
    }
    const deps: RangeExportDeps = {
      ...t.deps,
      audioTrack: undefined,
      ffmpeg,
      audioFlags: { ...t.deps.audioFlags, ffmpeg: true, video: FFMPEG_FLAGS },
    }
    return { t, ffmpeg, deps }
  }

  it('a tier-3 export streams in order and reports encoder ffmpeg', async () => {
    const { t, ffmpeg, deps } = tier3()
    const progress: ExportProgress[] = []
    const result = await runRangeExport(
      deps,
      rangeOpts({ audio: true, onProgress: (p) => progress.push(p) }),
    )

    expect(result.kind).toBe('done')
    expect(ffmpeg.open).toHaveBeenCalledWith({
      demoId: 'demo-1',
      suggestedName: 'demo_10-20s.mp4',
      fps: 30,
      videoBps: 4_000_000,
      audioBps: 192_000,
    })
    expect(t.formats).toEqual([{ appendOnly: true }])
    expect(t.sources[0]).toMatchObject({ codec: 'vp9', hardwareAcceleration: 'prefer-software' })
    expect(t.audioSources[0]).toEqual({ codec: 'pcm-s16' })
    expect(t.events.filter((e) => ['finalize', 'ffmpeg-finish'].includes(e))).toEqual([
      'finalize',
      'ffmpeg-finish',
    ])
    expect(t.sink.open).not.toHaveBeenCalled()
    expect(progress.length).toBeGreaterThan(0)
    expect(progress.every((p) => p.encoder.tier === 'ffmpeg' && p.audioEncoder === 'ffmpeg')).toBe(
      true,
    )
  })

  it('cancelling a tier-3 export aborts its handle', async () => {
    const controller = new AbortController()
    const { t, ffmpeg, deps } = tier3(async (_s, i) => {
      if (i === 2) controller.abort()
    })
    const result = await runRangeExport(deps, rangeOpts({ signal: controller.signal }))

    expect(result).toEqual({ kind: 'cancelled' })
    expect(ffmpeg.abort).toHaveBeenCalledWith({ handle: HANDLE })
    expect(ffmpeg.finish).not.toHaveBeenCalled()
    expect(t.sink.abort).not.toHaveBeenCalled()
  })
})
