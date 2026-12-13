// @vitest-environment jsdom
import { createElement } from 'react'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { mockClient } from '../../../test-support/mock-client'
import { DEFAULT_HUD_OPTIONS } from '@shared/replays/hud-options'
import { DEFAULT_DEMO_SHORTCUTS } from '@shared/replays/demo-shortcuts'
import { initI18n } from '../../../i18n'
import type { DemoRow } from '@shared/modules/replays'
import type { SidecarComment } from '@shared/replays/sidecar'
import { INITIAL_PLAYER_VIEW } from '@shared/replays/player-api'
import type { ReplaysPlaybackPosition } from '@shared/modules/replays'

/** Story 165 D3. Stubbed client, real store - same idiom as `DemoPlayAction.test.tsx`. */
vi.hoisted(() => {
  ;(globalThis as unknown as { q2: unknown }).q2 = { invoke: vi.fn(), on: vi.fn(() => () => {}) }
})

const playerSend = vi.fn(() => ({ ok: true as const, value: undefined }))

// An inert integrated player: the strip is under test, not the engine behind it.
vi.mock('../demo-player', async (importOriginal) => {
  const original = await importOriginal<typeof import('../demo-player')>()
  const api = await import('@shared/replays/player-api')
  return {
    createDemoPlayer: (mode: 'engine' | 'integrated') =>
      mode === 'engine'
        ? original.createDemoPlayer(mode)
        : {
            mode,
            capabilities: api.INTEGRATED_CAPABILITIES,
            send: (...args: unknown[]) => (playerSend as (...a: unknown[]) => unknown)(...args),
            subscribe: () => () => {},
            dispose: async () => {},
          },
  }
})

const playbackTimeline = vi.fn()
const positionListeners = new Set<(p: ReplaysPlaybackPosition) => void>()
const playbackStop = vi.fn()
const playbackCinema = vi.fn()
const setWindowFullScreen = vi.fn(async (_enter: boolean) => {})
vi.mock('../client', (importOriginal) =>
  mockClient<typeof import('../client')>(importOriginal, {
    playbackTimeline: (...args: unknown[]) => playbackTimeline(...args),
    playbackStop: (...args: unknown[]) => playbackStop(...args),
    playbackCinema: (...args: unknown[]) => playbackCinema(...args),
    setWindowFullScreen: (enter: boolean) => setWindowFullScreen(enter),
    playbackDisplayRead: () => new Promise(() => {}),
    onPlaybackPosition: (listener: (p: ReplaysPlaybackPosition) => void) => {
      positionListeners.add(listener)
      return () => positionListeners.delete(listener)
    },
    onPlaybackState: () => () => {},
    onPlaybackDisplay: () => () => {},
    readHudOptions: async () => ({ ok: true as const, value: DEFAULT_HUD_OPTIONS }),
    readDemoShortcuts: async () => ({ ok: true as const, value: DEFAULT_DEMO_SHORTCUTS }),
  }),
)

let DemoTimeline: typeof import('./DemoTimeline').DemoTimeline
let CinemaOverlay: typeof import('../cinema/CinemaOverlay').CinemaOverlay
let useDemoShortcutsStore: typeof import('../demo-shortcuts-store').useDemoShortcutsStore
let usePlaybackStore: typeof import('../playback-store').usePlaybackStore
let useDemoEditorStore: typeof import('../demo-editor-store').useDemoEditorStore
let useExportStore: typeof import('../export/export-store').useExportStore

beforeAll(async () => {
  await initI18n('en')
  ;({ DemoTimeline } = await import('./DemoTimeline'))
  ;({ CinemaOverlay } = await import('../cinema/CinemaOverlay'))
  ;({ useDemoShortcutsStore } = await import('../demo-shortcuts-store'))
  ;({ usePlaybackStore } = await import('../playback-store'))
  ;({ useDemoEditorStore } = await import('../demo-editor-store'))
  ;({ useExportStore } = await import('../export/export-store'))
})

beforeEach(() => {
  playbackTimeline.mockResolvedValue({ ok: true, value: undefined })
})

afterEach(() => {
  cleanup()
  useExportStore.getState().reset()
  usePlaybackStore.getState().endSession()
  playbackTimeline.mockReset()
  playbackCinema.mockReset()
})

function begin(durationMs: number | null, positionMs?: number): void {
  act(() => {
    usePlaybackStore.getState().beginSession('a.dm2', durationMs)
    if (positionMs !== undefined) usePlaybackStore.getState().applyPosition(positionMs, null)
  })
}

const testid = (id: string): HTMLElement => screen.getByTestId(`replays-timeline-${id}`)

describe('DemoTimeline while exporting', () => {
  it('disables every control and says why while the export holds the player', () => {
    begin(125_000, 65_000)
    act(() => useExportStore.setState({ phase: 'running' }))
    render(createElement(DemoTimeline))

    expect(testid('toggle').hasAttribute('disabled')).toBe(true)
    expect(testid('seek').getAttribute('aria-disabled')).toBe('true')
    expect(testid('speed').hasAttribute('disabled')).toBe(true)
    expect(testid('stop').hasAttribute('disabled')).toBe(true)
    expect(testid('stop').querySelector('svg')).not.toBeNull()
    expect(testid('stop').classList.contains('text-danger')).toBe(true)
    expect(testid('fullscreen').hasAttribute('disabled')).toBe(true)
    expect(testid('cinema').getAttribute('aria-disabled')).toBe('true')
    expect(testid('export-locked').textContent).toBe('Timeline locked while exporting')
  })

  it('shows no lock note outside an export', () => {
    begin(125_000, 65_000)
    render(createElement(DemoTimeline))
    expect(screen.queryByTestId('replays-timeline-export-locked')).toBeNull()
  })
})

describe('DemoTimeline transport', () => {
  it('is absent without a session', () => {
    render(createElement(DemoTimeline))
    expect(screen.queryByTestId('replays-timeline')).toBeNull()
  })

  it('shows name, position and duration text and the slider values', () => {
    begin(125_000, 65_000)
    render(createElement(DemoTimeline))
    expect(screen.getByTestId('replays-timeline').textContent).toContain('a.dm2')
    expect(testid('position').textContent).toBe('1:05')
    expect(testid('duration').textContent).toBe('2:05')
    const seek = testid('seek')
    expect(seek.getAttribute('role')).toBe('slider')
    expect(seek.getAttribute('tabindex')).toBe('0')
    expect(seek.getAttribute('aria-valuemin')).toBe('0')
    expect(seek.getAttribute('aria-valuemax')).toBe('125')
    expect(seek.getAttribute('aria-valuenow')).toBe('65')
    expect(seek.getAttribute('aria-valuetext')).toBe('1:05 of 2:05')
    expect(screen.queryByTestId('replays-timeline-seek-reason')).toBeNull()
  })

  it('the transport buttons send toggle, back and forward', () => {
    begin(60_000, 1000)
    render(createElement(DemoTimeline))
    fireEvent.click(testid('toggle'))
    fireEvent.click(testid('back'))
    fireEvent.click(testid('forward'))
    expect(playbackTimeline.mock.calls.map((c) => c[0])).toEqual([
      { kind: 'togglePause' },
      { kind: 'jump', deltaS: -5 },
      { kind: 'jump', deltaS: 5 },
    ])
  })

  it('the stop button calls stop without a confirmation', () => {
    playbackStop.mockResolvedValue({ ok: true, value: undefined })
    begin(60_000, 1000)
    render(createElement(DemoTimeline))
    expect(testid('stop').getAttribute('aria-label')).toBe('Stop demo')
    fireEvent.click(testid('stop'))
    expect(playbackStop).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('while stopping the stop button is disabled and says Stopping…', async () => {
    playbackStop.mockReturnValue(new Promise(() => {}))
    begin(60_000, 1000)
    render(createElement(DemoTimeline))
    fireEvent.click(testid('stop'))
    await act(async () => {})
    const stop = testid('stop') as HTMLButtonElement
    expect(stop.disabled).toBe(true)
    expect(stop.getAttribute('aria-label')).toBe('Stopping…')
    expect(stop.querySelector('svg')).not.toBeNull()
    expect(stop.classList.contains('text-danger')).toBe(true)
  })

  it('the stop button is drawn in the danger colour, at rest and on hover', () => {
    begin(60_000, 1000)
    render(createElement(DemoTimeline))
    const classes = testid('stop').classList
    expect(classes.contains('text-danger')).toBe(true)
    expect(classes.contains('hover:text-ink')).toBe(false)
  })

  it('the toggle label flips with the inferred paused state', () => {
    begin(60_000, 1000)
    render(createElement(DemoTimeline))
    expect(testid('toggle').getAttribute('aria-label')).toBe('Pause')
    expect(testid('state').textContent).toBe('Playing')
    expect(testid('toggle').classList.contains('opacity-45')).toBe(false)
    act(() => usePlaybackStore.getState().applyPosition(1000, null))
    expect(testid('toggle').getAttribute('aria-label')).toBe('Pause')
    act(() => usePlaybackStore.getState().applyPosition(1000, null))
    expect(testid('toggle').getAttribute('aria-label')).toBe('Play')
    expect(testid('state').textContent).toBe('Paused')
    expect(testid('toggle').classList.contains('opacity-45')).toBe(false)
  })

  it('a click on the seek bar seeks to the matching second', () => {
    begin(100_000, 0)
    render(createElement(DemoTimeline))
    const seek = testid('seek')
    seek.getBoundingClientRect = () => ({ left: 0, width: 200 }) as DOMRect
    fireEvent.click(seek, { clientX: 50 })
    expect(playbackTimeline).toHaveBeenCalledWith({ kind: 'seekTo', seconds: 25 })
  })

  it('slider keys jump, page and seek to the ends', () => {
    begin(100_000, 0)
    render(createElement(DemoTimeline))
    const seek = testid('seek')
    for (const key of ['ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown', 'Home', 'End']) {
      fireEvent.keyDown(seek, { key })
    }
    expect(playbackTimeline.mock.calls.map((c) => c[0])).toEqual([
      { kind: 'jump', deltaS: -5 },
      { kind: 'jump', deltaS: 5 },
      { kind: 'jump', deltaS: 60 },
      { kind: 'jump', deltaS: -60 },
      { kind: 'seekTo', seconds: 0 },
      { kind: 'seekTo', seconds: 100 },
    ])
  })

  it('the speed select shows the current step and sends the chosen one', () => {
    begin(60_000)
    render(createElement(DemoTimeline))
    const speed = testid('speed') as HTMLSelectElement
    expect(speed.value).toBe('1')
    expect(Array.from(speed.options).map((o) => o.value)).toEqual(['0.25', '0.5', '1', '2', '4'])
    fireEvent.change(speed, { target: { value: '2' } })
    expect(playbackTimeline).toHaveBeenCalledWith({ kind: 'speed', value: 2 })
    expect((testid('speed') as HTMLSelectElement).value).toBe('2')
  })

  it('without a duration the seek bar is disabled and says why', () => {
    begin(null, 0)
    render(createElement(DemoTimeline))
    const seek = testid('seek')
    expect(seek.getAttribute('aria-disabled')).toBe('true')
    expect(testid('seek-reason').textContent).toBe("Seeking by click needs the demo's length")
    seek.getBoundingClientRect = () => ({ left: 0, width: 200 }) as DOMRect
    fireEvent.click(seek, { clientX: 50 })
    fireEvent.keyDown(seek, { key: 'ArrowRight' })
    expect(playbackTimeline).not.toHaveBeenCalled()
  })

  it('a refusal or a rejected call shows an inline alert and does not throw', async () => {
    begin(60_000, 0)
    render(createElement(DemoTimeline))
    playbackTimeline.mockResolvedValueOnce({
      ok: false,
      error: { key: 'replays.timeline.error' },
    })
    fireEvent.click(testid('toggle'))
    expect((await screen.findByTestId('replays-timeline-error')).textContent).toContain('could not')
    playbackTimeline.mockRejectedValueOnce(new Error('boom'))
    fireEvent.click(testid('back'))
    await vi.waitFor(() => expect(screen.getByTestId('replays-timeline-error')).toBeTruthy())
  })

  it('the fullscreen button resumes a paused demo, then enters fullscreen', async () => {
    begin(60_000, 1000)
    render(createElement(DemoTimeline))
    act(() => usePlaybackStore.getState().applyPosition(1000, null))
    act(() => usePlaybackStore.getState().applyPosition(1000, null))
    expect(testid('state').textContent).toBe('Paused')
    fireEvent.click(testid('fullscreen'))
    await vi.waitFor(() => expect(playbackTimeline).toHaveBeenCalledTimes(2))
    expect(playbackTimeline.mock.calls.map((c) => c[0])).toEqual([
      { kind: 'togglePause' },
      { kind: 'fullscreen' },
    ])
  })

  it('the fullscreen button enters fullscreen directly while playing and shows a refusal', async () => {
    begin(60_000, 1000)
    render(createElement(DemoTimeline))
    playbackTimeline.mockResolvedValueOnce({
      ok: false,
      error: { key: 'replays.playback.error.fullscreen' },
    })
    fireEvent.click(testid('fullscreen'))
    expect((await screen.findByTestId('replays-timeline-error')).textContent).toBeTruthy()
    expect(playbackTimeline.mock.calls.map((c) => c[0])).toEqual([{ kind: 'fullscreen' }])
  })

  it('in fullscreen the timeline shows the keys text and disables its controls', () => {
    begin(60_000, 1000)
    render(createElement(DemoTimeline))
    act(() => usePlaybackStore.getState().applyDisplay({ fullscreen: true }))
    expect(testid('keys').textContent).toContain('Back to window')
    for (const id of ['toggle', 'back', 'forward', 'speed']) {
      expect((testid(id) as HTMLButtonElement).disabled).toBe(true)
    }
    // No view buttons once fullscreen: the game's own "Back to window" key is the way back.
    expect(screen.queryByTestId('replays-timeline-cinema')).toBeNull()
    expect(screen.queryByTestId('replays-timeline-fullscreen')).toBeNull()
    expect(testid('seek').getAttribute('aria-disabled')).toBe('true')
    expect(screen.queryByTestId('replays-timeline-position')).toBeNull()
    expect(screen.queryByTestId('replays-timeline-duration')).toBeNull()
    act(() => usePlaybackStore.getState().applyDisplay({ fullscreen: false }))
    expect(screen.queryByTestId('replays-timeline-keys')).toBeNull()
    expect((testid('toggle') as HTMLButtonElement).disabled).toBe(false)
  })
})

describe('DemoTimeline optimistic toggle state', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('the toggle shows the expected state before any readback', () => {
    playbackTimeline.mockReturnValue(new Promise(() => {}))
    begin(60_000, 1000)
    render(createElement(DemoTimeline))
    expect(testid('toggle').getAttribute('aria-label')).toBe('Pause')
    fireEvent.click(testid('toggle'))
    expect(testid('toggle').getAttribute('aria-label')).toBe('Play')
    expect(testid('state').textContent).toBe('Paused')
  })

  it('the waiting text names the affected control', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    playbackTimeline.mockReturnValue(new Promise(() => {}))
    begin(60_000, 1000)
    render(createElement(DemoTimeline))
    fireEvent.click(testid('forward'))
    expect(screen.queryByTestId('replays-timeline-waiting')).toBeNull()
    act(() => {
      vi.advanceTimersByTime(1100)
    })
    const waiting = testid('waiting')
    expect(waiting.textContent).toBe('Waiting for the game… (seek)')
    const forward = testid('forward')
    expect(forward.getAttribute('aria-busy')).toBe('true')
    expect(forward.getAttribute('aria-describedby')).toBe(waiting.id)
    expect(testid('back').getAttribute('aria-busy')).toBe('true')
    expect(testid('seek').getAttribute('aria-busy')).toBe('true')
    expect(testid('toggle').getAttribute('aria-busy')).toBeNull()
    expect(testid('toggle').getAttribute('aria-describedby')).toBeNull()
  })
})

describe('DemoTimeline cinema and fullscreen', () => {
  it('offers cinema and fullscreen buttons, and exit cinema while in cinema', async () => {
    playbackCinema.mockResolvedValue({ ok: true, value: undefined })
    begin(60_000, 1000)
    render(createElement(DemoTimeline))
    expect(screen.queryByRole('radiogroup')).toBeNull()
    expect(testid('cinema').getAttribute('aria-label')).toBe('Cinema mode')
    expect(testid('fullscreen').getAttribute('aria-label')).toBe('Fullscreen')
    fireEvent.click(testid('cinema'))
    expect(playbackCinema).toHaveBeenCalledWith(true)
    act(() => usePlaybackStore.getState().applyDisplay({ fullscreen: false, cinema: true }))
    expect(testid('cinema').getAttribute('aria-label')).toBe('Exit cinema mode')
    expect(testid('cinema').getAttribute('data-mode')).toBe('cinema')
    fireEvent.click(testid('cinema'))
    await vi.waitFor(() => expect(playbackCinema).toHaveBeenLastCalledWith(false))
    fireEvent.click(testid('fullscreen'))
    await vi.waitFor(() => expect(playbackTimeline).toHaveBeenCalledWith({ kind: 'fullscreen' }))
  })

  it('cinema is disabled with its reason as visible text', () => {
    begin(60_000, 1000)
    render(createElement(DemoTimeline))
    act(() =>
      usePlaybackStore.getState().applyDisplay({
        fullscreen: false,
        cinema: false,
        cinemaAvailability: {
          available: false,
          reason: { key: 'replays.cinema.unavailable.notPrimaryDisplay' },
        },
      }),
    )
    const cinema = testid('cinema')
    expect(cinema.getAttribute('aria-disabled')).toBe('true')
    expect(cinema.getAttribute('aria-describedby')).toBe(testid('cinema-reason').id)
    expect(testid('cinema-reason').textContent).toContain('not on the primary display')
    fireEvent.click(cinema)
    expect(playbackCinema).not.toHaveBeenCalled()
  })
})

describe('DemoTimeline engine without channel', () => {
  it('with controls unavailable every channel control is visible, disabled and described by the visible reason, and Stop stays enabled', () => {
    act(() => {
      usePlaybackStore.getState().beginSession('a.dm2', 60_000, { id: 'd1', archived: false })
      usePlaybackStore.getState().applyPosition(1000, null)
    })
    const demo = {
      id: 'd1',
      archiveEntry: null,
      sidecar: { state: 'ok', values: { comments: [] } },
    }
    render(createElement(DemoTimeline, { demo: demo as unknown as DemoRow, onRowPatched: vi.fn() }))
    act(() =>
      usePlaybackStore.getState().applyDisplay({
        fullscreen: false,
        controlsUnavailable: { key: 'replays.cinema.unavailable.notPrimaryDisplay' },
      }),
    )
    const reason = screen.getByTestId('replays-playback-engine-reason')
    expect(reason.textContent).toContain('not on the primary display')
    for (const id of ['toggle', 'back', 'forward', 'speed', 'seek', 'cinema', 'fullscreen']) {
      expect(testid(id).getAttribute('aria-disabled')).toBe('true')
      expect(testid(id).getAttribute('aria-describedby')).toBe(reason.id)
    }
    expect(testid('volume').getAttribute('aria-describedby')).toBe(reason.id)
    expect(testid('add-comment').getAttribute('aria-disabled')).toBe('true')
    expect(testid('add-comment').getAttribute('aria-describedby')).toBe(reason.id)
    expect((testid('volume') as HTMLInputElement).disabled).toBe(true)
    expect(testid('position').textContent).toBe('--:--')
    expect(screen.queryByTestId('replays-timeline-cinema-reason')).toBeNull()
    fireEvent.click(testid('toggle'))
    expect(playbackTimeline).not.toHaveBeenCalled()
    expect((testid('stop') as HTMLButtonElement).disabled).toBe(false)
  })
})

describe('DemoTimeline integrated playback', () => {
  const begin = (): void =>
    act(() => {
      usePlaybackStore.getState().beginSession('a.dm2', 60_000, {
        id: 'd1',
        archived: false,
        kind: 'integrated',
        installationId: 'i1',
      })
    })

  it('an integrated session reads position and duration from the player and offers every control', () => {
    begin()
    render(createElement(DemoTimeline))
    expect(testid('duration').textContent).toBe('1:00')
    for (const id of ['toggle', 'back', 'forward', 'speed', 'seek']) {
      expect(testid(id).getAttribute('aria-disabled')).not.toBe('true')
    }
    expect((testid('stop') as HTMLButtonElement).disabled).toBe(false)
    expect((testid('volume') as HTMLInputElement).disabled).toBe(false)
  })

  it('after a failed start the toggle is Play and retries instead of pausing', () => {
    begin()
    const retryIntegrated = vi.fn().mockResolvedValue(null)
    act(() =>
      usePlaybackStore.setState({
        integratedPhase: 'failed',
        stageReason: { key: 'replays.integrated.error.engineStartFailed' },
        retryIntegrated,
      }),
    )
    render(createElement(DemoTimeline))
    playerSend.mockClear()

    expect(testid('toggle').getAttribute('aria-label')).toBe('Play')
    expect(testid('toggle').getAttribute('aria-disabled')).not.toBe('true')
    expect(testid('toggle').classList.contains('opacity-45')).toBe(false)
    expect(testid('state').textContent).toBe('')
    expect(testid('back').getAttribute('aria-disabled')).toBe('true')
    expect((testid('stop') as HTMLButtonElement).disabled).toBe(false)

    fireEvent.click(testid('toggle'))

    expect(retryIntegrated).toHaveBeenCalledOnce()
    expect(playerSend).not.toHaveBeenCalled()
  })
})

describe('DemoTimeline finished demo', () => {
  it("a finished demo's toggle reads Play and sends nothing", () => {
    act(() => {
      usePlaybackStore.getState().beginSession('a.dm2', 60_000)
      usePlaybackStore.getState().applyPosition(1000, null)
      usePlaybackStore.getState().applyState('finished')
    })
    render(createElement(DemoTimeline))
    expect(testid('state').textContent).toBe('Finished')
    expect(testid('toggle').getAttribute('aria-label')).toBe('Play')
    expect(testid('toggle').getAttribute('aria-disabled')).toBe('true')
    expect(testid('toggle').classList.contains('opacity-45')).toBe(true)
    fireEvent.click(testid('toggle'))
    expect(playbackTimeline).not.toHaveBeenCalled()
  })

  it("an integrated finished demo's toggle reads Play and sends nothing", () => {
    act(() => {
      usePlaybackStore.getState().beginSession('a.dm2', 60_000, {
        id: 'd1',
        archived: false,
        kind: 'integrated',
        installationId: 'i1',
      })
      usePlaybackStore.setState((state) => ({
        session: state.session && {
          ...state.session,
          playerView: { ...INITIAL_PLAYER_VIEW, paused: false, ended: true },
          view: {
            positionMs: 60_000,
            durationMs: 60_000,
            paused: false,
            ended: true,
            stillCount: 0,
          },
        },
      }))
    })
    render(createElement(DemoTimeline))
    playerSend.mockClear()
    expect(testid('state').textContent).toBe('Finished')
    expect(testid('toggle').getAttribute('aria-label')).toBe('Play')
    expect(testid('toggle').getAttribute('aria-disabled')).toBe('true')
    fireEvent.click(testid('toggle'))
    expect(playerSend).not.toHaveBeenCalled()
  })
})

describe('DemoTimeline frame steps and integrated view', () => {
  const beginKind = (kind: 'engine' | 'integrated'): void =>
    act(() => {
      usePlaybackStore
        .getState()
        .beginSession(
          'a.dm2',
          60_000,
          kind === 'integrated'
            ? { id: 'd1', archived: false, kind, installationId: 'i1' }
            : { id: 'd1', archived: false },
        )
    })
  const setView = (patch: Record<string, unknown>): void =>
    act(() =>
      usePlaybackStore.setState((state) => ({
        session:
          state.session === null
            ? null
            : {
                ...state.session,
                playerView: {
                  ...(state.session.playerView ?? INITIAL_PLAYER_VIEW),
                  ...patch,
                },
              },
      })),
    )

  it('engine mode shows the step buttons disabled with the reason as text', () => {
    beginKind('engine')
    render(createElement(DemoTimeline))
    const reason = testid('step-reason')
    expect(reason.textContent).toBe('Frame steps are only available in integrated mode.')
    for (const id of ['step-back', 'step-forward']) {
      expect(testid(id).getAttribute('aria-disabled')).toBe('true')
      expect(testid(id).getAttribute('aria-describedby')).toBe(reason.id)
    }
    expect(playbackTimeline).not.toHaveBeenCalled()
  })

  it('stop is the control directly after play/pause in engine and integrated mode', () => {
    for (const kind of ['engine', 'integrated'] as const) {
      beginKind(kind)
      const { unmount } = render(createElement(DemoTimeline))
      expect(testid('toggle').nextElementSibling).toBe(testid('stop'))
      unmount()
    }
  })

  it('the step keys step a frame from the page, never from the speed select', () => {
    beginKind('integrated')
    setView({ paused: true, positionMs: 5000 })
    const step = vi.fn().mockResolvedValue(null)
    act(() => usePlaybackStore.setState({ step }))
    render(createElement(DemoTimeline))
    fireEvent.keyDown(document.body, { key: '.' })
    expect(step).toHaveBeenLastCalledWith(1)
    fireEvent.keyDown(document.body, { key: ',' })
    expect(step).toHaveBeenLastCalledWith(-1)
    step.mockClear()
    fireEvent.keyDown(testid('speed'), { key: '.' })
    expect(step).not.toHaveBeenCalled()
    fireEvent.keyDown(testid('seek'), { key: '.' })
    expect(step).toHaveBeenLastCalledWith(1)
    step.mockClear()
    fireEvent.click(testid('step-forward'))
    expect(step).toHaveBeenLastCalledWith(1)
  })

  it('the step buttons stay inert while an integrated demo plays', () => {
    beginKind('integrated')
    setView({ paused: false })
    const step = vi.fn().mockResolvedValue(null)
    act(() => usePlaybackStore.setState({ step }))
    render(createElement(DemoTimeline))
    expect(testid('step-forward').getAttribute('aria-disabled')).toBe('true')
    expect(screen.queryByTestId('replays-timeline-step-reason')).toBeNull()
    fireEvent.click(testid('step-forward'))
    fireEvent.keyDown(document.body, { key: '.' })
    expect(step).not.toHaveBeenCalled()
  })

  it('integrated mode shows the engine position instead of a dash', () => {
    beginKind('integrated')
    setView({ positionMs: 65_000 })
    render(createElement(DemoTimeline))
    expect(testid('position').textContent).toBe('1:05')
    expect(testid('duration').textContent).toBe('1:00')
  })

  it('integrated mode enables cinema and fullscreen with no reason line', () => {
    beginKind('integrated')
    render(createElement(DemoTimeline))
    expect(screen.queryByTestId('replays-timeline-view-reason')).toBeNull()
    for (const id of ['cinema', 'fullscreen']) {
      expect(testid(id).getAttribute('aria-disabled')).toBeNull()
      expect(testid(id).getAttribute('aria-describedby')).toBeNull()
    }
  })

  it('a paused integrated fullscreen does not send togglePause', async () => {
    beginKind('integrated')
    setView({ paused: true, positionMs: 5000 })
    playerSend.mockClear()
    setWindowFullScreen.mockClear()
    render(createElement(DemoTimeline))
    await act(async () => {
      fireEvent.click(testid('fullscreen'))
    })
    expect(setWindowFullScreen).toHaveBeenCalledWith(true)
    expect(playerSend).not.toHaveBeenCalledWith({ kind: 'togglePause' })
  })

  describe('switching the watched player', () => {
    // Client order is 1, 3, 5; alice (1) is watched and the inert player never reports a change.
    const roster = [
      { clientNum: 5, name: 'carol' },
      { clientNum: 1, name: 'alice' },
      { clientNum: 3, name: 'bob' },
    ]
    const watchAlice = (): void => {
      beginKind('integrated')
      setView({ players: roster, pov: roster[1] })
      playerSend.mockClear()
    }
    const press = async (target: Element, key: string): Promise<void> => {
      await act(async () => {
        fireEvent.keyDown(target, { key })
      })
    }

    it('the next player button watches the next player in client order', async () => {
      watchAlice()
      render(createElement(DemoTimeline))
      await act(async () => {
        fireEvent.click(testid('pov-next'))
      })
      expect(playerSend.mock.calls).toEqual([[{ kind: 'setPov', clientNum: 3 }]])
      await act(async () => {
        fireEvent.click(testid('pov-previous'))
      })
      expect(playerSend).toHaveBeenLastCalledWith({ kind: 'setPov', clientNum: 5 })
    })

    it('the next and previous player keys on the page switch the watched player', async () => {
      watchAlice()
      render(createElement(DemoTimeline))
      await press(document.body, '2')
      expect(playerSend).toHaveBeenLastCalledWith({ kind: 'setPov', clientNum: 3 })
      await press(document.body, '1')
      expect(playerSend).toHaveBeenLastCalledWith({ kind: 'setPov', clientNum: 5 })
      expect(playerSend).toHaveBeenCalledTimes(2)
    })

    it('a player key typed into a text field switches no player', async () => {
      watchAlice()
      render(createElement(DemoTimeline))
      const field = document.body.appendChild(document.createElement('input'))
      field.focus()
      expect(document.activeElement).toBe(field)
      await press(field, '2')
      await press(field, '1')
      expect(playerSend).not.toHaveBeenCalled()
      await press(document.body, '2')
      expect(playerSend).toHaveBeenCalledTimes(1)
      field.remove()
    })

    // jsdom does not implement `isContentEditable`; a browser reports it for an editing host.
    it.each([
      ['a select', () => document.createElement('select')],
      [
        'an editable element',
        () => {
          const editable = document.createElement('div')
          editable.setAttribute('contenteditable', 'true')
          Object.defineProperty(editable, 'isContentEditable', { value: true })
          return editable
        },
      ],
      [
        'a dialog',
        () => {
          const dialog = document.createElement('div')
          dialog.setAttribute('role', 'dialog')
          dialog.appendChild(document.createElement('button'))
          return dialog
        },
      ],
    ])('a player key typed into %s switches no player', async (_name, build) => {
      watchAlice()
      render(createElement(DemoTimeline))
      const host = document.body.appendChild(build())
      const target = host.firstElementChild ?? host
      await press(target, '2')
      await press(target, '1')
      expect(playerSend).not.toHaveBeenCalled()
      expect(usePlaybackStore.getState().session?.playerView?.pov?.clientNum).toBe(1)
      host.remove()
    })

    it('without players to watch the buttons say why and no key switches', async () => {
      beginKind('integrated')
      playerSend.mockClear()
      render(createElement(DemoTimeline))
      for (const id of ['pov-previous', 'pov-next']) {
        expect(testid(id).getAttribute('aria-disabled')).toBe('true')
        expect(testid(id).getAttribute('aria-describedby')).toBe(testid('pov-reason').id)
        await act(async () => {
          fireEvent.click(testid(id))
        })
      }
      await press(document.body, '2')
      expect(playerSend).not.toHaveBeenCalled()
    })

    it('the key hint names the player keys while switching is available', () => {
      watchAlice()
      const { unmount } = render(createElement(DemoTimeline))
      expect(testid('pov-keys').textContent).toBe('Switch player: 1 previous · 2 next')
      act(() =>
        useDemoShortcutsStore.setState({
          map: { ...DEFAULT_DEMO_SHORTCUTS, previousPlayer: 'Q', nextPlayer: 'E' },
        }),
      )
      expect(testid('pov-keys').textContent).toBe('Switch player: Q previous · E next')
      act(() => useDemoShortcutsStore.setState({ map: DEFAULT_DEMO_SHORTCUTS }))
      unmount()
      beginKind('integrated')
      render(createElement(DemoTimeline))
      expect(screen.queryByTestId('replays-timeline-pov-keys')).toBeNull()
    })
  })
})

describe('DemoTimeline comments', () => {
  const DEMO_ID = 'd1'
  const commentEdit = vi.fn()
  const onRowPatched = vi.fn()

  function demoRow(comments: SidecarComment[]): DemoRow {
    return {
      id: DEMO_ID,
      archiveEntry: null,
      sidecar: { state: 'ok', values: { comments } },
    } as unknown as DemoRow
  }

  function playDemo(comments: SidecarComment[], positionMs = 65_000): void {
    useDemoEditorStore.setState({ commentEdit } as never)
    commentEdit.mockResolvedValue({ status: 'saved' })
    act(() => {
      usePlaybackStore.getState().beginSession('a.dm2', 125_000, { id: DEMO_ID, archived: false })
      usePlaybackStore.getState().applyPosition(positionMs, null, false)
    })
    render(createElement(DemoTimeline, { demo: demoRow(comments), onRowPatched }))
  }

  /** The engine's own position report, delivered to the player the way main pushes it. */
  function engineReports(positionMs: number, paused: boolean): void {
    act(() => {
      for (const listener of [...positionListeners]) {
        listener({ positionMs, durationMs: 125_000, paused })
      }
    })
  }

  afterEach(() => {
    commentEdit.mockReset()
  })

  it('add comment while playing pauses first and pins the clicked position', async () => {
    playDemo([])
    engineReports(65_000, false)
    const clickedMs = Number(testid('seek').getAttribute('data-position-ms'))

    await act(async () => {
      fireEvent.click(testid('add-comment'))
    })
    expect(playbackTimeline).toHaveBeenCalledTimes(1)
    expect(playbackTimeline).toHaveBeenCalledWith({ kind: 'togglePause' })
    // The pause lands later and further on; the comment stays where the click was.
    act(() => usePlaybackStore.getState().applyPosition(70_000, null, true))

    expect((testid('comment-time') as HTMLInputElement).value).toBe('1:05')
    const field = testid('comment-field') as HTMLInputElement
    expect(field.maxLength).toBe(500)
    fireEvent.change(field, { target: { value: 'flag grab' } })
    await act(async () => {
      fireEvent.keyDown(field, { key: 'Enter' })
    })

    expect(commentEdit).toHaveBeenCalledTimes(1)
    const [id, op, patcher] = commentEdit.mock.calls[0]!
    expect(id).toBe(DEMO_ID)
    expect(patcher).toBe(onRowPatched)
    expect(op).toMatchObject({ kind: 'add', text: 'flag grab' })
    expect(op.atMs).toBeGreaterThanOrEqual(clickedMs)
    expect(op.atMs).toBeLessThan(66_000)
    expect(screen.queryByTestId('replays-timeline-comment-field')).toBeNull()
  })

  it('add comment on a demo the engine reports paused sends nothing and opens the field at the paused time', async () => {
    playDemo([])
    engineReports(65_000, true)
    // Resumed from the strip, then paused again in the engine's own window before the resume was read back.
    fireEvent.click(testid('toggle'))
    engineReports(65_000, true)
    expect(testid('toggle').getAttribute('aria-label')).toBe('Pause')

    await act(async () => {
      fireEvent.click(testid('add-comment'))
    })

    expect(playbackTimeline.mock.calls.map(([action]) => action)).toEqual([{ kind: 'togglePause' }])
    expect((testid('comment-time') as HTMLInputElement).value).toBe('1:05')
  })

  it('a time typed into the new-comment field is what gets saved', async () => {
    playDemo([])
    engineReports(65_000, true)
    await act(async () => {
      fireEvent.click(testid('add-comment'))
    })

    fireEvent.change(testid('comment-time'), { target: { value: '0:05' } })
    fireEvent.change(testid('comment-field'), { target: { value: 'rush' } })
    await act(async () => {
      fireEvent.keyDown(testid('comment-time'), { key: 'Enter' })
    })

    expect(commentEdit).toHaveBeenCalledTimes(1)
    expect(commentEdit.mock.calls[0]![1]).toEqual({ kind: 'add', atMs: 5000, text: 'rush' })
    expect(playbackTimeline).not.toHaveBeenCalled()
  })

  it('an unreadable time in the new-comment field is refused and nothing is saved', async () => {
    playDemo([])
    engineReports(65_000, true)
    await act(async () => {
      fireEvent.click(testid('add-comment'))
    })

    fireEvent.change(testid('comment-time'), { target: { value: 'abc' } })
    fireEvent.change(testid('comment-field'), { target: { value: 'rush' } })
    await act(async () => {
      fireEvent.keyDown(testid('comment-field'), { key: 'Enter' })
    })

    expect(testid('comment-error').textContent).toBe('Type the time as m:ss, for example 1:05.')
    expect(commentEdit).not.toHaveBeenCalled()
    fireEvent.change(testid('comment-time'), { target: { value: '0:05' } })
    expect(screen.queryByTestId('replays-timeline-comment-error')).toBeNull()
  })

  it("a time past the demo's length in the new-comment field is refused and nothing is saved", async () => {
    playDemo([])
    engineReports(65_000, true)
    await act(async () => {
      fireEvent.click(testid('add-comment'))
    })

    fireEvent.change(testid('comment-time'), { target: { value: '9:00' } })
    fireEvent.change(testid('comment-field'), { target: { value: 'rush' } })
    await act(async () => {
      fireEvent.keyDown(testid('comment-field'), { key: 'Enter' })
    })

    expect(testid('comment-error').textContent).toBe('That time lies outside the demo.')
    expect(commentEdit).not.toHaveBeenCalled()
  })

  it('a refused pause opens no comment field', async () => {
    playbackTimeline.mockResolvedValue({ ok: false, error: { key: 'replays.timeline.error' } })
    playDemo([])

    await act(async () => {
      fireEvent.click(testid('add-comment'))
    })

    expect(screen.queryByTestId('replays-timeline-comment-field')).toBeNull()
    expect(testid('error')).toBeTruthy()
  })

  it('Escape closes the field without saving', async () => {
    playDemo([])
    engineReports(65_000, true)
    await act(async () => {
      fireEvent.click(testid('add-comment'))
    })
    expect(playbackTimeline).not.toHaveBeenCalled()

    fireEvent.keyDown(testid('comment-field'), { key: 'Escape' })

    expect(screen.queryByTestId('replays-timeline-comment-field')).toBeNull()
    expect(commentEdit).not.toHaveBeenCalled()
  })

  it('each comment is a mark beside the slider that shows its text and seeks to its time', () => {
    playDemo([{ atMs: 62_900, text: 'flag grab' }])

    const mark = testid('comment-mark')
    expect(testid('seek').contains(mark)).toBe(false)
    expect(mark.style.left).toBe(`${(62_900 / 125_000) * 100}%`)
    expect(mark.getAttribute('aria-label')).toBe('Comment at 1:02: flag grab')
    expect(mark.getAttribute('data-at-ms')).toBe('62900')

    fireEvent.mouseEnter(mark)
    expect(testid('comment-bubble').textContent).toContain('flag grab')
    fireEvent.mouseLeave(mark)
    expect(screen.queryByTestId('replays-timeline-comment-bubble')).toBeNull()
    fireEvent.focus(mark)
    expect(testid('comment-bubble').textContent).toContain('flag grab')

    fireEvent.click(mark)
    expect(playbackTimeline).toHaveBeenCalledTimes(1)
    expect(playbackTimeline).toHaveBeenCalledWith({ kind: 'seekTo', seconds: 62 })
  })

  it('at 200 comments Add comment is disabled and says why', () => {
    playDemo(Array.from({ length: 200 }, (_, i) => ({ atMs: i * 100, text: `c${i}` })))

    expect(testid('add-comment').getAttribute('aria-disabled')).toBe('true')
    expect(testid('comment-reason').textContent).toBe('A demo holds at most 200 comments.')
  })

  it("a zip demo's Add comment is disabled, focusable and says why", async () => {
    useDemoEditorStore.setState({ commentEdit } as never)
    act(() => {
      usePlaybackStore.getState().beginSession('a.dm2', 125_000, { id: DEMO_ID, archived: true })
    })
    render(createElement(DemoTimeline, { demo: demoRow([]), onRowPatched }))

    const add = testid('add-comment') as HTMLButtonElement
    expect(add.getAttribute('aria-disabled')).toBe('true')
    expect(add.disabled).toBe(false)
    expect(add.getAttribute('aria-describedby')).toBe(testid('comment-reason').id)
    expect(testid('comment-reason').textContent).toContain('zip')
    await act(async () => {
      fireEvent.click(add)
    })
    expect(screen.queryByTestId('replays-timeline-comment-field')).toBeNull()
    expect(playbackTimeline).not.toHaveBeenCalled()
  })

  it('fullscreen shows no marks and disables Add comment', () => {
    playDemo([{ atMs: 10_000, text: 'x' }])
    act(() => usePlaybackStore.getState().applyDisplay({ fullscreen: true }))

    expect(screen.queryByTestId('replays-timeline-comment-mark')).toBeNull()
    expect((testid('add-comment') as HTMLButtonElement).disabled).toBe(true)
  })

  it("each control's tooltip names its current key", async () => {
    playDemo([])
    const title = (id: string): string | null => testid(id).getAttribute('title')
    expect(title('toggle')).toBe('Pause (Space)')
    expect(title('back')).toBe('Back 5 seconds (←)')
    expect(title('forward')).toBe('Forward 5 seconds (→)')
    expect(title('step-back')).toBe('Step back one frame (,)')
    expect(title('step-forward')).toBe('Step forward one frame (.)')
    expect(title('cinema')).toBe('Cinema mode (C)')
    expect(title('fullscreen')).toBe('Fullscreen (F)')
    expect(title('volume-toggle')).toBe('Mute (M)')
    expect(title('add-comment')).toBe('Add comment (N)')
    expect(title('pov-previous')).toBe('Previous player (1)')
    expect(title('pov-next')).toBe('Next player (2)')
    expect(title('volume')).toBe('Game volume (↓ / ↑)')
    expect(testid('volume').getAttribute('aria-keyshortcuts')).toBe('ArrowDown ArrowUp')
    expect(testid('cinema').getAttribute('aria-keyshortcuts')).toBe('C')

    const realSetCinema = usePlaybackStore.getState().setCinema
    const setCinema = vi.fn().mockResolvedValue(null)
    act(() => {
      usePlaybackStore.setState({ setCinema })
      useDemoShortcutsStore.setState({ map: { ...DEFAULT_DEMO_SHORTCUTS, cinema: 'V' } })
    })
    try {
      expect(title('cinema')).toBe('Cinema mode (V)')
      await act(async () => {
        fireEvent.keyDown(document.body, { key: 'c' })
      })
      expect(setCinema).not.toHaveBeenCalled()
      await act(async () => {
        fireEvent.keyDown(document.body, { key: 'v' })
      })
      expect(setCinema).toHaveBeenCalledWith(true)
    } finally {
      act(() => {
        usePlaybackStore.setState({ setCinema: realSetCinema })
        useDemoShortcutsStore.setState({ map: DEFAULT_DEMO_SHORTCUTS })
      })
    }
  })

  it('one key press acts once in cinema', async () => {
    act(() => {
      usePlaybackStore.getState().beginSession('a.dm2', 125_000, {
        id: DEMO_ID,
        archived: false,
        kind: 'integrated',
        installationId: 'i1',
      })
    })
    await act(async () => {
      await usePlaybackStore.getState().setCinema(true)
    })
    playerSend.mockClear()
    render(createElement(DemoTimeline, { demo: demoRow([]), onRowPatched }))
    render(createElement(CinemaOverlay, { demo: demoRow([]), onRowPatched }))
    await act(async () => {
      fireEvent.keyDown(document.body, { key: ' ' })
    })
    expect(playerSend.mock.calls).toEqual([[{ kind: 'togglePause' }]])
  })

  it('offers no comments for a session without its demo row', () => {
    begin(125_000, 1000)
    render(createElement(DemoTimeline))

    expect(screen.queryByTestId('replays-timeline-add-comment')).toBeNull()
  })
})
