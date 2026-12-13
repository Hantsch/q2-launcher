import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PlayerCapabilities, PlayerEvent } from '@shared/replays/player-api'
import {
  INITIAL_PLAYER_VIEW,
  INTEGRATED_CAPABILITIES,
  R1Q2_CAPABILITIES,
} from '@shared/replays/player-api'
import { mockClient } from '../../test-support/mock-client'

const handlers = vi.hoisted(() => ({
  display: null as null | ((p: Record<string, unknown>) => void),
  timeline: vi.fn(),
  stop: vi.fn(),
  volume: vi.fn(),
  readHud: vi.fn(),
  pendingReads: [] as Array<(v: unknown) => void>,
}))

/** A fake engine-mode player: records commands, emits whatever event a test pushes. */
const fake = vi.hoisted(() => ({
  listeners: new Set<(event: unknown) => void>(),
  send: vi.fn(),
  dispose: vi.fn(async () => {}),
  created: 0,
  modes: [] as string[],
}))

vi.mock('./demo-player', async () => {
  const { ENGINE_MODE_CAPABILITIES, INTEGRATED_CAPABILITIES } =
    await import('@shared/replays/player-api')
  return {
    createDemoPlayer: (mode: string) => {
      fake.created += 1
      fake.modes.push(mode)
      return {
        mode,
        capabilities: mode === 'integrated' ? INTEGRATED_CAPABILITIES : ENGINE_MODE_CAPABILITIES,
        send: (command: unknown) => fake.send(command),
        subscribe: (listener: (event: unknown) => void) => {
          fake.listeners.add(listener)
          return () => fake.listeners.delete(listener)
        },
        dispose: () => fake.dispose(),
      }
    },
  }
})

vi.mock('./client', (importOriginal) =>
  mockClient<typeof import('./client')>(importOriginal, {
    playbackCinema: vi.fn(),
    readHudOptions: () => handlers.readHud(),
    setWindowFullScreen: vi.fn(async () => {}),
    playbackStop: () => handlers.stop(),
    playbackVolume: (v: unknown) => handlers.volume(v),
    playbackDisplayRead: () => new Promise(() => {}),
    playbackTimeline: (a: unknown) => handlers.timeline(a),
    onPlaybackDisplay: (l: unknown) => {
      handlers.display = l as typeof handlers.display
      return () => {}
    },
  }),
)

import { usePlaybackStore } from './playback-store'
import { playbackCinema, setWindowFullScreen } from './client'
import { useHudOptionsStore } from './hud-options-store'
import { useLastDemoStore } from './last-demo-store'
import { DEFAULT_HUD_OPTIONS } from '@shared/replays/hud-options'
import { expected } from './optimistic-timeline'

const okResult = { ok: true, value: undefined }
const refused = { ok: false, error: { key: 'replays.timeline.refused' } }

const remembered = vi.fn()
const emit = (event: PlayerEvent): void => {
  for (const listener of [...fake.listeners]) listener(event)
}
const position = (positionMs: number, durationMs: number | null = 90_000): void =>
  emit({ kind: 'position', positionMs, durationMs })

beforeEach(() => {
  usePlaybackStore.getState().endSession()
  remembered.mockReset()
  useLastDemoStore.setState({ remember: remembered })
  fake.send.mockReset()
  fake.send.mockReturnValue(okResult)
  fake.dispose.mockClear()
  handlers.readHud.mockReset()
  handlers.readHud.mockImplementation(() => new Promise((r) => handlers.pendingReads.push(r)))
  useHudOptionsStore.setState({ loaded: false })
  handlers.timeline.mockReset()
  handlers.timeline.mockResolvedValue(okResult)
})
afterEach(async () => {
  usePlaybackStore.getState().endSession()
  // A read left pending would make the store's shared load promise outlive its test.
  for (const answer of handlers.pendingReads.splice(0)) answer({ ok: false, error: { key: 'x' } })
  await Promise.resolve()
})

describe('playback store', () => {
  const beginIntegrated = (): void =>
    usePlaybackStore.getState().beginSession('a.dm2', 90_000, {
      id: 'x',
      archived: false,
      kind: 'integrated',
      installationId: 'i1',
      startAtS: 5,
    })

  it('an integrated session loads through its player with the start position in milliseconds', () => {
    beginIntegrated()
    expect(fake.modes.at(-1)).toBe('integrated')
    expect(fake.send).toHaveBeenCalledWith({
      kind: 'load',
      demoId: 'x',
      installationId: 'i1',
      startAtMs: 5000,
    })
  })

  it('a paused begin loads the demo paused at its start position', () => {
    usePlaybackStore.getState().beginSession('a.dm2', 90_000, {
      id: 'x',
      archived: false,
      kind: 'integrated',
      installationId: 'i1',
      startAtS: 5,
      startPaused: true,
    })
    expect(fake.send).toHaveBeenCalledWith({
      kind: 'load',
      demoId: 'x',
      installationId: 'i1',
      startAtMs: 5000,
      startPaused: true,
    })
  })

  it('a start position from remembered milliseconds loads as whole milliseconds', () => {
    usePlaybackStore.getState().beginSession('a.dm2', 90_000, {
      id: 'x',
      archived: false,
      kind: 'integrated',
      installationId: 'i1',
      startAtS: 1005 / 1000,
    })
    expect(fake.send).toHaveBeenCalledWith({
      kind: 'load',
      demoId: 'x',
      installationId: 'i1',
      startAtMs: 1005,
    })
  })

  it('integrated cinema is a local mode and never asks main for the cinema window', async () => {
    beginIntegrated()
    await usePlaybackStore.getState().setCinema(true)
    expect(usePlaybackStore.getState().session?.mode).toBe('cinema')
    await usePlaybackStore.getState().setCinema(false)
    expect(usePlaybackStore.getState().session?.mode).toBe('preview')
    expect(playbackCinema).not.toHaveBeenCalled()
  })

  it('integrated fullscreen asks the window and leaving it lands in cinema', async () => {
    beginIntegrated()
    await usePlaybackStore.getState().sendTimeline({ kind: 'fullscreen' })
    expect(setWindowFullScreen).toHaveBeenLastCalledWith(true)
    expect(usePlaybackStore.getState().session).toMatchObject({
      mode: 'fullscreen',
      fullscreen: false,
    })
    expect(handlers.timeline).not.toHaveBeenCalled()
    await usePlaybackStore.getState().setWindowFullscreen(false)
    expect(setWindowFullScreen).toHaveBeenLastCalledWith(false)
    expect(usePlaybackStore.getState().session?.mode).toBe('cinema')
  })

  it('ending an integrated session in fullscreen leaves the window fullscreen', async () => {
    beginIntegrated()
    await usePlaybackStore.getState().setWindowFullscreen(true)
    usePlaybackStore.getState().endSession()
    expect(setWindowFullScreen).toHaveBeenLastCalledWith(false)
  })

  it('an integrated volume change goes through the player and never calls playback.volume', async () => {
    handlers.volume.mockClear()
    beginIntegrated()
    fake.send.mockClear()
    const v = { percent: 40, muted: false }
    expect(await usePlaybackStore.getState().setVolume(v)).toBeNull()
    expect(fake.send).toHaveBeenCalledWith({ kind: 'setVolume', percent: 40, muted: false })
    expect(handlers.volume).not.toHaveBeenCalled()
    expect(usePlaybackStore.getState().session?.volume).toEqual(v)
  })

  it("the remembered start volume reaches the strip's volume", () => {
    beginIntegrated()
    expect(usePlaybackStore.getState().session?.volume).toEqual({ percent: 100, muted: false })
    emit({ kind: 'volume', percent: 55, muted: false })
    expect(usePlaybackStore.getState().session?.volume).toEqual({ percent: 55, muted: false })
  })

  it('a HUD event from the integrated player lands in the session', () => {
    beginIntegrated()
    expect(usePlaybackStore.getState().session?.liveHud).toBeNull()
    emit({ kind: 'hud', stats: { health: 80, armor: 10, ammo: 25, frags: 3 } })
    expect(usePlaybackStore.getState().session?.liveHud).toEqual({
      health: 80,
      armor: 10,
      ammo: 25,
      frags: 3,
    })
  })

  it('ending the session after a HUD leaves liveHud null and a later session still gets its HUD', () => {
    beginIntegrated()
    emit({ kind: 'hud', stats: { health: 80, armor: 10, ammo: 25, frags: 3 } })
    emit({ kind: 'hud', stats: { health: 70, armor: 10, ammo: 25, frags: 3 } })
    usePlaybackStore.getState().endSession()
    expect(usePlaybackStore.getState().session).toBeNull()
    beginIntegrated()
    expect(usePlaybackStore.getState().session?.liveHud).toBeNull()
    emit({ kind: 'hud', stats: { health: 50, armor: 0, ammo: 5, frags: 1 } })
    expect(usePlaybackStore.getState().session?.liveHud?.health).toBe(50)
  })

  it('stopping an integrated session disposes the player and the ended event ends the session', async () => {
    handlers.stop.mockClear()
    usePlaybackStore.getState().armStage()
    beginIntegrated()
    fake.send.mockClear()
    fake.dispose.mockImplementationOnce(async () => emit({ kind: 'ended' }))
    expect(await usePlaybackStore.getState().requestStop()).toBeNull()
    expect(fake.dispose).toHaveBeenCalled()
    expect(handlers.stop).not.toHaveBeenCalled()
    expect(fake.send).not.toHaveBeenCalled()
    expect(usePlaybackStore.getState().session).toBeNull()
    expect(usePlaybackStore.getState().stageArmed).toBe(false)
  })

  it('remembered integrated HUD options are applied once the demo is loaded', () => {
    useHudOptionsStore.setState({
      options: {
        ...DEFAULT_HUD_OPTIONS,
        integrated: { ...DEFAULT_HUD_OPTIONS.integrated, draw2d: 0, crosshair: false },
      },
      loaded: true,
    })
    beginIntegrated()
    fake.send.mockClear()
    emit({ kind: 'loaded', map: 'q2dm1', durationMs: 90_000, pov: null })
    expect(fake.send.mock.calls.filter(([c]) => c.kind === 'setHud')).toEqual([
      [{ kind: 'setHud', options: { draw2d: 0, crosshair: false } }],
    ])
    useHudOptionsStore.setState({ options: DEFAULT_HUD_OPTIONS })
  })

  it('the remembered HUD is applied when its load finishes after the demo is loaded', async () => {
    const remembered = {
      ...DEFAULT_HUD_OPTIONS,
      integrated: { ...DEFAULT_HUD_OPTIONS.integrated, draw2d: 0 },
    }
    beginIntegrated()
    const answer = handlers.pendingReads.pop()!
    fake.send.mockClear()
    emit({ kind: 'loaded', map: 'q2dm1', durationMs: 90_000, pov: null })
    expect(fake.send).not.toHaveBeenCalled()
    answer({ ok: true, value: remembered })
    await vi.waitFor(() => expect(fake.send).toHaveBeenCalledTimes(1))
    expect(fake.send).toHaveBeenCalledWith({
      kind: 'setHud',
      options: { draw2d: 0, crosshair: true },
    })
    useHudOptionsStore.setState({ options: DEFAULT_HUD_OPTIONS })
  })

  it('an integrated session with default HUD options turns the crosshair on', () => {
    useHudOptionsStore.setState({ loaded: true })
    beginIntegrated()
    fake.send.mockClear()
    emit({ kind: 'loaded', map: 'q2dm1', durationMs: 90_000, pov: null })
    expect(fake.send.mock.calls.filter(([c]) => c.kind === 'setHud')).toEqual([
      [{ kind: 'setHud', options: { crosshair: true } }],
    ])
  })

  it('an engine session does not resend the remembered HUD', () => {
    useHudOptionsStore.setState({
      options: { ...DEFAULT_HUD_OPTIONS, engine: { ...DEFAULT_HUD_OPTIONS.engine, draw2d: 0 } },
    })
    usePlaybackStore.getState().beginSession('a.dm2', 90_000)
    fake.send.mockClear()
    emit({ kind: 'loaded', map: 'q2dm1', durationMs: 90_000, pov: null })
    expect(fake.send.mock.calls.filter(([c]) => c.kind === 'setHud')).toEqual([])
    useHudOptionsStore.setState({ options: DEFAULT_HUD_OPTIONS })
  })

  it('an integrated session never touches the optimistic timeline', async () => {
    const timeline = await import('./optimistic-timeline')
    const enqueue = vi.spyOn(timeline, 'enqueue')
    const readback = vi.spyOn(timeline, 'applyReadback')
    beginIntegrated()
    emit({ kind: 'loaded', map: 'q2dm1', durationMs: 90_000, pov: null })
    position(1000)
    await usePlaybackStore.getState().sendTimeline({ kind: 'jump', deltaS: 5 })
    await usePlaybackStore.getState().sendTimeline({ kind: 'seekTo', seconds: 30 })
    await usePlaybackStore.getState().step(1)
    position(2000)
    expect(enqueue).not.toHaveBeenCalled()
    expect(readback).not.toHaveBeenCalled()
    expect(fake.send).toHaveBeenCalledWith({
      kind: 'seek',
      target: { kind: 'relative', ms: 5000 },
    })
    expect(fake.send).toHaveBeenCalledWith({
      kind: 'seek',
      target: { kind: 'absolute', ms: 30_000 },
    })
    expect(usePlaybackStore.getState().session?.playerView?.positionMs).toBe(2000)
    enqueue.mockRestore()
    readback.mockRestore()
  })

  it('an integrated step sends one frame', async () => {
    beginIntegrated()
    fake.send.mockClear()
    await usePlaybackStore.getState().step(-1)
    expect(fake.send.mock.calls).toEqual([[{ kind: 'step', frames: -1 }]])
  })

  describe('stepping the player', () => {
    const roster = [
      { clientNum: 5, name: 'carol' },
      { clientNum: 1, name: 'alice' },
      { clientNum: 3, name: 'bob' },
    ]

    it('stepping the player sends setPov for the neighbour', async () => {
      beginIntegrated()
      emit({ kind: 'loaded', map: 'q2dm1', durationMs: 90_000, pov: roster[1]! })
      emit({ kind: 'players', players: roster })
      fake.send.mockClear()
      await usePlaybackStore.getState().stepPov(1)
      emit({ kind: 'pov', pov: roster[2]! })
      await usePlaybackStore.getState().stepPov(1)
      emit({ kind: 'pov', pov: roster[0]! })
      await usePlaybackStore.getState().stepPov(1)
      expect(fake.send.mock.calls).toEqual([
        [{ kind: 'setPov', clientNum: 3 }],
        [{ kind: 'setPov', clientNum: 5 }],
        [{ kind: 'setPov', clientNum: 1 }],
      ])
    })

    it('a watched player who leaves the roster leaves no checked player', async () => {
      beginIntegrated()
      emit({ kind: 'loaded', map: 'q2dm1', durationMs: 90_000, pov: roster[1]! })
      emit({ kind: 'players', players: roster })
      emit({ kind: 'players', players: [roster[0]!, roster[2]!] })
      emit({ kind: 'pov', pov: null })
      const { session } = usePlaybackStore.getState()
      expect(session?.playerView?.pov).toBeNull()
      fake.send.mockClear()
      await usePlaybackStore.getState().stepPov(1)
      expect(fake.send.mock.calls).toEqual([[{ kind: 'setPov', clientNum: 3 }]])
    })

    it('stepping the player with no roster sends nothing', async () => {
      beginIntegrated()
      emit({ kind: 'loaded', map: 'q2dm1', durationMs: 90_000, pov: null })
      fake.send.mockClear()
      expect(await usePlaybackStore.getState().stepPov(1)).toBeNull()
      expect(fake.send).not.toHaveBeenCalled()
    })

    it('stepping the player twice before the engine confirms sends the same player', async () => {
      beginIntegrated()
      emit({ kind: 'loaded', map: 'q2dm1', durationMs: 90_000, pov: roster[1]! })
      emit({ kind: 'players', players: roster })
      fake.send.mockClear()
      await usePlaybackStore.getState().stepPov(1)
      await usePlaybackStore.getState().stepPov(1)
      expect(fake.send.mock.calls).toEqual([
        [{ kind: 'setPov', clientNum: 3 }],
        [{ kind: 'setPov', clientNum: 3 }],
      ])
    })

    // The roster is put into the session directly: engine mode never folds `players` events itself.
    const seedRoster = (patch: { capabilities?: PlayerCapabilities }): void =>
      usePlaybackStore.setState((s) => ({
        session: s.session && {
          ...s.session,
          ...patch,
          playerView: { ...INITIAL_PLAYER_VIEW, players: roster, pov: roster[1]! },
        },
      }))

    it('stepping the player in engine mode sends nothing', async () => {
      usePlaybackStore.getState().beginSession('a.dm2', 90_000, { id: 'x', archived: false })
      seedRoster({})
      fake.send.mockClear()
      expect(await usePlaybackStore.getState().stepPov(1)).toBeNull()
      expect(fake.send).not.toHaveBeenCalled()
    })

    it('stepping the player without the pov capability sends nothing', async () => {
      beginIntegrated()
      seedRoster({ capabilities: { ...INTEGRATED_CAPABILITIES, pov: false } })
      fake.send.mockClear()
      expect(await usePlaybackStore.getState().stepPov(1)).toBeNull()
      expect(fake.send).not.toHaveBeenCalled()
    })
  })

  it('an integrated refusal of a command is returned to the caller', async () => {
    beginIntegrated()
    fake.send.mockReturnValueOnce(refused)
    expect(await usePlaybackStore.getState().step(1)).toEqual(refused.error)
  })

  it('an integrated error before loaded fails the start', () => {
    beginIntegrated()
    emit({ kind: 'loading', progress: null })
    expect(usePlaybackStore.getState().integratedPhase).toBe('loading')
    emit({ kind: 'error', key: 'replays.integrated.error.loadFailed' })
    const state = usePlaybackStore.getState()
    expect(state.stageReason).toEqual({ key: 'replays.integrated.error.loadFailed' })
    expect(state.integratedPhase).toBe('failed')
    expect(state.session?.playerView).toBeNull()
  })

  it('Retry after a failed start clears the refusal and loads the demo again', async () => {
    beginIntegrated()
    emit({ kind: 'error', key: 'replays.integrated.error.engineStartFailed' })
    fake.send.mockClear()
    expect(await usePlaybackStore.getState().retryIntegrated()).toBeNull()
    const state = usePlaybackStore.getState()
    expect(fake.send.mock.calls).toEqual([[{ kind: 'load', demoId: 'x', installationId: 'i1' }]])
    expect(state.stageReason).toBeNull()
    expect(state.integratedPhase).toBeNull()
  })

  it('a second failed start keeps the refusal that arrived while Retry was sending', async () => {
    beginIntegrated()
    emit({ kind: 'error', key: 'replays.integrated.error.engineStartFailed' })
    fake.send.mockImplementationOnce(() => {
      emit({ kind: 'error', key: 'replays.integrated.error.loadFailed' })
      return { ok: true, value: undefined }
    })
    await usePlaybackStore.getState().retryIntegrated()
    const state = usePlaybackStore.getState()
    expect(state.integratedPhase).toBe('failed')
    expect(state.stageReason).toEqual({ key: 'replays.integrated.error.loadFailed' })
  })

  it('a refused Retry after a failed start stays failed and shows the refusal', async () => {
    beginIntegrated()
    emit({ kind: 'error', key: 'replays.integrated.error.engineStartFailed' })
    fake.send.mockReturnValueOnce(refused)
    expect(await usePlaybackStore.getState().retryIntegrated()).toEqual(refused.error)
    const state = usePlaybackStore.getState()
    expect(state.integratedPhase).toBe('failed')
    expect(state.stageReason).toEqual(refused.error)
  })

  it('an error after loaded shows on the stage', () => {
    beginIntegrated()
    emit({ kind: 'loaded', map: 'q2dm1', durationMs: null, pov: null })
    expect(usePlaybackStore.getState().integratedPhase).toBe('playing')
    emit({ kind: 'error', key: 'replays.integrated.error.engine' })
    const state = usePlaybackStore.getState()
    expect(state.stageReason).toEqual({ key: 'replays.integrated.error.engine' })
    expect(state.session?.playerView?.error).toEqual({
      key: 'replays.integrated.error.engine',
      params: undefined,
    })
  })

  it('a lost GPU context after loaded is left to the canvas overlay', () => {
    beginIntegrated()
    emit({ kind: 'loaded', map: 'q2dm1', durationMs: null, pov: null })
    emit({ kind: 'error', key: 'replays.integrated.error.gpuLost' })
    expect(usePlaybackStore.getState().stageReason).toBeNull()
  })

  it('Retry reloads the demo at the last position', async () => {
    beginIntegrated()
    emit({ kind: 'loaded', map: 'q2dm1', durationMs: null, pov: null })
    emit({ kind: 'position', positionMs: 42_000, durationMs: null })
    fake.send.mockClear()
    expect(await usePlaybackStore.getState().retryIntegrated()).toBeNull()
    expect(fake.send.mock.calls).toEqual([
      [{ kind: 'load', demoId: 'x', installationId: 'i1', startAtMs: 42_000 }],
    ])
  })

  it('has no session until one begins, then starts at 1x with no view', () => {
    expect(usePlaybackStore.getState().session).toBeNull()
    usePlaybackStore.getState().beginSession('a.dm2', 90_000)
    expect(usePlaybackStore.getState().session).toMatchObject({
      demoName: 'a.dm2',
      knownDurationMs: 90_000,
      view: null,
      speed: 1,
      fullscreen: false,
    })
  })

  it("an engine session starts from the player's capabilities and a ready event replaces them", () => {
    usePlaybackStore.getState().beginSession('a.dm2', 90_000)
    expect(usePlaybackStore.getState().session?.capabilities.seek).toBe(true)
    emit({ kind: 'ready', mode: 'engine', capabilities: R1Q2_CAPABILITIES })
    expect(usePlaybackStore.getState().session?.capabilities).toEqual(R1Q2_CAPABILITIES)
  })

  it('a display push carries controlsUnavailable into the session', () => {
    usePlaybackStore.getState().beginSession('a.dm2', 90_000)
    expect(usePlaybackStore.getState().session?.controlsUnavailable).toBeNull()
    handlers.display?.({ fullscreen: false, controlsUnavailable: { key: 'x.y' } })
    expect(usePlaybackStore.getState().session?.controlsUnavailable).toEqual({ key: 'x.y' })
    handlers.display?.({ fullscreen: false, controlsUnavailable: null })
    expect(usePlaybackStore.getState().session?.controlsUnavailable).toBeNull()
  })

  it('applyDisplay flips the session fullscreen flag', () => {
    usePlaybackStore.getState().beginSession('a.dm2', 90_000)
    handlers.display?.({ fullscreen: true })
    expect(usePlaybackStore.getState().session?.fullscreen).toBe(true)
    handlers.display?.({ fullscreen: false })
    expect(usePlaybackStore.getState().session?.fullscreen).toBe(false)
  })

  it('a display event with a stage notice shows it as the stage reason, and a null notice clears it', () => {
    usePlaybackStore.getState().beginSession('a.dm2', 90_000)
    handlers.display?.({ fullscreen: false, stageNotice: { key: 'replays.stage.notOnTop.x11' } })
    expect(usePlaybackStore.getState().stageReason).toEqual({ key: 'replays.stage.notOnTop.x11' })
    handlers.display?.({ fullscreen: false, stageNotice: null })
    expect(usePlaybackStore.getState().stageReason).toBeNull()
  })

  it('a null stage notice keeps the Wayland refusal from demo.play', () => {
    usePlaybackStore.getState().beginSession('a.dm2', 90_000)
    usePlaybackStore.getState().setStageReason({ key: 'replays.stage.unavailable.wayland' })
    handlers.display?.({ fullscreen: false, stageNotice: null })
    expect(usePlaybackStore.getState().stageReason).toEqual({
      key: 'replays.stage.unavailable.wayland',
    })
  })

  it('the display event sets mode, speed and cinema availability', () => {
    usePlaybackStore.getState().beginSession('a.dm2', 90_000)
    expect(usePlaybackStore.getState().session).toMatchObject({
      mode: 'preview',
      cinemaAvailability: { available: true },
    })
    const off = {
      available: false,
      reason: { key: 'replays.cinema.unavailable.notPrimaryDisplay' },
    }
    handlers.display?.({ fullscreen: false, cinema: true, speed: 2, cinemaAvailability: off })
    expect(usePlaybackStore.getState().session).toMatchObject({
      mode: 'cinema',
      speed: 2,
      cinemaAvailability: off,
    })
    handlers.display?.({
      fullscreen: true,
      cinema: false,
      speed: 2,
      cinemaAvailability: { available: true },
    })
    expect(usePlaybackStore.getState().session).toMatchObject({
      mode: 'fullscreen',
      fullscreen: true,
      cinemaAvailability: { available: true },
    })
  })

  it('a display event speed becomes the speed the timeline shows', () => {
    usePlaybackStore.getState().beginSession('a.dm2', 90_000)
    handlers.display?.({ fullscreen: false, cinema: true, speed: 2 })
    const session = usePlaybackStore.getState().session!
    expect(session.speed).toBe(2)
    expect(expected(session.optimistic, Date.now()).speed).toBe(2)
  })

  it('position events feed the reducer; the known duration wins, an unchanged position reads paused', () => {
    usePlaybackStore.getState().beginSession('a.dm2', 90_000)
    position(1000, 5000)
    expect(usePlaybackStore.getState().session?.view).toMatchObject({
      positionMs: 1000,
      durationMs: 90_000,
      paused: false,
    })
    position(1000, 5000)
    expect(usePlaybackStore.getState().session?.view?.paused).toBe(false)
    position(1000, 5000)
    expect(usePlaybackStore.getState().session?.view?.paused).toBe(true)
  })

  it('an unknown engine pause state re-enables the still-position inference', () => {
    usePlaybackStore.getState().beginSession('a.dm2', 90_000)
    position(1000)
    emit({ kind: 'paused', paused: false })
    emit({ kind: 'paused', paused: null })
    position(1500)
    position(1500)
    position(1500)
    expect(usePlaybackStore.getState().session?.view?.paused).toBe(true)
  })

  it("the engine's paused event pauses the view at once and wins over the still inference", () => {
    usePlaybackStore.getState().beginSession('a.dm2', 90_000)
    position(1000)
    emit({ kind: 'paused', paused: true })
    expect(usePlaybackStore.getState().session?.view?.paused).toBe(true)
    position(1250)
    expect(usePlaybackStore.getState().session?.view?.paused).toBe(true)
    emit({ kind: 'paused', paused: false })
    position(1500)
    position(1500)
    position(1500)
    expect(usePlaybackStore.getState().session?.view?.paused).toBe(false)
  })

  it('falls back to the engine duration when the demo has no known one', () => {
    usePlaybackStore.getState().beginSession('a.dm2', null)
    position(0, 42_000)
    expect(usePlaybackStore.getState().session?.view?.durationMs).toBe(42_000)
  })

  it('remembers the last speed set', () => {
    usePlaybackStore.getState().beginSession('a.dm2', null)
    usePlaybackStore.getState().setSpeed(4)
    expect(usePlaybackStore.getState().session?.speed).toBe(4)
  })

  it("the session ends on the player's ended event and disposes the player", () => {
    usePlaybackStore.getState().beginSession('a.dm2', 1000)
    emit({ kind: 'finished' })
    expect(usePlaybackStore.getState().session?.view?.ended).toBe(true)
    emit({ kind: 'ended' })
    expect(usePlaybackStore.getState().session).toBeNull()
    expect(fake.dispose).toHaveBeenCalledTimes(1)
    expect(fake.listeners.size).toBe(0)
  })

  it('a new session disposes the previous player', () => {
    usePlaybackStore.getState().beginSession('a.dm2', null)
    usePlaybackStore.getState().beginSession('b.dm2', null)
    expect(fake.dispose).toHaveBeenCalledTimes(1)
    expect(fake.listeners.size).toBe(1)
  })

  it('ignores positions without a session and null positions', () => {
    usePlaybackStore.getState().applyPosition(500, null)
    expect(usePlaybackStore.getState().session).toBeNull()
    usePlaybackStore.getState().beginSession('a.dm2', null)
    usePlaybackStore.getState().applyPosition(null, null)
    expect(usePlaybackStore.getState().session?.view).toBeNull()
  })

  it('a new session resets the speed', () => {
    usePlaybackStore.getState().beginSession('a.dm2', null)
    usePlaybackStore.getState().setSpeed(2)
    usePlaybackStore.getState().beginSession('b.dm2', null)
    expect(usePlaybackStore.getState().session?.speed).toBe(1)
  })

  it('volume, console and stop of an engine session are player commands', async () => {
    usePlaybackStore.getState().beginSession('a.dm2', 90_000)
    expect(await usePlaybackStore.getState().setVolume({ percent: 40, muted: true })).toBeNull()
    expect(await usePlaybackStore.getState().sendConsole('fov 110')).toBeNull()
    expect(await usePlaybackStore.getState().requestStop()).toBeNull()
    expect(fake.send.mock.calls.map(([c]) => c)).toEqual([
      { kind: 'setVolume', percent: 40, muted: true },
      { kind: 'console', line: 'fov 110' },
      { kind: 'unload' },
    ])
    expect(usePlaybackStore.getState().session?.stopping).toBe(true)
  })

  it('a refused stop clears the stopping flag and returns the refusal', async () => {
    usePlaybackStore.getState().beginSession('a.dm2', 90_000)
    fake.send.mockResolvedValue(refused)
    expect(await usePlaybackStore.getState().requestStop()).toEqual(refused.error)
    expect(usePlaybackStore.getState().session?.stopping).toBe(false)
  })
})

describe('optimistic timeline in the store', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  const sess = () => usePlaybackStore.getState().session!
  const now = () => Date.now()

  it('an engine session steers through its native player', async () => {
    usePlaybackStore.getState().beginSession('a.dm2', 90_000)
    position(10_000)
    await usePlaybackStore.getState().sendTimeline({ kind: 'jump', deltaS: -60 })
    await usePlaybackStore.getState().sendTimeline({ kind: 'seekTo', seconds: 41 })
    await usePlaybackStore.getState().sendTimeline({ kind: 'togglePause' })
    await usePlaybackStore.getState().sendTimeline({ kind: 'speed', value: 2 })
    expect(fake.send.mock.calls.map(([c]) => c)).toEqual([
      { kind: 'seek', target: { kind: 'relative', ms: -60_000 } },
      { kind: 'seek', target: { kind: 'absolute', ms: 41_000 } },
      { kind: 'togglePause' },
      { kind: 'setSpeed', value: 2 },
    ])
    expect(handlers.timeline).not.toHaveBeenCalled()
  })

  it("pausing sends the player's pause, never a toggle", async () => {
    usePlaybackStore.getState().beginSession('a.dm2', 90_000)
    position(10_000)

    expect(await usePlaybackStore.getState().pause()).toBeNull()

    expect(fake.send.mock.calls.map(([c]) => c)).toEqual([{ kind: 'pause' }])
    expect(handlers.timeline).not.toHaveBeenCalled()
    expect(sess().optimistic.pause).toHaveLength(0)
  })

  it('pausing without a session sends nothing', async () => {
    expect(await usePlaybackStore.getState().pause()).toBeNull()

    expect(fake.send).not.toHaveBeenCalled()
    expect(handlers.timeline).not.toHaveBeenCalled()
  })

  it('a refused engine command rolls the optimistic chain back and returns the refusal', async () => {
    usePlaybackStore.getState().beginSession('a.dm2', 90_000)
    position(10_000)
    let answer: (r: typeof refused) => void = () => {}
    fake.send.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)))
    const pending = usePlaybackStore.getState().sendTimeline({ kind: 'seekTo', seconds: 60 })
    expect(expected(sess().optimistic, now()).positionMs).toBe(60_000)
    answer(refused)
    expect(await pending).toEqual({ key: 'replays.timeline.refused' })
    expect(expected(sess().optimistic, now()).positionMs).toBe(10_000)
    expect(sess().optimistic.position).toHaveLength(0)
  })

  it('a disagreeing position event replaces the expected position', async () => {
    usePlaybackStore.getState().beginSession('a.dm2', 90_000)
    position(10_000)
    await usePlaybackStore.getState().sendTimeline({ kind: 'seekTo', seconds: 60 })
    expect(expected(sess().optimistic, now()).positionMs).toBe(60_000)
    position(20_000)
    expect(expected(sess().optimistic, now()).positionMs).toBe(20_000)
    expect(sess().optimistic.position).toHaveLength(0)
  })

  it('waiting appears after 1 s and clears on give-up after 5 s', async () => {
    usePlaybackStore.getState().beginSession('a.dm2', 90_000)
    position(10_000)
    await usePlaybackStore.getState().sendTimeline({ kind: 'seekTo', seconds: 60 })
    vi.advanceTimersByTime(999)
    expect(sess().waiting.has('position')).toBe(false)
    vi.advanceTimersByTime(1)
    expect(sess().waiting.has('position')).toBe(true)
    expect(sess().waiting.has('pause')).toBe(false)
    vi.advanceTimersByTime(4000)
    expect(sess().waiting.size).toBe(0)
    expect(sess().optimistic.position).toHaveLength(0)
  })

  it('a refused speed reverts to the confirmed speed', async () => {
    usePlaybackStore.getState().beginSession('a.dm2', 90_000)
    fake.send.mockReturnValue(refused)
    const error = await usePlaybackStore.getState().sendTimeline({ kind: 'speed', value: 4 })
    expect(error).toEqual({ key: 'replays.timeline.refused' })
    expect(expected(sess().optimistic, now()).speed).toBe(1)
    expect(sess().speed).toBe(1)
  })

  it('a confirmed speed becomes the session speed', async () => {
    usePlaybackStore.getState().beginSession('a.dm2', 90_000)
    expect(await usePlaybackStore.getState().sendTimeline({ kind: 'speed', value: 2 })).toBeNull()
    expect(expected(sess().optimistic, now()).speed).toBe(2)
    expect(sess().speed).toBe(2)
  })

  it('a refused position jump reverts to the confirmed position; a throw reports the generic error', async () => {
    usePlaybackStore.getState().beginSession('a.dm2', 90_000)
    position(10_000)
    fake.send.mockResolvedValue(refused)
    expect(await usePlaybackStore.getState().sendTimeline({ kind: 'jump', deltaS: 5 })).toEqual({
      key: 'replays.timeline.refused',
    })
    expect(expected(sess().optimistic, now()).positionMs).toBe(10_000)
    fake.send.mockImplementation(() => {
      throw new Error('boom')
    })
    expect(await usePlaybackStore.getState().sendTimeline({ kind: 'jump', deltaS: 5 })).toEqual({
      key: 'replays.timeline.error',
    })
    expect(expected(sess().optimistic, now()).positionMs).toBe(10_000)
  })

  it('fullscreen bypasses the chains and the player', async () => {
    usePlaybackStore.getState().beginSession('a.dm2', 90_000)
    await usePlaybackStore.getState().sendTimeline({ kind: 'fullscreen' })
    expect(handlers.timeline).toHaveBeenCalledWith({ kind: 'fullscreen' })
    expect(fake.send).not.toHaveBeenCalled()
    expect(sess().optimistic.nextId).toBe(1)
  })
})

describe('start position', () => {
  it('a pending start seek is sent once after the first position', () => {
    usePlaybackStore
      .getState()
      .beginSession('a.dm2', 90_000, { id: 'd1', archived: false, startAtS: 41 })
    expect(usePlaybackStore.getState().session).toMatchObject({ demoId: 'd1', pendingSeekS: 41 })
    expect(fake.send).not.toHaveBeenCalled()

    position(0)
    position(250)
    emit({ kind: 'paused', paused: false })

    expect(fake.send).toHaveBeenCalledTimes(1)
    expect(fake.send).toHaveBeenCalledWith({
      kind: 'seek',
      target: { kind: 'absolute', ms: 41_000 },
    })
    expect(usePlaybackStore.getState().session?.pendingSeekS).toBeNull()
  })

  it('a session without a start position sends nothing on its positions', () => {
    usePlaybackStore.getState().beginSession('a.dm2', 90_000, { id: 'd1', archived: true })
    position(0)

    expect(fake.send).not.toHaveBeenCalled()
    expect(usePlaybackStore.getState().session).toMatchObject({ demoId: 'd1', archived: true })
  })
})

describe('remembering the last demo', () => {
  const begin = (): void => {
    usePlaybackStore.getState().beginSession('a.dm2', 90_000, {
      id: 'x',
      archived: false,
      kind: 'integrated',
      installationId: 'i1',
    })
    emit({ kind: 'loaded', map: 'q2dm1', durationMs: 90_000, pov: null })
    remembered.mockClear()
  }
  const at = (positionMs: number, povClientNum: number | null = null) => ({
    demoId: 'x',
    installationId: 'i1',
    positionMs,
    povClientNum,
  })

  it('a playing demo reports its position once per second', () => {
    begin()
    position(1000)
    position(1250)
    position(1900)
    position(2100)

    expect(remembered.mock.calls).toEqual([[at(1000)], [at(2100)]])
  })

  it('pausing and stopping report the exact position', () => {
    begin()
    position(1000)
    position(1300)
    emit({ kind: 'paused', paused: true })
    position(1400)
    usePlaybackStore.getState().endSession()

    expect(remembered.mock.calls.at(-2)).toEqual([at(1300)])
    expect(remembered.mock.calls.at(-1)).toEqual([at(1400)])
  })

  it('a seek reports the position it lands on', async () => {
    begin()
    position(1000)
    position(1100)
    await usePlaybackStore.getState().sendTimeline({ kind: 'seekTo', seconds: 1.5 })
    position(1500)

    expect(remembered.mock.calls.at(-1)).toEqual([at(1500)])
  })

  it('a demo played to the end is remembered at its start', () => {
    begin()
    position(89_000)
    emit({ kind: 'finished' })
    usePlaybackStore.getState().endSession()

    expect(remembered.mock.calls).toEqual([[at(89_000)], [at(0)]])
  })

  it('a demo played to the end stays remembered at its start after later events', () => {
    begin()
    position(89_000)
    emit({ kind: 'finished' })
    emit({ kind: 'paused', paused: true })
    emit({ kind: 'pov', pov: { clientNum: 3, name: 'Bob' } })
    position(89_500)

    expect(remembered.mock.calls.at(-1)).toEqual([at(0)])
  })

  it('seeking back after the end makes the position reportable again', async () => {
    begin()
    position(89_000)
    emit({ kind: 'finished' })
    await usePlaybackStore.getState().sendTimeline({ kind: 'seekTo', seconds: 10 })
    position(10_000)
    usePlaybackStore.getState().endSession()

    expect(remembered.mock.calls.at(-2)).toEqual([at(10_000)])
    expect(remembered.mock.calls.at(-1)).toEqual([at(10_000)])
  })

  it('leaving right after a restore keeps the saved position', () => {
    usePlaybackStore.getState().beginSession('a.dm2', 90_000, {
      id: 'x',
      archived: false,
      kind: 'integrated',
      installationId: 'i1',
      startAtS: 42,
    })
    emit({ kind: 'loaded', map: 'q2dm1', durationMs: 90_000, pov: null })
    remembered.mockClear()
    usePlaybackStore.getState().endSession()

    expect(remembered.mock.calls).toEqual([[at(42_000)]])
  })

  it('a watched-player change is remembered', () => {
    begin()
    position(2000)
    remembered.mockClear()
    emit({ kind: 'pov', pov: { clientNum: 3, name: 'Bob' } })

    expect(remembered).toHaveBeenCalledWith(at(2000, 3))
  })
})
