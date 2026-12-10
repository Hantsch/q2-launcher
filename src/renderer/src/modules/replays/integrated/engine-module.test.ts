// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { adaptEngineModule, type RawEngineModule } from './engine-module'

function rawEngine(): RawEngineModule {
  return {
    _q2l_resize: vi.fn(),
    _q2l_frame: vi.fn(),
    _q2l_state: vi.fn(() => 0),
    _q2l_set_paused: vi.fn(),
    _q2l_seek: vi.fn(),
    _q2l_set_speed: vi.fn(),
    _q2l_set_pov: vi.fn(),
    _q2l_set_volume: vi.fn(),
    _q2l_step: vi.fn(),
    _q2l_capture_begin: vi.fn(),
    _q2l_capture_end: vi.fn(),
    HEAPU8: new Uint8Array(0),
    ccall: vi.fn(),
    callMain: vi.fn(),
    FS: {
      mkdirTree: vi.fn(),
      writeFile: vi.fn(),
      unlink: vi.fn(),
      analyzePath: vi.fn(() => ({ exists: false })),
      stat: vi.fn(() => ({ size: 0 })),
    },
    _q2l_demo_eof: vi.fn(() => 0),
    _q2l_audio_take: vi.fn(() => 0),
    _q2l_audio_consumed: vi.fn(),
    _malloc: vi.fn(() => 0),
    _free: vi.fn(),
    HEAP16: new Int16Array(0),
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('engine module adapter', () => {
  it('resize and disconnect reach the engine', () => {
    const raw = rawEngine()
    const canvas = document.createElement('canvas')
    const host = adaptEngineModule(raw, canvas)
    host.resize()
    host.disconnect()
    expect(host.canvas).toBe(canvas)
    expect(raw._q2l_resize).toHaveBeenCalledOnce()
    expect(raw.ccall).toHaveBeenCalledWith('q2l_console', null, ['string'], ['disconnect\n'])
  })

  it('the host loop calls q2l_frame once per animation frame and stops on pause', () => {
    const pending = new Map<number, FrameRequestCallback>()
    let nextId = 1
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      pending.set(nextId, cb)
      return nextId++
    })
    vi.stubGlobal('cancelAnimationFrame', (id: number) => pending.delete(id))
    const runFrame = (timestamp: number): void => {
      const [[id, cb]] = [...pending]
      pending.delete(id)
      cb(timestamp)
    }

    const raw = rawEngine()
    const host = adaptEngineModule(raw, document.createElement('canvas'))
    host.resumeLoop()
    host.resumeLoop()
    expect(pending.size).toBe(1)
    expect(raw._q2l_frame).not.toHaveBeenCalled()

    runFrame(16.9)
    runFrame(33.4)
    expect(raw._q2l_frame).toHaveBeenNthCalledWith(1, 16)
    expect(raw._q2l_frame).toHaveBeenNthCalledWith(2, 33)
    expect(raw._q2l_frame).toHaveBeenCalledTimes(2)

    host.pauseLoop()
    expect(pending.size).toBe(0)
    host.resumeLoop()
    expect(pending.size).toBe(1)
  })

  it('resumeLoop restarts the loop after a frame threw', () => {
    const pending = new Map<number, FrameRequestCallback>()
    let nextId = 1
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      pending.set(nextId, cb)
      return nextId++
    })
    vi.stubGlobal('cancelAnimationFrame', (id: number) => pending.delete(id))

    const raw = rawEngine()
    vi.mocked(raw._q2l_frame).mockImplementationOnce(() => {
      throw new Error('engine aborted')
    })
    const host = adaptEngineModule(raw, document.createElement('canvas'))
    host.resumeLoop()
    const [[id, cb]] = [...pending]
    pending.delete(id)
    expect(() => cb(10)).toThrow('engine aborted')
    expect(pending.size).toBe(0)

    host.resumeLoop()
    expect(pending.size).toBe(1)
  })
})
