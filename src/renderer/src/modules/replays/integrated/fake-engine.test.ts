// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { adaptEngineModule, runConsole } from './engine-module'
import { readState } from './engine-state'
import factory, { type FakeEngineCounters, readPositionStrip } from './fake-engine'

const counters = (): FakeEngineCounters =>
  (globalThis as unknown as { __q2lFakeEngine: FakeEngineCounters }).__q2lFakeEngine

afterEach(() => {
  delete (globalThis as unknown as { __q2lFakeEngine?: unknown }).__q2lFakeEngine
  vi.unstubAllGlobals()
})

/** A GL stand-in that rasterises scissored clears into top-down RGBA. */
function rasterGl(width: number, height: number): { gl: unknown; rgba: Uint8Array } {
  const rgba = new Uint8Array(width * height * 4)
  let rect = { x: 0, y: 0, w: width, h: height }
  let color = [0, 0, 0]
  const gl = {
    COLOR_BUFFER_BIT: 1,
    SCISSOR_TEST: 2,
    viewport: () => undefined,
    enable: () => undefined,
    disable: () => undefined,
    scissor: (x: number, y: number, w: number, h: number) => {
      rect = { x, y, w, h }
    },
    clearColor: (r: number, g: number, b: number) => {
      color = [r, g, b]
    },
    clear: () => {
      for (let row = rect.y; row < Math.min(height, rect.y + rect.h); row++)
        for (let col = rect.x; col < Math.min(width, rect.x + rect.w); col++) {
          const at = ((height - 1 - row) * width + col) * 4
          rgba.set([color[0] * 255, color[1] * 255, color[2] * 255, 255], at)
        }
    },
  }
  return { gl, rgba }
}

describe('fake engine', () => {
  it('the position strip reads back the painted time', async () => {
    const canvas = document.createElement('canvas')
    canvas.width = 1280
    canvas.height = 720
    const { gl, rgba } = rasterGl(1280, 720)
    canvas.getContext = (() => gl) as unknown as typeof canvas.getContext
    const raw = await factory({ canvas, noInitialRun: true, locateFile: (p) => p })
    for (const ms of [0, 1, 33_333, 59_999, 0xabcdef]) {
      counters().state.positionMs = ms
      raw._q2l_frame(0)
      expect(readPositionStrip(rgba, 1280, 720)).toBe(ms)
    }
  })

  it('the fake engine paints a 440 Hz tone only as far ahead as was played', async () => {
    const canvas = document.createElement('canvas')
    canvas.getContext = (() => null) as typeof canvas.getContext
    const raw = await factory({ canvas, noInitialRun: true, locateFile: (p) => p })
    expect(raw._q2l_audio_take(16, 1024)).toBe(0)

    counters().files['/q2/baseq2/demos/a.dm2'] = 1
    raw.ccall('q2l_console', null, ['string'], ['demo a.dm2'])
    const ptr = raw._malloc(4096)
    expect(ptr).not.toBe(0)
    expect(raw._q2l_audio_take(ptr, 1024)).toBe(1024)
    expect(raw.HEAP16[(ptr >> 1) + 2 * 27]).toBeGreaterThan(1750)
    expect(raw.HEAP16[(ptr >> 1) + 1]).toBe(raw.HEAP16[ptr >> 1])
    for (let i = 0; i < 4; i++) raw._q2l_audio_take(ptr, 1024)
    expect(counters().audioTaken).toBe(4800)
    expect(raw._q2l_audio_take(ptr, 1024)).toBe(0)

    raw._q2l_audio_consumed(2000)
    expect(counters().audioConsumed).toBe(2000)
    expect(raw._q2l_audio_take(ptr, 1024)).toBe(1024)

    raw._q2l_set_paused(1)
    expect(raw._q2l_audio_take(ptr, 1024)).toBe(0)
  })

  it('the fake engine counts what the host does to it', async () => {
    const frames: FrameRequestCallback[] = []
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb))
    const cancelFrame = vi.fn()
    vi.stubGlobal('cancelAnimationFrame', cancelFrame)
    const canvas = document.createElement('canvas')
    canvas.width = 320
    canvas.height = 200
    canvas.getContext = (() => null) as typeof canvas.getContext

    const raw = await factory({ canvas, noInitialRun: true, locateFile: (p) => p })
    const host = adaptEngineModule(raw, canvas)
    expect(counters().instances).toBe(1)

    host.resumeLoop()
    expect(counters().frames).toBe(0)
    frames[0]?.(0)
    expect(counters().frames).toBe(1)
    expect(frames).toHaveLength(2)
    host.pauseLoop()
    expect(cancelFrame).toHaveBeenCalledOnce()

    host.resize()
    expect(counters().resizes).toBe(1)
    expect(counters().lastResize).toEqual({ width: 320, height: 200 })

    host.disconnect()
    raw.ccall('q2l_console', null, ['string'], ['status'])
    expect(counters().disconnects).toBe(1)

    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }))
    expect(counters().keyEvents).toBe(1)

    await factory({
      canvas: document.createElement('canvas'),
      noInitialRun: true,
      locateFile: (p) => p,
    })
    expect(counters().instances).toBe(2)
  })
})

describe('fake engine bridge', () => {
  it('a loaded demo publishes the map, the watched player and the HUD values', async () => {
    vi.stubGlobal('requestAnimationFrame', () => 1)
    const canvas = document.createElement('canvas')
    canvas.getContext = (() => null) as typeof canvas.getContext
    const raw = await factory({ canvas, noInitialRun: true, locateFile: (p) => p })
    raw.FS.writeFile('/q2/baseq2/demos/a.dm2', new Uint8Array(1))
    runConsole(raw, 'demo a.dm2')
    raw._q2l_frame(16)

    expect(readState(raw.HEAPU8, raw._q2l_state())).toMatchObject({
      map: 'q2ctf1',
      povClient: 0,
      povName: 'FlowPlayer',
      stats: [100, 50, 25, 3],
    })
  })

  it('an MVD2 demo has a roster and follows a chosen player', async () => {
    vi.stubGlobal('requestAnimationFrame', () => 1)
    const canvas = document.createElement('canvas')
    canvas.getContext = (() => null) as typeof canvas.getContext
    const raw = await factory({ canvas, noInitialRun: true, locateFile: (p) => p })
    raw.FS.writeFile('/q2/baseq2/demos/a.mvd2', new Uint8Array(1))
    runConsole(raw, 'demo a.mvd2')
    raw._q2l_frame(16)
    const state = (): ReturnType<typeof readState> => readState(raw.HEAPU8, raw._q2l_state())
    expect(state()).toMatchObject({
      version: 2,
      formats: 3,
      mvd: 1,
      players: [
        { clientNum: 0, name: 'FlowPlayer' },
        { clientNum: 1, name: 'FlowRival' },
      ],
    })
    raw._q2l_set_pov(1)
    expect(state().povName).toBe('FlowPlayer')
    raw._q2l_frame(32)
    expect(state()).toMatchObject({ povClient: 1, povName: 'FlowRival' })
    expect(counters().bridgeCalls).toContainEqual(['q2l_set_pov', 1])
  })

  it("the fake engine's state struct reads back through readState", async () => {
    vi.stubGlobal('requestAnimationFrame', () => 1)
    const canvas = document.createElement('canvas')
    canvas.getContext = (() => null) as typeof canvas.getContext
    const raw = await factory({ canvas, noInitialRun: true, locateFile: (p) => p })
    raw.FS.writeFile('/q2/baseq2/demos/a.dm2', new Uint8Array(1))
    runConsole(raw, 'demo a.dm2')

    Object.assign(counters().state, {
      demoState: 2,
      framesRead: 77,
      fileProgress: 0.5,
      povClient: 3,
      stats: [-1, 2, 300, 4],
      errorSeq: 9,
      map: 'q2dm1',
      povName: 'Bitterman',
      error: 'bad frame',
    })
    raw._q2l_seek(1, 65000)
    raw._q2l_seek(0, -5000)
    raw._q2l_set_paused(1)
    raw._q2l_set_speed(2)
    raw._q2l_frame(16)
    raw._q2l_frame(33)

    expect(readState(raw.HEAPU8, raw._q2l_state())).toEqual({
      version: 2,
      frameSeq: 2,
      demoState: 2,
      positionMs: 60000,
      framesRead: 77,
      fileProgress: 0.5,
      paused: 1,
      seeking: 0,
      speed: 2,
      povClient: 3,
      stats: [-1, 2, 300, 4],
      errorSeq: 9,
      map: 'q2dm1',
      povName: 'Bitterman',
      error: 'bad frame',
      formats: 3,
      mvd: 0,
      netStubCalls: 0,
      netRealOpens: 0,
      players: [],
    })
    expect(counters().bridgeCalls).toEqual([
      ['q2l_seek', 1, 65000],
      ['q2l_seek', 0, -5000],
      ['q2l_set_paused', 1],
      ['q2l_set_speed', 2],
    ])
  })
})

describe('fake engine clock', () => {
  it('the position advances by real ms x speed only while a demo plays unpaused', async () => {
    vi.stubGlobal('requestAnimationFrame', () => 1)
    const canvas = document.createElement('canvas')
    canvas.getContext = (() => null) as typeof canvas.getContext
    const raw = await factory({ canvas, noInitialRun: true, locateFile: (p) => p })
    raw.FS.writeFile('/q2/baseq2/demos/a.dm2', new Uint8Array(1))

    raw._q2l_frame(1000)
    raw._q2l_frame(1500)
    expect(counters().positionMs).toBe(0)

    runConsole(raw, 'demo a.dm2')
    raw._q2l_frame(2000)
    raw._q2l_frame(2100)
    expect(counters().positionMs).toBe(100)

    raw._q2l_set_speed(2)
    raw._q2l_frame(2200)
    expect(counters().positionMs).toBe(300)

    raw._q2l_set_paused(1)
    raw._q2l_frame(3200)
    expect(counters().positionMs).toBe(300)

    raw._q2l_seek(0, 100)
    expect(counters().positionMs).toBe(400)
    raw._q2l_seek(1, 5000)
    expect(counters().positionMs).toBe(5000)
  })
})

describe('fake engine console', () => {
  const boot = async (print: (t: string) => void) => {
    vi.stubGlobal('requestAnimationFrame', () => 1)
    vi.stubGlobal('cancelAnimationFrame', vi.fn())
    const canvas = document.createElement('canvas')
    canvas.getContext = (() => null) as typeof canvas.getContext
    return factory({ canvas, noInitialRun: true, locateFile: (p) => p, print, printErr: print })
  }

  it('an exec prints Execing like Q2PRO', async () => {
    const lines: string[] = []
    const raw = await boot((t) => lines.push(t))
    runConsole(raw, 'exec autoexec.cfg;bogus 1\nset game mod')
    expect(lines).toEqual(['Execing autoexec.cfg', 'Unknown command "bogus"'])
    expect(counters().cvars.game).toBe('mod')
  })

  it("the fake engine's crosshair on keeps a configured style", async () => {
    const raw = await boot(() => undefined)
    runConsole(raw, 'set crosshair 2')
    raw.ccall('q2l_set_cvar', null, ['string', 'string'], ['crosshair', '0'])
    expect(counters().cvars.crosshair).toBe('0')
    raw.ccall('q2l_set_cvar', null, ['string', 'string'], ['crosshair', '1'])
    expect(counters().cvars.crosshair).toBe('2')
  })

  it('a demo reaches its end and keeps the last picture', async () => {
    vi.useFakeTimers()
    try {
      const lines: string[] = []
      const raw = await boot((t) => lines.push(t))
      raw.FS.mkdirTree('/q2/mod/demos')
      raw.FS.writeFile('/q2/mod/demos/a.dm2', new Uint8Array(7))
      expect(raw.FS.stat('/q2/mod/demos/a.dm2').size).toBe(7)

      runConsole(raw, 'demo a.dm2')
      expect(lines).toEqual(["Couldn't open demos/a.dm2"])

      raw.callMain(['+set', 'game', 'mod', '+demo', 'a.dm2'])
      expect(counters().mainArgs).toHaveLength(1)
      expect(raw._q2l_demo_eof()).toBe(0)
      vi.advanceTimersByTime(1499)
      expect(raw._q2l_demo_eof()).toBe(0)
      vi.advanceTimersByTime(1)
      expect(raw._q2l_demo_eof()).toBe(1)

      runConsole(raw, 'disconnect')
      expect(raw._q2l_demo_eof()).toBe(0)
    } finally {
      vi.useRealTimers()
    }
  })

  it('unlinking a file makes the demo unopenable again', async () => {
    const lines: string[] = []
    const raw = await boot((t) => lines.push(t))
    raw.FS.writeFile('/q2/baseq2/demos/b.dm2', 'xy')
    raw.FS.unlink('/q2/baseq2/demos/b.dm2')
    expect(raw.FS.analyzePath('/q2/baseq2/demos/b.dm2').exists).toBe(false)
    runConsole(raw, 'demo b.dm2')
    expect(lines).toEqual(["Couldn't open demos/b.dm2"])
  })
})

describe('fake engine capture', () => {
  it('each step paints its frame number', async () => {
    const canvas = document.createElement('canvas')
    const clears: { rect: number[]; value: number }[] = []
    let rect: number[] = []
    let colour = 0
    const gl = {
      SCISSOR_TEST: 1,
      COLOR_BUFFER_BIT: 2,
      viewport: () => undefined,
      enable: () => undefined,
      disable: () => undefined,
      scissor: (...r: number[]) => {
        rect = r
      },
      clearColor: (r: number) => {
        colour = r
      },
      clear: () => clears.push({ rect, value: colour }),
    }
    canvas.getContext = (() => gl) as unknown as typeof canvas.getContext
    const raw = await factory({ canvas, noInitialRun: true, locateFile: (p) => p })
    raw._q2l_capture_begin(7, 1280, 720)
    expect([canvas.width, canvas.height]).toEqual([1280, 720])

    const decode = (): number => {
      const blocks = clears.splice(0).slice(-16)
      return blocks.reduce((n, b, k) => n | (b.value << k), 0)
    }
    for (let frame = 1; frame <= 5; frame++) {
      raw._q2l_step(33)
      expect(decode()).toBe(frame)
    }
    raw._q2l_capture_end()
  })

  it('while capturing, each step yields exactly 48 frames per ms', async () => {
    const canvas = document.createElement('canvas')
    canvas.getContext = (() => null) as typeof canvas.getContext
    const raw = await factory({ canvas, noInitialRun: true, locateFile: (p) => p })
    raw._q2l_capture_begin(1, 640, 360)
    raw._q2l_step(10)
    raw._q2l_step(7)
    expect(raw._q2l_audio_take(16, 0x8000)).toBe(48 * 17)
    expect(raw._q2l_audio_take(16, 0x8000)).toBe(0)
    raw._q2l_capture_end()
  })

  describe('failure switches', () => {
    const start = async (): Promise<Awaited<ReturnType<typeof factory>>> => {
      const canvas = document.createElement('canvas')
      canvas.getContext = (() => null) as typeof canvas.getContext
      const raw = await factory({ canvas, noInitialRun: true, locateFile: (p) => p })
      counters().files['/q2/baseq2/demos/a.dm2'] = 1
      return raw
    }

    it('load records a map error on the next demo command, with the default or given message', async () => {
      const raw = await start()
      counters().failOn = 'load'
      raw.callMain(['+demo', 'a.dm2'])
      expect(counters().state).toMatchObject({
        demoState: 4,
        errorSeq: 1,
        error: "Couldn't load maps/q2dm1.bsp: No such file or directory",
      })
      counters().failOn = 'load'
      counters().failMessage = 'custom'
      raw.ccall('q2l_console', null, ['string'], ['demo a.dm2'])
      expect(counters().state).toMatchObject({ demoState: 4, errorSeq: 2, error: 'custom' })
      expect(counters().failMessage).toBeNull()
    })

    it('load publishes the error to the state struct at once, before any frame', async () => {
      const raw = await start()
      counters().failOn = 'load'
      raw.ccall('q2l_console', null, ['string'], ['demo a.dm2'])
      const read = readState(raw.HEAPU8, raw._q2l_state())
      expect(read.errorSeq).toBe(1)
      expect(read.error).toContain('maps/q2dm1.bsp')
    })

    it('frame records a read error after one second of play', async () => {
      vi.useFakeTimers()
      try {
        const raw = await start()
        counters().failOn = 'frame'
        raw.callMain(['+demo', 'a.dm2'])
        vi.advanceTimersByTime(999)
        expect(counters().state.demoState).toBe(0)
        vi.advanceTimersByTime(1)
        expect(counters().state).toMatchObject({
          demoState: 4,
          errorSeq: 1,
          error: "Couldn't read demo: Unexpected end of file",
        })
      } finally {
        vi.useRealTimers()
      }
    })

    it('oom makes the next frame throw once, with the default or given message', async () => {
      const raw = await start()
      counters().failOn = 'oom'
      expect(() => raw._q2l_frame(0)).toThrow('Aborted(OOM)')
      expect(() => raw._q2l_frame(1)).not.toThrow()
      counters().failOn = 'oom'
      counters().failMessage = 'out of memory'
      expect(() => raw._q2l_frame(2)).toThrow('out of memory')
    })

    it('a new demo command resets the demo state and the error', async () => {
      const raw = await start()
      counters().failOn = 'load'
      raw.callMain(['+demo', 'a.dm2'])
      raw.ccall('q2l_console', null, ['string'], ['demo a.dm2'])
      expect(counters().state).toMatchObject({ demoState: 0, error: '', errorSeq: 1 })
    })

    it('a failure is one-shot and fires only for its own trigger', async () => {
      const raw = await start()
      counters().failOn = 'oom'
      raw.callMain(['+demo', 'a.dm2'])
      expect(counters().state.errorSeq).toBe(0)
      expect(counters().failOn).toBe('oom')
      counters().failOn = 'load'
      raw._q2l_frame(0)
      expect(counters().failOn).toBe('load')
      raw.callMain(['+demo', 'a.dm2'])
      expect(counters().failOn).toBeNull()
      raw.callMain(['+demo', 'a.dm2'])
      expect(counters().state.errorSeq).toBe(1)
    })
  })
})
