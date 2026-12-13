// @vitest-environment jsdom
import { createElement } from 'react'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DemoRow } from '@shared/modules/replays'
import { CINEMA_IDLE_MS } from '@shared/replays/cinema'
import { INITIAL_PLAYER_VIEW } from '@shared/replays/player-api'
import { makeDemoRow } from '../../../../../test-support/fixtures'
import { mockClient } from '../../../test-support/mock-client'
import { DEFAULT_HUD_OPTIONS } from '@shared/replays/hud-options'
import { DEFAULT_DEMO_SHORTCUTS } from '@shared/replays/demo-shortcuts'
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
    setWindowFullScreen: async () => {},
    playbackDisplayRead: () => new Promise(() => {}),
    onPlaybackPosition: () => () => {},
    onPlaybackState: () => () => {},
    onPlaybackDisplay: () => () => {},
    readHudOptions: async () => ({ ok: true as const, value: DEFAULT_HUD_OPTIONS }),
    readDemoShortcuts: async () => ({ ok: true as const, value: DEFAULT_DEMO_SHORTCUTS }),
  }),
)

let CinemaOverlay: typeof import('./CinemaOverlay').CinemaOverlay
let usePlaybackStore: typeof import('../playback-store').usePlaybackStore
type PlaybackActions = Pick<
  ReturnType<typeof usePlaybackStore.getState>,
  'pause' | 'setCinema' | 'setWindowFullscreen' | 'stepPov'
>
let realActions: PlaybackActions

beforeAll(async () => {
  await initI18n('en')
  ;({ CinemaOverlay } = await import('./CinemaOverlay'))
  ;({ usePlaybackStore } = await import('../playback-store'))
  const { pause, setCinema, setWindowFullscreen, stepPov } = usePlaybackStore.getState()
  realActions = { pause, setCinema, setWindowFullscreen, stepPov }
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
  // A test that stubs an action must not leave the stub to the next one.
  usePlaybackStore.setState(realActions)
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
      { kind: 'jump', deltaS: -5 },
      { kind: 'jump', deltaS: 5 },
      { kind: 'jump', deltaS: -60 },
      { kind: 'jump', deltaS: 60 },
      { kind: 'speed', value: 2 },
      { kind: 'seekTo', seconds: 50 },
    ])
    fireEvent.click(screen.getByTestId('cinema-leave'))
    expect(playbackCinema).toHaveBeenCalledWith(false)
  })

  it('keys go through the demo shortcut map and any key shows the controls', () => {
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

    const enterFullscreen = (): void =>
      act(() =>
        usePlaybackStore.setState((s) => ({
          session: s.session && { ...s.session, mode: 'fullscreen' },
        })),
      )

    it('cinema offers no way into fullscreen: no button, F11 prevented, F and a double-click change nothing', () => {
      beginIntegrated()
      const { fullscreen, cinema } = spies()
      render(createElement(CinemaOverlay))
      const root = screen.getByTestId('cinema-root')
      expect(screen.queryByRole('button', { name: /fullscreen/i })).toBeNull()
      expect(fireEvent.keyDown(root, { key: 'F11' })).toBe(false)
      fireEvent.keyDown(root, { key: 'f', code: 'KeyF' })
      fireEvent.doubleClick(root)
      expect(fullscreen).not.toHaveBeenCalled()
      expect(cinema).not.toHaveBeenCalled()
      expect(playbackTimeline).not.toHaveBeenCalled()
      expect(root.getAttribute('data-mode')).toBe('preview')
    })

    it('the fullscreen key exits fullscreen to the normal view and does nothing in cinema', async () => {
      beginIntegrated()
      act(() =>
        usePlaybackStore.setState((s) => ({
          session: s.session && { ...s.session, mode: 'cinema' },
        })),
      )
      const fullscreen = vi.fn().mockResolvedValue(null)
      act(() => usePlaybackStore.setState({ setWindowFullscreen: fullscreen }))
      render(createElement(CinemaOverlay, { demo: null }))
      const root = screen.getByTestId('cinema-root')
      await act(async () => {
        fireEvent.keyDown(document.body, { key: 'f' })
      })
      expect(fullscreen).not.toHaveBeenCalled()
      expect(root.getAttribute('data-mode')).toBe('cinema')
      expect(screen.getByTestId('cinema-leave').getAttribute('title')).toBe('Exit cinema mode (C)')

      enterFullscreen()
      expect(screen.getByTestId('cinema-fullscreen').getAttribute('title')).toBe(
        'Exit fullscreen (F)',
      )
      await act(async () => {
        fireEvent.keyDown(document.body, { key: 'f' })
      })
      expect(fullscreen).toHaveBeenCalledWith(false)
      expect(root.getAttribute('data-mode')).toBe('preview')
    })

    it('fullscreen shows Exit fullscreen and no Exit cinema mode button', () => {
      beginIntegrated()
      enterFullscreen()
      render(createElement(CinemaOverlay))
      expect(screen.getByRole('button', { name: 'Exit fullscreen' })).toBeTruthy()
      expect(screen.queryByRole('button', { name: 'Exit cinema mode' })).toBeNull()
    })

    it('in fullscreen, Exit fullscreen, F11, F and a double-click on the picture leave to the Demos view', () => {
      beginIntegrated()
      const { fullscreen, cinema } = spies()
      enterFullscreen()
      render(createElement(CinemaOverlay))
      const root = screen.getByTestId('cinema-root')
      fireEvent.click(screen.getByRole('button', { name: 'Exit fullscreen' }))
      expect(cinema).toHaveBeenCalledTimes(1)
      expect(fireEvent.keyDown(root, { key: 'F11' })).toBe(false)
      expect(cinema).toHaveBeenCalledTimes(2)
      fireEvent.keyDown(root, { key: 'f', code: 'KeyF' })
      expect(cinema).toHaveBeenCalledTimes(3)
      fireEvent.doubleClick(root)
      expect(cinema).toHaveBeenCalledTimes(4)
      expect(cinema.mock.calls.every((c) => c[0] === false)).toBe(true)
      expect(fullscreen).not.toHaveBeenCalled()
    })

    it('Escape in fullscreen leaves fullscreen and cinema at once', () => {
      beginIntegrated()
      const { fullscreen, cinema } = spies()
      enterFullscreen()
      render(createElement(CinemaOverlay))
      fireEvent.keyDown(screen.getByTestId('cinema-root'), { key: 'Escape', code: 'Escape' })
      expect(cinema).toHaveBeenCalledTimes(1)
      expect(cinema).toHaveBeenCalledWith(false)
      expect(fullscreen).not.toHaveBeenCalled()
    })

    it('a double-click on the controls does not leave fullscreen', () => {
      beginIntegrated()
      const { fullscreen, cinema } = spies()
      enterFullscreen()
      render(createElement(CinemaOverlay))
      fireEvent.doubleClick(screen.getByTestId('cinema-controls'))
      fireEvent.doubleClick(screen.getByTestId('cinema-toggle'))
      expect(cinema).not.toHaveBeenCalled()
      expect(fullscreen).not.toHaveBeenCalled()
    })

    describe('player controls', () => {
      const roster = [
        { clientNum: 1, name: 'alice' },
        { clientNum: 3, name: 'bob' },
      ]
      const withPlayers = (mode: 'cinema' | 'fullscreen' = 'cinema'): void => {
        beginIntegrated({ players: roster, pov: roster[0] })
        act(() =>
          usePlaybackStore.setState((s) => ({ session: s.session && { ...s.session, mode } })),
        )
      }
      const stubStepPov = (result: unknown = null): ReturnType<typeof vi.fn> => {
        const stepPov = vi.fn().mockResolvedValue(result)
        act(() => usePlaybackStore.setState({ stepPov }))
        return stepPov
      }

      it('an MVD2 cinema bar shows previous, the player picker and next', () => {
        withPlayers()
        render(createElement(CinemaOverlay))
        const bar = within(screen.getByTestId('cinema-controls'))
        expect(bar.getByTestId('cinema-pov-previous')).toBeTruthy()
        expect(bar.getByTestId('cinema-pov')).toBeTruthy()
        expect(bar.getByTestId('cinema-pov-next')).toBeTruthy()
      })

      it('the cinema next button watches the next player', async () => {
        withPlayers()
        const stepPov = stubStepPov()
        render(createElement(CinemaOverlay))
        await act(async () => {
          fireEvent.click(screen.getByTestId('cinema-pov-next'))
        })
        await act(async () => {
          fireEvent.click(screen.getByTestId('cinema-pov-previous'))
        })
        expect(stepPov.mock.calls).toEqual([[1], [-1]])
      })

      it('the fullscreen bar shows the player controls too', () => {
        withPlayers('fullscreen')
        render(createElement(CinemaOverlay))
        expect(screen.getByTestId('cinema-root').getAttribute('data-mode')).toBe('fullscreen')
        expect(screen.getByTestId('cinema-pov-next')).toBeTruthy()
        expect(screen.getByTestId('cinema-pov')).toBeTruthy()
      })

      it('a dm2 cinema bar shows no player controls', () => {
        for (const mode of ['cinema', 'fullscreen'] as const) {
          beginIntegrated({ players: [] })
          act(() =>
            usePlaybackStore.setState((s) => ({ session: s.session && { ...s.session, mode } })),
          )
          const { unmount } = render(createElement(CinemaOverlay))
          expect(screen.queryByTestId('cinema-pov')).toBeNull()
          expect(screen.queryByTestId('cinema-pov-previous')).toBeNull()
          expect(screen.queryByTestId('cinema-pov-next')).toBeNull()
          unmount()
        }
      })

      it('Escape with the player picker open stays in cinema', async () => {
        withPlayers()
        const { cinema } = spies()
        render(createElement(CinemaOverlay))
        await act(async () => {
          fireEvent.click(screen.getByTestId('cinema-pov'))
        })
        const item = screen.getByTestId('cinema-pov-3')
        fireEvent.keyDown(item, { key: 'Escape', code: 'Escape' })
        expect(cinema).not.toHaveBeenCalled()
      })

      it('a refused player switch shows in the cinema error line', async () => {
        withPlayers()
        stubStepPov({ key: 'replays.playback.error.noSession' })
        render(createElement(CinemaOverlay))
        await act(async () => {
          fireEvent.click(screen.getByTestId('cinema-pov-next'))
        })
        expect(screen.getByTestId('cinema-error').textContent).not.toBe('')
      })
    })
  })

  describe('comments', () => {
    const commentedRow = (): DemoRow =>
      makeDemoRow({
        id: 'd1',
        sidecar: { state: 'ok', values: { comments: [{ atMs: 20_000, text: 'flag grab' }] } },
      } as Partial<DemoRow>)
    const renderWithComments = (): void => {
      render(createElement(CinemaOverlay, { demo: commentedRow(), onRowPatched: vi.fn() }))
    }

    it('an open comment field or popup keeps the controls from fading', async () => {
      vi.useFakeTimers()
      // A stubbed pause leaves the demo playing, so only the field can be what holds the controls.
      const pause = vi.fn().mockResolvedValue(null)
      act(() => usePlaybackStore.setState({ pause }))
      renderWithComments()
      const root = screen.getByTestId('cinema-root')
      const idle = (): void => act(() => void vi.advanceTimersByTime(CINEMA_IDLE_MS * 2))

      await act(async () => {
        fireEvent.click(screen.getByTestId('cinema-add-comment'))
      })
      expect(pause).toHaveBeenCalledTimes(1)
      const field = screen.getByTestId('replays-timeline-comment-field')
      idle()
      expect(root.getAttribute('data-controls')).toBe('visible')
      fireEvent.keyDown(field, { key: ' ', code: 'Space' })
      fireEvent.keyDown(field, { key: 'ArrowRight', code: 'ArrowRight' })
      expect(sent()).toEqual([])

      fireEvent.keyDown(field, { key: 'Escape', code: 'Escape' })
      expect(screen.queryByTestId('replays-timeline-comment-field')).toBeNull()
      expect(document.activeElement).toBe(screen.getByTestId('cinema-add-comment'))
      expect(playbackCinema).not.toHaveBeenCalled()
      idle()
      expect(root.getAttribute('data-controls')).toBe('hidden')

      fireEvent.click(screen.getByTestId('cinema-comments'))
      expect(screen.getByRole('dialog', { name: 'Comments' })).toBeTruthy()
      idle()
      expect(root.getAttribute('data-controls')).toBe('visible')
    })

    it('Escape closes the comment popup and stays in cinema', () => {
      renderWithComments()
      fireEvent.click(screen.getByTestId('cinema-comments'))
      const dialog = screen.getByRole('dialog', { name: 'Comments' })
      expect(within(dialog).getByText('flag grab')).toBeTruthy()

      fireEvent.keyDown(dialog, { key: 'Escape', code: 'Escape' })
      expect(screen.queryByRole('dialog')).toBeNull()
      expect(playbackCinema).not.toHaveBeenCalled()

      fireEvent.keyDown(screen.getByTestId('cinema-root'), { key: 'Escape', code: 'Escape' })
      expect(playbackCinema).toHaveBeenCalledWith(false)
    })

    const stubActions = (): {
      pause: ReturnType<typeof vi.fn>
      fullscreen: ReturnType<typeof vi.fn>
    } => {
      // A stubbed pause leaves the demo as it is, so a sent action can only come from a key.
      const pause = vi.fn().mockResolvedValue(null)
      const fullscreen = vi.fn().mockResolvedValue(null)
      act(() => usePlaybackStore.setState({ pause, setWindowFullscreen: fullscreen }))
      return { pause, fullscreen }
    }
    const openField = async (): Promise<HTMLElement> => {
      await act(async () => {
        fireEvent.click(screen.getByTestId('cinema-add-comment'))
      })
      return screen.getByTestId('replays-timeline-comment-field')
    }

    it('F11 with the comment field open is prevented and does not fullscreen', async () => {
      beginIntegrated()
      const { fullscreen } = stubActions()
      renderWithComments()
      const field = await openField()

      expect(fireEvent.keyDown(field, { key: 'F11' })).toBe(false)
      expect(fullscreen).not.toHaveBeenCalled()
    })

    it('F11 with the comments popup open is prevented and does not fullscreen', () => {
      beginIntegrated()
      const { fullscreen } = stubActions()
      renderWithComments()
      fireEvent.click(screen.getByTestId('cinema-comments'))
      const dialog = screen.getByRole('dialog', { name: 'Comments' })

      expect(fireEvent.keyDown(dialog, { key: 'F11' })).toBe(false)
      expect(fullscreen).not.toHaveBeenCalled()
    })

    it('Escape with focus outside the open comment field closes the field and stays in cinema', async () => {
      stubActions()
      renderWithComments()
      await openField()
      const seek = screen.getByTestId('cinema-seek')
      act(() => seek.focus())

      fireEvent.keyDown(seek, { key: 'Escape', code: 'Escape' })

      expect(screen.queryByTestId('replays-timeline-comment-field')).toBeNull()
      expect(document.activeElement).toBe(screen.getByTestId('cinema-add-comment'))
      expect(playbackCinema).not.toHaveBeenCalled()
    })

    it('in fullscreen, Escape closes the open comment field first and does not leave', async () => {
      beginIntegrated()
      stubActions()
      const cinema = vi.fn().mockResolvedValue(null)
      act(() => usePlaybackStore.setState({ setCinema: cinema }))
      act(() =>
        usePlaybackStore.setState((s) => ({
          session: s.session && { ...s.session, mode: 'fullscreen' },
        })),
      )
      renderWithComments()
      const field = await openField()

      fireEvent.keyDown(field, { key: 'Escape', code: 'Escape' })

      expect(screen.queryByTestId('replays-timeline-comment-field')).toBeNull()
      expect(cinema).not.toHaveBeenCalled()
    })

    it('Space with focus outside the open comment field still toggles pause', async () => {
      stubActions()
      renderWithComments()
      const field = await openField()
      const seek = screen.getByTestId('cinema-seek')
      act(() => seek.focus())

      fireEvent.keyDown(seek, { key: ' ', code: 'Space' })
      expect(sent()).toEqual([{ kind: 'togglePause' }])
      expect(screen.getByTestId('replays-timeline-comment-field')).toBe(field)
    })

    it('Add comment on a paused demo opens the field without sending a pause', async () => {
      beginIntegrated({ positionMs: 42_000, paused: true })
      const { pause } = stubActions()
      renderWithComments()

      await openField()

      expect(pause).not.toHaveBeenCalled()
      expect(sent()).toEqual([])
      expect((screen.getByTestId('replays-timeline-comment-time') as HTMLInputElement).value).toBe(
        '0:42',
      )
    })

    it("an archived demo's cinema lists comments read-only", async () => {
      const { pause } = stubActions()
      const archived = makeDemoRow({
        id: 'd1',
        archiveEntry: { archivePath: 'pack.zip', entryPath: 'test.dm2' },
        sidecar: {
          state: 'ok',
          values: {
            comments: [
              { atMs: 20_000, text: 'flag grab' },
              { atMs: 50_000, text: 'rocket jump' },
            ],
          },
        },
      } as Partial<DemoRow>)
      render(createElement(CinemaOverlay, { demo: archived, onRowPatched: vi.fn() }))

      expect(screen.getAllByTestId('replays-timeline-comment-mark')).toHaveLength(2)
      const add = screen.getByTestId('cinema-add-comment')
      expect(add.getAttribute('aria-disabled')).toBe('true')
      expect(screen.getByTestId('cinema-comment-reason').textContent).toBe(
        'Demos inside a zip cannot carry comments',
      )
      await act(async () => {
        fireEvent.click(add)
      })
      expect(screen.queryByTestId('replays-timeline-comment-field')).toBeNull()
      expect(pause).not.toHaveBeenCalled()

      fireEvent.click(screen.getByTestId('cinema-comments'))
      const dialog = screen.getByRole('dialog', { name: 'Comments' })
      expect(within(dialog).getByText('flag grab')).toBeTruthy()
      expect(within(dialog).getByText('rocket jump')).toBeTruthy()
      expect(within(dialog).getByTestId('replays-detail-comments-readonly').textContent).toBe(
        'Demos inside a zip cannot carry comments',
      )
      expect(within(dialog).queryByTestId('replays-comment-edit')).toBeNull()
      expect(within(dialog).queryByTestId('replays-comment-delete')).toBeNull()
    })
  })
})
