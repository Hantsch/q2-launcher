// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { initI18n } from '../../../i18n'
import { mockClient } from '../../../test-support/mock-client'
import { usePlaybackStore } from '../playback-store'
import { EngineCanvas } from './EngineCanvas'
import { closeIntegratedAudio, engineLost } from './integrated-session'
import type { EngineLoader } from './engine-loader'
import type { EngineHost, RawEngineModule } from './engine-module'

vi.mock('../client', (importOriginal) =>
  mockClient<typeof import('../client')>(importOriginal, {
    integratedPrepare: vi.fn(),
    integratedRelease: vi.fn(),
  }),
)

vi.mock('./integrated-session', () => ({
  engineLost: vi.fn(),
  onEngineLost: vi.fn(() => () => undefined),
  closeIntegratedAudio: vi.fn(),
  playIntegrated: vi.fn(),
  stopIntegrated: vi.fn(),
}))

let frames: Map<number, FrameRequestCallback>
let nextFrame: number
let cssSize: { width: number; height: number }

function fakeLoader() {
  const canvas = document.createElement('canvas')
  canvas.setAttribute('data-testid', 'replays-engine-canvas')
  vi.spyOn(canvas, 'getBoundingClientRect').mockImplementation(
    () => ({ ...cssSize, x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0 }) as DOMRect,
  )
  let locked = false
  const host: EngineHost = {
    canvas,
    module: {} as RawEngineModule,
    resize: vi.fn(),
    lockBuffer: () => {
      locked = true
    },
    unlockBuffer: () => {
      locked = false
    },
    get bufferLocked() {
      return locked
    },
    pauseLoop: vi.fn(),
    resumeLoop: vi.fn(),
    disconnect: vi.fn(),
  }
  let resolveLoad: (h: EngineHost) => void = () => {}
  const loaded = new Promise<EngineHost>((resolve) => (resolveLoad = resolve))
  const loader: EngineLoader = {
    load: vi.fn(() => loaded),
    discard: vi.fn(),
    onDiscard: vi.fn(() => () => undefined),
  }
  return { host, loader, finishLoad: () => act(async () => resolveLoad(host)) }
}

function runFrame(): void {
  const [id, cb] = [...frames.entries()][0] ?? []
  if (id === undefined || !cb) return
  frames.delete(id)
  act(() => cb(0))
}

beforeAll(async () => {
  await initI18n('en')
})

beforeEach(() => {
  vi.mocked(engineLost).mockClear()
  vi.mocked(closeIntegratedAudio).mockClear()
  frames = new Map()
  nextFrame = 1
  cssSize = { width: 400.3, height: 300.2 }
  vi.stubGlobal('devicePixelRatio', 1.5)
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    const id = nextFrame++
    frames.set(id, cb)
    return id
  })
  vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id))
})

afterEach(() => {
  cleanup()
  usePlaybackStore.setState({ integratedPhase: null })
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('EngineCanvas', () => {
  it('a resize sets the buffer to CSS size times devicePixelRatio and tells the engine', async () => {
    const { host, loader, finishLoad } = fakeLoader()
    render(<EngineCanvas loader={loader} />)
    await finishLoad()

    expect(screen.getByRole('img', { name: 'Demo playback, 3D view' }).contains(host.canvas)).toBe(
      true,
    )
    expect(host.canvas.hasAttribute('tabindex')).toBe(false)
    expect(host.resumeLoop).not.toHaveBeenCalled()
    expect([host.canvas.width, host.canvas.height]).toEqual([600, 450])
    expect(host.resize).toHaveBeenCalledTimes(1)

    runFrame()
    expect(host.resize).toHaveBeenCalledTimes(1)

    cssSize = { width: 401, height: 300.2 }
    runFrame()
    expect([host.canvas.width, host.canvas.height]).toEqual([602, 450])
    expect(host.resize).toHaveBeenCalledTimes(2)
  })

  it('a stage resize during a capture leaves the buffer at the export size', async () => {
    cssSize = { width: 800, height: 600 }
    vi.stubGlobal('devicePixelRatio', 1)
    const { host, loader, finishLoad } = fakeLoader()
    render(<EngineCanvas loader={loader} />)
    await finishLoad()
    host.lockBuffer()
    host.canvas.width = 1920
    host.canvas.height = 1080
    vi.mocked(host.resize).mockClear()

    cssSize = { width: 640, height: 480 }
    runFrame()

    expect([host.canvas.width, host.canvas.height]).toEqual([1920, 1080])
    expect(host.resize).not.toHaveBeenCalled()
  })

  it('after a capture the buffer returns to the stage size', async () => {
    cssSize = { width: 800, height: 600 }
    vi.stubGlobal('devicePixelRatio', 1)
    const { host, loader, finishLoad } = fakeLoader()
    render(<EngineCanvas loader={loader} />)
    await finishLoad()
    host.lockBuffer()
    host.canvas.width = 1920
    host.canvas.height = 1080
    vi.mocked(host.resize).mockClear()
    runFrame()

    host.unlockBuffer()
    runFrame()

    expect([host.canvas.width, host.canvas.height]).toEqual([800, 600])
    expect(host.resize).toHaveBeenCalledTimes(1)
  })

  it('the canvas letterboxes a buffer of another aspect', async () => {
    cssSize = { width: 800, height: 600 }
    const { host, loader, finishLoad } = fakeLoader()
    render(<EngineCanvas loader={loader} />)
    await finishLoad()
    host.canvas.width = 1920
    host.canvas.height = 1080

    expect(host.canvas.classList.contains('object-contain')).toBe(true)
    expect(host.canvas.getBoundingClientRect()).toMatchObject({ width: 800, height: 600 })
  })

  it('leaving the view closes the audio output', async () => {
    const { loader, finishLoad } = fakeLoader()
    const { unmount } = render(<EngineCanvas loader={loader} />)
    await finishLoad()
    expect(closeIntegratedAudio).not.toHaveBeenCalled()
    unmount()
    expect(closeIntegratedAudio).toHaveBeenCalledOnce()
  })

  it('unmounting stops the loop and disconnects the engine', async () => {
    const { host, loader, finishLoad } = fakeLoader()
    const view = render(<EngineCanvas loader={loader} />)
    await finishLoad()
    view.unmount()

    expect(frames.size).toBe(0)
    expect(host.pauseLoop).toHaveBeenCalledOnce()
    expect(host.disconnect).toHaveBeenCalledOnce()
    expect(host.canvas.isConnected).toBe(false)
    expect(loader.discard).not.toHaveBeenCalled()
  })

  it('a load that finishes after unmount is never attached or driven', async () => {
    const { host, loader, finishLoad } = fakeLoader()
    const view = render(<EngineCanvas loader={loader} />)
    view.unmount()
    await finishLoad()

    expect(host.canvas.isConnected).toBe(false)
    expect(host.resumeLoop).not.toHaveBeenCalled()
    expect(host.resize).not.toHaveBeenCalled()
    expect(frames.size).toBe(0)
  })

  it('a failed engine load shows the retry text', async () => {
    const loader: EngineLoader = {
      load: vi.fn(() => Promise.reject(new Error('boom'))),
      discard: vi.fn(),
      onDiscard: vi.fn(() => () => undefined),
    }
    render(<EngineCanvas loader={loader} />)
    await act(async () => {})

    expect(screen.getByRole('status').textContent).toBe(
      'The 3D view could not be started. Press Play to retry.',
    )
  })

  it('after a failed engine load the next Play clears the text and attaches the instance', async () => {
    const { host, loader, finishLoad } = fakeLoader()
    vi.mocked(loader.load).mockImplementationOnce(() => Promise.reject(new Error('boom')))
    render(<EngineCanvas loader={loader} />)
    await act(async () => {})
    expect(screen.getByRole('status')).toBeTruthy()

    act(() => usePlaybackStore.setState({ integratedPhase: 'loading' }))
    await finishLoad()

    expect(screen.queryByRole('status')).toBeNull()
    expect(host.canvas.isConnected).toBe(true)
  })

  it('a lost WebGL context shows the restart text', async () => {
    const { host, loader, finishLoad } = fakeLoader()
    render(<EngineCanvas loader={loader} />)
    await finishLoad()

    const event = new Event('webglcontextlost', { cancelable: true })
    act(() => {
      host.canvas.dispatchEvent(event)
    })

    expect(event.defaultPrevented).toBe(true)
    expect(host.pauseLoop).toHaveBeenCalled()
    expect(loader.discard).toHaveBeenCalledOnce()
    expect(frames.size).toBe(0)
    expect(screen.getByRole('status').textContent).toContain(
      'The graphics device was reset. Retry continues where the demo stopped.',
    )
  })

  function loseContext(host: EngineHost): void {
    act(() => {
      host.canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true }))
    })
  }

  const LOST = 'The graphics device was reset. Retry continues where the demo stopped.'

  it('a context loss tells the integrated session and keeps the lost text', async () => {
    const { host, loader, finishLoad } = fakeLoader()
    render(<EngineCanvas loader={loader} />)
    await finishLoad()
    loseContext(host)

    expect(engineLost).toHaveBeenCalledOnce()
    expect(screen.getByRole('status').textContent).toContain(LOST)
  })

  it('after a loss the next Play clears the lost text and attaches a fresh instance', async () => {
    const { host, loader, finishLoad } = fakeLoader()
    render(<EngineCanvas loader={loader} />)
    await finishLoad()
    loseContext(host)
    expect(loader.load).toHaveBeenCalledTimes(1)

    act(() => usePlaybackStore.setState({ integratedPhase: 'loading' }))

    expect(screen.queryByRole('status')).toBeNull()
    expect(loader.load).toHaveBeenCalledTimes(2)
    // The play that is loading owns the sound by now.
    expect(closeIntegratedAudio).not.toHaveBeenCalled()
  })

  it('a loss during loading keeps the lost text until the next Play', async () => {
    const { host, loader, finishLoad } = fakeLoader()
    act(() => usePlaybackStore.setState({ integratedPhase: 'loading' }))
    render(<EngineCanvas loader={loader} />)
    await finishLoad()
    loseContext(host)

    expect(screen.getByRole('status').textContent).toContain(LOST)
    expect(loader.load).toHaveBeenCalledTimes(1)

    act(() => usePlaybackStore.setState({ integratedPhase: 'playing' }))
    expect(screen.getByRole('status').textContent).toContain(LOST)
    act(() => usePlaybackStore.setState({ integratedPhase: 'loading' }))

    expect(screen.queryByRole('status')).toBeNull()
    expect(loader.load).toHaveBeenCalledTimes(2)
  })

  it('Retry reloads the demo at the last position', async () => {
    const { host, loader, finishLoad } = fakeLoader()
    const retry = vi.fn().mockResolvedValue(null)
    usePlaybackStore.setState({ retryIntegrated: retry })
    render(<EngineCanvas loader={loader} />)
    await finishLoad()
    loseContext(host)

    act(() => screen.getByTestId('replays-engine-retry').click())

    expect(retry).toHaveBeenCalledOnce()
  })

  it('a discarded instance is replaced on the next play', async () => {
    const { loader, finishLoad } = fakeLoader()
    let discarded: () => void = () => undefined
    vi.mocked(loader.onDiscard).mockImplementation((listener) => {
      discarded = listener
      return () => undefined
    })
    render(<EngineCanvas loader={loader} />)
    await finishLoad()
    act(() => discarded())
    expect(loader.load).toHaveBeenCalledTimes(1)

    act(() => usePlaybackStore.setState({ integratedPhase: 'loading' }))

    expect(loader.load).toHaveBeenCalledTimes(2)
    expect(screen.queryByRole('status')).toBeNull()
  })
})
