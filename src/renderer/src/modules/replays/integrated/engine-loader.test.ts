// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { consoleLines } from './engine-console'
import { createEngineLoader } from './engine-loader'
import type { EngineFactory, RawEngineModule } from './engine-module'

function setup() {
  const raw: RawEngineModule = {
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
  const factory = vi.fn<EngineFactory>(async () => raw)
  const importFactory = vi.fn(async () => factory)
  return { raw, factory, loader: createEngineLoader(importFactory) }
}

describe('engine loader', () => {
  it('a second load reuses the instantiated engine', async () => {
    const { factory, loader } = setup()
    const first = await loader.load()
    const second = await loader.load()
    expect(second).toBe(first)
    expect(factory).toHaveBeenCalledOnce()
    expect(first.canvas.id).toBe('q2l-engine-canvas')
    expect(factory.mock.calls[0][0].locateFile('q2pro.wasm')).toBe('/engine/q2pro.wasm')
  })

  it('a load after discard builds a fresh instance', async () => {
    const { factory, loader } = setup()
    const first = await loader.load()
    loader.discard()
    const next = await loader.load()
    expect(next).not.toBe(first)
    expect(next.canvas).not.toBe(first.canvas)
    expect(await loader.load()).toBe(next)
    expect(factory).toHaveBeenCalledTimes(2)
  })

  it('pagehide discards the engine instance', async () => {
    const { factory, raw, loader } = setup()
    const cancel = vi.fn()
    vi.stubGlobal('requestAnimationFrame', () => 7)
    vi.stubGlobal('cancelAnimationFrame', cancel)
    const first = await loader.load()
    first.resumeLoop()
    window.dispatchEvent(new Event('pagehide'))
    vi.unstubAllGlobals()
    expect(cancel).toHaveBeenCalledWith(7)
    expect(raw.ccall).toHaveBeenCalledWith('q2l_console', null, ['string'], ['disconnect\n'])
    const next = await loader.load()
    expect(next).not.toBe(first)
    expect(factory).toHaveBeenCalledTimes(2)
  })

  it('discard tells its listeners and removes the canvas even when the module has aborted', async () => {
    const { raw, factory, loader } = setup()
    const discarded = vi.fn()
    const unsubscribe = loader.onDiscard(discarded)
    const first = await loader.load()
    document.body.append(first.canvas)
    vi.mocked(raw.ccall).mockImplementation(() => {
      throw new Error('Aborted(OOM)')
    })
    loader.discard()
    expect(discarded).toHaveBeenCalledOnce()
    expect(first.canvas.isConnected).toBe(false)
    unsubscribe()
    loader.discard()
    expect(discarded).toHaveBeenCalledOnce()
    expect(await loader.load()).not.toBe(first)
    expect(factory).toHaveBeenCalledTimes(2)
  })

  it('a load that resolves after discard is torn down', async () => {
    const { raw, loader } = setup()
    const raf = vi.fn(() => 9)
    vi.stubGlobal('requestAnimationFrame', raf)
    vi.stubGlobal('cancelAnimationFrame', vi.fn())
    const pendingLoad = loader.load()
    loader.discard()
    const late = await pendingLoad
    vi.unstubAllGlobals()
    expect(raw.ccall).toHaveBeenCalledWith('q2l_console', null, ['string'], ['disconnect\n'])
    expect(late.canvas.isConnected).toBe(false)
    expect(raf).not.toHaveBeenCalled()
    expect(raw._q2l_frame).not.toHaveBeenCalled()
  })
})

describe('engine loader liveness for flows', () => {
  const live = (): unknown =>
    (globalThis as unknown as { __q2lEngineLive?: unknown }).__q2lEngineLive

  it('production exposes no liveness flag', async () => {
    const { loader } = setup()
    await loader.load()
    loader.discard()
    expect('__q2lEngineLive' in globalThis).toBe(false)
  })

  it('the fixture engine reports 1 while an instance is held and 0 after a discard', async () => {
    ;(globalThis as unknown as { __q2lFakeEngine: object }).__q2lFakeEngine = {}
    try {
      const { loader } = setup()
      const loading = loader.load()
      expect(live()).toBe(1)
      await loading
      expect(live()).toBe(1)
      loader.discard()
      expect(live()).toBe(0)
      await loader.load()
      expect(live()).toBe(1)
    } finally {
      delete (globalThis as unknown as { __q2lFakeEngine?: object }).__q2lFakeEngine
      delete (globalThis as unknown as { __q2lEngineLive?: unknown }).__q2lEngineLive
      delete (window as unknown as { __q2lEngineConsole?: unknown }).__q2lEngineConsole
    }
  })

  it('a failed load leaves the fixture engine reporting no instance', async () => {
    ;(globalThis as unknown as { __q2lFakeEngine: object }).__q2lFakeEngine = {}
    try {
      const loader = createEngineLoader(() => Promise.reject(new Error('no engine')))
      await expect(loader.load()).rejects.toThrow('no engine')
      expect(live()).toBe(0)
    } finally {
      delete (globalThis as unknown as { __q2lFakeEngine?: object }).__q2lFakeEngine
      delete (globalThis as unknown as { __q2lEngineLive?: unknown }).__q2lEngineLive
    }
  })
})

describe('engine loader console', () => {
  it('engine output reaches the ring buffer and production exposes no hook', async () => {
    const { factory, loader } = setup()
    await loader.load()
    const opts = factory.mock.calls[0][0]
    opts.print?.('hello')
    opts.printErr?.('oops')
    expect(consoleLines().slice(-2)).toEqual(['hello', 'oops'])
    expect('__q2lEngineConsole' in window).toBe(false)
  })

  it('the fixture engine switches on the console hook for flows', async () => {
    ;(globalThis as unknown as { __q2lFakeEngine: object }).__q2lFakeEngine = {}
    try {
      const { loader } = setup()
      await loader.load()
      expect((window as unknown as { __q2lEngineConsole: unknown }).__q2lEngineConsole).toBe(
        consoleLines,
      )
    } finally {
      delete (globalThis as unknown as { __q2lFakeEngine?: object }).__q2lFakeEngine
      delete (window as unknown as { __q2lEngineConsole?: unknown }).__q2lEngineConsole
    }
  })
})
