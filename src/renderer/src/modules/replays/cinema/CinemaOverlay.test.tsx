// @vitest-environment jsdom
import { createElement } from 'react'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { INITIAL_PLAYER_VIEW } from '@shared/replays/player-api'
import { mockClient } from '../../../test-support/mock-client'
import { DEFAULT_HUD_OPTIONS } from '@shared/replays/hud-options'
import { initI18n } from '../../../i18n'

vi.hoisted(() => {
  ;(globalThis as unknown as { q2: unknown }).q2 = { invoke: vi.fn(), on: vi.fn(() => () => {}) }
})

const playbackTimeline = vi.fn()
const playbackCinema = vi.fn()
vi.mock('../client', (importOriginal) =>
  mockClient<typeof import('../client')>(importOriginal, {
    playbackTimeline: (...args: unknown[]) => playbackTimeline(...args),
    playbackStop: vi.fn(),
    playbackCinema: (...args: unknown[]) => playbackCinema(...args),
    playbackDisplayRead: () => new Promise(() => {}),
    onPlaybackPosition: () => () => {},
    onPlaybackState: () => () => {},
    onPlaybackDisplay: () => () => {},
    readHudOptions: async () => ({ ok: true as const, value: DEFAULT_HUD_OPTIONS }),
  }),
)

let CinemaOverlay: typeof import('./CinemaOverlay').CinemaOverlay
let usePlaybackStore: typeof import('../playback-store').usePlaybackStore

beforeAll(async () => {
  await initI18n('en')
  ;({ CinemaOverlay } = await import('./CinemaOverlay'))
  ;({ usePlaybackStore } = await import('../playback-store'))
})

beforeEach(() => {
  playbackTimeline.mockResolvedValue({ ok: true, value: undefined })
  playbackCinema.mockResolvedValue({ ok: true, value: undefined })
  act(() => {
    usePlaybackStore.getState().beginSession('a.dm2', 100_000)
    usePlaybackStore.getState().applyPosition(10_000, null, false)
  })
})

afterEach(() => {
  cleanup()
  usePlaybackStore.getState().endSession()
  playbackTimeline.mockReset()
  playbackCinema.mockReset()
  vi.useRealTimers()
})

const beginIntegrated = (patch: Record<string, unknown> = {}): void =>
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
        playerView: { ...(state.session.playerView ?? INITIAL_PLAYER_VIEW), ...patch },
      },
    }))
  })

const sent = (): unknown[] => playbackTimeline.mock.calls.map((c) => c[0])

describe('CinemaOverlay', () => {
  it("the speed select uses the kit's transport size", () => {
    render(createElement(CinemaOverlay))
    const heights = screen
      .getByTestId('cinema-speed')
      .className.split(/\s+/)
      .filter((c) => /^h-/.test(c))
    expect(heights).toEqual(['h-11'])
  })

  it('each control sends its timeline action', () => {
    render(createElement(CinemaOverlay))
    fireEvent.click(screen.getByTestId('cinema-fullscreen'))
    fireEvent.click(screen.getByTestId('cinema-toggle'))
    fireEvent.click(screen.getByTestId('cinema-back'))
    fireEvent.click(screen.getByTestId('cinema-forward'))
    fireEvent.click(screen.getByTestId('cinema-back60'))
    fireEvent.click(screen.getByTestId('cinema-forward60'))
    fireEvent.change(screen.getByTestId('cinema-speed'), { target: { value: '2' } })
    const seek = screen.getByTestId('cinema-seek')
    seek.getBoundingClientRect = () => ({
      left: 0,
      width: 200,
      top: 0,
      height: 20,
      right: 200,
      bottom: 20,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    })
    fireEvent.click(seek, { clientX: 100 })
    expect(sent()).toEqual([
      { kind: 'fullscreen' },
      { kind: 'togglePause' },
      { kind: 'jump', deltaS: -10 },
      { kind: 'jump', deltaS: 10 },
      { kind: 'jump', deltaS: -60 },
      { kind: 'jump', deltaS: 60 },
      { kind: 'speed', value: 2 },
      { kind: 'seekTo', seconds: 50 },
    ])
    fireEvent.click(screen.getByTestId('cinema-leave'))
    expect(playbackCinema).toHaveBeenCalledWith(false)
  })

  it('keys go through the cinema key map and any key shows the controls', () => {
    render(createElement(CinemaOverlay))
    const root = screen.getByTestId('cinema-root')
    fireEvent.keyDown(root, { key: ' ', code: 'Space' })
    fireEvent.keyDown(root, { key: 'ArrowRight', code: 'ArrowRight', shiftKey: true })
    fireEvent.keyDown(root, { key: 'q', code: 'KeyQ' })
    expect(sent()).toEqual([{ kind: 'togglePause' }, { kind: 'jump', deltaS: 60 }])
    fireEvent.keyDown(root, { key: 'Escape', code: 'Escape' })
    expect(playbackCinema).toHaveBeenCalledWith(false)
  })

  it('the cinema toggle reads Play when paused or finished and Pause while playing', () => {
    beginIntegrated({ paused: false })
    render(createElement(CinemaOverlay))
    const toggle = screen.getByTestId('cinema-toggle')
    const label = (): string | null => toggle.getAttribute('aria-label')
    expect(label()).toBe('Pause')
    expect(toggle.getAttribute('aria-disabled')).not.toBe('true')

    act(() =>
      usePlaybackStore.setState((s) => ({
        session: s.session && {
          ...s.session,
          playerView: { ...s.session.playerView!, paused: true },
        },
      })),
    )
    expect(label()).toBe('Play')

    act(() =>
      usePlaybackStore.setState((s) => ({
        session: s.session && {
          ...s.session,
          playerView: { ...s.session.playerView!, paused: false, ended: true },
          view: {
            positionMs: 60_000,
            durationMs: 60_000,
            paused: false,
            ended: true,
            stillCount: 0,
          },
        },
      })),
    )
    expect(label()).toBe('Play')
    expect(toggle.getAttribute('aria-disabled')).toBe('true')
  })

  it('a finished engine demo shows Play in the cinema toggle and sends nothing', () => {
    render(createElement(CinemaOverlay))
    const toggle = screen.getByTestId('cinema-toggle')
    expect(toggle.getAttribute('aria-label')).toBe('Pause')
    expect(toggle.classList.contains('opacity-45')).toBe(false)
    act(() => usePlaybackStore.getState().applyState('finished'))
    expect(toggle.getAttribute('aria-label')).toBe('Play')
    expect(toggle.getAttribute('aria-disabled')).toBe('true')
    expect(toggle.classList.contains('opacity-45')).toBe(true)
    const root = screen.getByTestId('cinema-root')
    fireEvent.click(toggle)
    fireEvent.keyDown(root, { key: ' ', code: 'Space' })
    fireEvent.keyDown(root, { key: 'k', code: 'KeyK' })
    expect(sent()).toEqual([])
  })

  it('a click on the picture only shows the controls', () => {
    vi.useFakeTimers()
    render(createElement(CinemaOverlay))
    const root = screen.getByTestId('cinema-root')
    act(() => void vi.advanceTimersByTime(3500))
    expect(root.getAttribute('data-controls')).toBe('hidden')
    fireEvent.click(root)
    expect(root.getAttribute('data-controls')).toBe('visible')
    act(() => void vi.advanceTimersByTime(3500))
    expect(root.getAttribute('data-controls')).toBe('hidden')
    fireEvent.doubleClick(root)
    expect(root.getAttribute('data-controls')).toBe('visible')
    expect(playbackTimeline).not.toHaveBeenCalled()
    expect(playbackCinema).not.toHaveBeenCalled()
  })

  describe('integrated session', () => {
    const spies = (): {
      fullscreen: ReturnType<typeof vi.fn>
      cinema: ReturnType<typeof vi.fn>
    } => {
      const fullscreen = vi.fn().mockResolvedValue(null)
      const cinema = vi.fn().mockResolvedValue(null)
      act(() => usePlaybackStore.setState({ setWindowFullscreen: fullscreen, setCinema: cinema }))
      return { fullscreen, cinema }
    }

    it("an integrated overlay shows the player's position and pause", () => {
      beginIntegrated({ positionMs: 42_000, paused: true })
      render(createElement(CinemaOverlay))
      expect(screen.getByTestId('cinema-position').textContent).toBe('0:42')
      expect(screen.getByTestId('cinema-toggle').getAttribute('aria-label')).toBe('Play')
      expect(screen.getByTestId('cinema-root').getAttribute('data-mode')).toBe('preview')
    })

    it('F11 and a double-click on the picture toggle fullscreen in an integrated session', () => {
      beginIntegrated()
      const { fullscreen } = spies()
      render(createElement(CinemaOverlay))
      const root = screen.getByTestId('cinema-root')
      expect(fireEvent.keyDown(root, { key: 'F11' })).toBe(false)
      fireEvent.keyDown(root, { key: 'f', code: 'KeyF' })
      fireEvent.doubleClick(root)
      expect(fullscreen).toHaveBeenCalledTimes(3)
      expect(fullscreen.mock.calls.every((c) => c[0] === true)).toBe(true)
      expect(playbackTimeline).not.toHaveBeenCalled()
    })

    it('Escape leaves fullscreen first, then cinema', () => {
      beginIntegrated()
      const { fullscreen, cinema } = spies()
      act(() =>
        usePlaybackStore.setState((s) => ({
          session: s.session && { ...s.session, mode: 'fullscreen' },
        })),
      )
      render(createElement(CinemaOverlay))
      const root = screen.getByTestId('cinema-root')
      fireEvent.keyDown(root, { key: 'Escape', code: 'Escape' })
      expect(fullscreen).toHaveBeenCalledWith(false)
      expect(cinema).not.toHaveBeenCalled()
      act(() =>
        usePlaybackStore.setState((s) => ({
          session: s.session && { ...s.session, mode: 'cinema' },
        })),
      )
      fireEvent.keyDown(root, { key: 'Escape', code: 'Escape' })
      expect(cinema).toHaveBeenCalledWith(false)
    })

    it('a double-click on the controls does not toggle fullscreen', () => {
      beginIntegrated()
      const { fullscreen } = spies()
      render(createElement(CinemaOverlay))
      fireEvent.doubleClick(screen.getByTestId('cinema-toggle'))
      expect(fullscreen).not.toHaveBeenCalled()
    })
  })
})
