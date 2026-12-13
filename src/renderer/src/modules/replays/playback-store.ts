import { create } from 'zustand'
import {
  reducePlaybackView,
  type PlaybackView,
  type TimelineAction,
} from '@shared/replays/timeline'
import { fail, ok, type LocalizedMessage, type Outcome } from '@shared/types'
import type { PlayerMode } from '@shared/replays/player-mode'
import {
  type DemoPlayer,
  type HudStats,
  type PlayerCapabilities,
  type PlayerCommand,
  type PlayerEvent,
  type PlayerView,
  reducePlayerView,
} from '@shared/replays/player-api'
import type { CinemaAvailability } from '@shared/replays/cinema'
import type { ReplaysPlaybackDisplay } from '@shared/modules/replays'
import {
  consoleSend,
  onPlaybackDisplay,
  playbackCinema,
  playbackDisplayRead,
  playbackStop,
  playbackVolume,
  playbackTimeline,
  setWindowFullScreen,
} from './client'
import { hudDiffFromDefaults } from '@shared/replays/hud-options'
import { useHudOptionsStore } from './hud-options-store'
import { useLastDemoStore } from './last-demo-store'
import { createDemoPlayer } from './demo-player'
import { createHudThrottle, type HudThrottle } from './live-hud-throttle'
import { adjacentPov } from './pov-cycle'
import {
  applyReadback,
  confirmSpeed,
  createTimeline,
  enqueue,
  giveUp,
  refuse,
  waiting,
  GIVE_UP_AFTER_MS,
  WAITING_AFTER_MS,
  type OptimisticTimeline,
  type TimelineChain,
} from './optimistic-timeline'

/**
 * Story 165: the renderer's view of the one running demo session.
 *
 * When a session begins: on `demo.play` success (`useDemoPlay` calls `beginSession`), not on the
 * first position event. Only the play action knows the demo's name and its 138 `durationMs`, and
 * the strip should appear the moment the launch is accepted rather than up to 250 ms later.
 * Position events that arrive without a session are ignored; the session ends on the player's
 * `ended` event (or an explicit `endSession`). Subscriptions and the engine-mode player live exactly
 * as long as the session.
 */
/** Story 187: how the running demo is shown. */
export type PlaybackMode = 'preview' | 'cinema' | 'fullscreen'

export interface PlaybackVolume {
  percent: number
  muted: boolean
}

export interface PlaybackSession {
  demoName: string
  /** The playing demo's row id, or null when the session was not started from a demo row (cinema). */
  demoId: string | null
  /** The playing demo sits inside a zip - it cannot carry comments. */
  archived: boolean
  /**
   * Where to seek once the engine reports its first position; null when none is due. Sent at most
   * once per session: before the first position the engine may not take commands yet. (story 241)
   */
  pendingSeekS: number | null
  /** The playing demo's 138 `durationMs`; wins over the engine's own figure in the reducer. */
  knownDurationMs: number | null
  /** Null until the first position sample arrives. For an integrated session a mirror of `playerView`. */
  view: PlaybackView | null
  /** The player's folded events; set for integrated sessions only, which never use `optimistic`. */
  playerView: PlayerView | null
  /** Latest HUD values of an integrated session, at most four updates a second. */
  liveHud: HudStats | null
  /** Last speed the user set; 1x at session start. Local only - the engine has no read-back. */
  speed: number
  /** Game volume as main holds it; the level survives muting so unmute can restore it. (story 237) */
  volume: PlaybackVolume
  /** Story 172: the game window is fullscreen; the strip shows the keys text instead of stale position. */
  fullscreen: boolean
  /** Who plays the demo: the engine window (main) or the in-launcher canvas. (story 291) */
  kind: PlayerMode
  /** The installation an integrated session loads its demo from; Retry reloads with it. */
  installationId?: string
  /** Story 187: preview (the stage), cinema (the overlay) or fullscreen, from the display event. */
  mode: PlaybackMode
  /** Story 187: whether cinema can run now, and the reason key when it cannot. */
  cinemaAvailability: CinemaAvailability
  /** Why the engine takes no channel commands (an i18n key), or null; set for R1Q2 sessions. */
  controlsUnavailable: { key: string } | null
  /** What the player can do: its capabilities at session start, then those of its latest `ready`. */
  capabilities: PlayerCapabilities
  /** Story 173: a stop was requested; the session still ends only on `state: ended`. */
  stopping: boolean
  /** Story 184: the expected timeline - last readback plus commands still in flight. */
  optimistic: OptimisticTimeline
  /** Story 184: chains whose oldest pending command has waited over 1 s for its readback. */
  waiting: ReadonlySet<TimelineChain>
}

/** `failed`: the start was refused before the demo loaded; `retryIntegrated` tries again. */
export type IntegratedPhase = 'loading' | 'playing' | 'finished' | 'failed'

export interface StageRect {
  x: number
  y: number
  width: number
  height: number
}

interface PlaybackStoreState {
  session: PlaybackSession | null
  /** Story 170: stage mode is on from the play click until the session ends. */
  stageArmed: boolean
  /** The stage picture's last measured rect in viewport CSS px, or null. */
  stageRect: StageRect | null
  /** Why the stage could not place the game window (an i18n key), or null. */
  stageReason: LocalizedMessage | null
  /** Invariant: true only while `stageReason` came from a display-event notice; a null notice clears just those. */
  stageReasonIsNotice: boolean
  /** Where the integrated engine is; null outside an integrated session. */
  integratedPhase: IntegratedPhase | null
  armStage: () => void
  disarmStage: () => void
  setStageRect: (rect: StageRect | null) => void
  setStageReason: (reason: LocalizedMessage | null) => void
  setIntegratedPhase: (phase: IntegratedPhase | null) => void
  beginSession: (demoName: string, knownDurationMs: number | null, demo?: SessionDemo) => void
  endSession: () => void
  /** Integrated only: reloads the session's demo at the last known position; resolves to the refusal, or null. */
  retryIntegrated: () => Promise<LocalizedMessage | null>
  /** Asks main to end the demo; resolves to the refusal to show, or null when the request was accepted. */
  requestStop: () => Promise<LocalizedMessage | null>
  /** Story 184: sends a timeline action optimistically; resolves to the refusal to show, or null. */
  sendTimeline: (action: TimelineAction) => Promise<LocalizedMessage | null>
  /** Steps one frame forward or back while paused (integrated); resolves to the refusal, or null. */
  step: (frames: 1 | -1) => Promise<LocalizedMessage | null>
  /** Watches the next or previous player (integrated, mvd2); null and nothing sent when there is none. */
  stepPov: (direction: 1 | -1) => Promise<LocalizedMessage | null>
  /** Pauses the demo, never resumes it; resolves to the refusal, or null. */
  pause: () => Promise<LocalizedMessage | null>
  /** Sends one console line to the playing demo; resolves to the refusal to show, or null. */
  sendConsole: (line: string) => Promise<LocalizedMessage | null>
  setSpeed: (speed: number) => void
  /** Sets the game volume optimistically; resolves to the refusal to show, or null. (story 237) */
  setVolume: (volume: PlaybackVolume) => Promise<LocalizedMessage | null>
  applyPosition: (
    positionMs: number | null,
    engineDurationMs: number | null,
    enginePaused?: boolean | null,
  ) => void
  applyState: (state: 'playing' | 'finished' | 'ended') => void
  /** Story 187: asks main to enter or leave cinema; resolves to the refusal to show, or null. */
  setCinema: (enter: boolean) => Promise<LocalizedMessage | null>
  /** Integrated only: the launcher window enters or leaves fullscreen; resolves to the refusal, or null. */
  setWindowFullscreen: (enter: boolean) => Promise<LocalizedMessage | null>
  applyDisplay: (p: DisplayUpdate) => void
}

/** The demo row a session plays, and an optional start position in whole seconds. */
export interface SessionDemo {
  id: string
  archived: boolean
  startAtS?: number
  /** Loads the integrated player paused, so the first frame at `startAtS` is still. */
  startPaused?: boolean
  /** Required to load a demo into the integrated player. */
  installationId?: string
  kind?: PlayerMode
  controlsUnavailable?: { key: string }
}

/** The display event; `cinema`, `speed` and `cinemaAvailability` are optional for older callers. */
type DisplayUpdate = Pick<ReplaysPlaybackDisplay, 'fullscreen'> &
  Partial<Omit<ReplaysPlaybackDisplay, 'fullscreen'>>

let unsubscribers: Array<() => void> = []
/** The session's player; null outside one. */
let player: DemoPlayer | null = null
/** The engine's last reported pause state this session; null until it reported one. */
let enginePaused: boolean | null = null
let hudThrottle: HudThrottle | null = null
let timers = new Set<ReturnType<typeof setTimeout>>()

function disposePlayer(): void {
  const p = player
  player = null
  enginePaused = null
  hudThrottle?.dispose()
  hudThrottle = null
  if (p) void p.dispose()
}

type SteeringAction = Exclude<TimelineAction, { kind: 'fullscreen' }>
type SpeedStep = Extract<PlayerCommand, { kind: 'setSpeed' }>['value']

function toCommand(action: SteeringAction): PlayerCommand {
  switch (action.kind) {
    case 'togglePause':
      return { kind: 'togglePause' }
    case 'jump':
      return { kind: 'seek', target: { kind: 'relative', ms: action.deltaS * 1000 } }
    case 'seekTo':
      return { kind: 'seek', target: { kind: 'absolute', ms: Math.round(action.seconds * 1000) } }
    case 'speed':
      // The timeline schema refines its speed to the same steps; the player re-validates it.
      return { kind: 'setSpeed', value: action.value as SpeedStep }
  }
}

/** Sends through the session's player, or straight to main when there is none (a cinema session). */
async function sendCommand(
  command: PlayerCommand,
  direct: () => Promise<Outcome<void>>,
  thrownKey = 'replays.timeline.error',
): Promise<LocalizedMessage | null> {
  try {
    // `send` may answer synchronously or with a promise; either way a refusal comes back here.
    const result = await (player ? Promise.resolve(player.send(command)) : direct())
    return result.ok ? null : result.error
  } catch {
    return { key: thrownKey }
  }
}

const mirrorOf = (pv: PlayerView): PlaybackView => ({
  positionMs: pv.positionMs,
  durationMs: pv.durationMs,
  paused: pv.paused,
  ended: pv.ended,
  stillCount: pv.stillCount,
})

/** Per integrated session: the second last reported, whether the next position follows a seek, and
 * whether the demo's end was already remembered (as its start) so `endSession` leaves it alone. */
let reportedSecond: number | null = null
let reportNextPosition = false
let finishedReported = false
/** Where a restored session was asked to start; stands in for the position until the first
 * position event, so leaving before the start seek lands keeps the saved position. */
let requestedStartMs: number | null = null

function resetLastDemoReporting(startAtMs: number | null): void {
  reportedSecond = null
  reportNextPosition = false
  finishedReported = false
  requestedStartMs = startAtMs
}

/** Remembers where an integrated session is; `positionMs` overrides the player's last position. */
function reportLastDemo(positionMs?: number): void {
  const session = usePlaybackStore.getState().session
  if (session?.kind !== 'integrated' || session.demoId === null) return
  if (session.installationId === undefined || session.playerView === null) return
  useLastDemoStore.getState().remember({
    demoId: session.demoId,
    installationId: session.installationId,
    positionMs: Math.max(
      0,
      Math.round(
        positionMs ??
          (reportedSecond === null && requestedStartMs !== null
            ? requestedStartMs
            : session.playerView.positionMs),
      ),
    ),
    povClientNum: session.playerView.pov?.clientNum ?? null,
  })
}

/** A demo played to its end is remembered at its start, and `endSession` keeps that. */
function reportFinishedDemo(): void {
  if (finishedReported) return
  reportLastDemo(0)
  finishedReported = true
}

function clearTimers(): void {
  for (const t of timers) clearTimeout(t)
  timers = new Set()
}

function unsubscribeAll(): void {
  for (const off of unsubscribers) off()
  unsubscribers = []
}

type SetState = (fn: (s: PlaybackStoreState) => Partial<PlaybackStoreState>) => void

/** Applies `fn` to the session's optimistic state and recomputes `waiting`. */
function update(
  set: SetState,
  fn: (o: OptimisticTimeline) => OptimisticTimeline,
  dropStale = false,
): void {
  set((s) => {
    if (s.session === null) return s
    const now = Date.now()
    let optimistic = fn(s.session.optimistic)
    if (dropStale) optimistic = giveUp(optimistic, now)
    return { session: { ...s.session, optimistic, waiting: waiting(optimistic, now) } }
  })
}

/**
 * The engine reports a pause change after the position of the same sample, so the view takes it
 * at once instead of on the next position; that position's stale pause reads as a stale readback.
 */
function applyEnginePaused(set: SetState, paused: boolean): void {
  set((s) => {
    const view = s.session?.view
    if (s.session === null || !view || view.paused === paused) return s
    const now = Date.now()
    const next = { ...view, paused }
    const optimistic = applyReadback(s.session.optimistic, next, now)
    return {
      session: { ...s.session, view: next, optimistic, waiting: waiting(optimistic, now) },
    }
  })
}

/** Re-evaluates `waiting` at +1 s and gives up stale chains at +5 s after a command was sent. */
function scheduleReevaluation(set: SetState): void {
  const at = (ms: number, dropStale: boolean): void => {
    const t = setTimeout(() => {
      timers.delete(t)
      update(set, (o) => o, dropStale)
    }, ms)
    timers.add(t)
  }
  at(WAITING_AFTER_MS, false)
  at(GIVE_UP_AFTER_MS, true)
}

export const usePlaybackStore = create<PlaybackStoreState>((set, get) => ({
  session: null,
  stageArmed: false,
  stageRect: null,
  stageReason: null,
  stageReasonIsNotice: false,
  integratedPhase: null,
  armStage: () => set({ stageArmed: true }),
  disarmStage: () =>
    set({
      stageArmed: false,
      stageRect: null,
      stageReason: null,
      stageReasonIsNotice: false,
    }),
  setStageRect: (rect) =>
    set((s) => {
      const p = s.stageRect
      if (p === rect) return s
      if (
        p &&
        rect &&
        p.x === rect.x &&
        p.y === rect.y &&
        p.width === rect.width &&
        p.height === rect.height
      )
        return s
      return { stageRect: rect }
    }),
  setStageReason: (reason) =>
    set({
      stageReason: reason,
      stageReasonIsNotice: false,
    }),
  setIntegratedPhase: (phase) =>
    set((s) => (s.session?.kind === 'integrated' ? { integratedPhase: phase } : s)),
  beginSession: (demoName, knownDurationMs, demo) => {
    unsubscribeAll()
    clearTimers()
    disposePlayer()
    resetLastDemoReporting(demo?.startAtS !== undefined ? Math.round(demo.startAtS * 1000) : null)
    const optimistic = createTimeline({ view: null, durationMs: knownDurationMs }, Date.now())
    const integrated = demo?.kind === 'integrated'
    // Created before the display subscription below: both listen to the display event.
    const next = createDemoPlayer(integrated ? 'integrated' : 'engine')
    // Idempotent; 'loaded' usually finds the read answered, else it waits for it.
    const hudLoad = integrated ? useHudOptionsStore.getState().load() : null
    set({
      // An integrated session has no armStage call of its own: the canvas needs the stage.
      ...(integrated ? { stageArmed: true } : {}),
      // Loading from the click on: the canvas mounts before the engine reports 'loading', and the
      // stage must never show a bare canvas first.
      integratedPhase: integrated ? 'loading' : null,
      session: {
        demoName,
        demoId: demo?.id ?? null,
        ...(demo?.installationId !== undefined ? { installationId: demo.installationId } : {}),
        archived: demo?.archived ?? false,
        pendingSeekS: integrated ? null : (demo?.startAtS ?? null),
        knownDurationMs,
        view: null,
        playerView: null,
        speed: 1,
        volume: { percent: 100, muted: false },
        liveHud: null,
        fullscreen: false,
        kind: demo?.kind ?? 'engine',
        mode: 'preview',
        cinemaAvailability: { available: true },
        controlsUnavailable: demo?.controlsUnavailable ?? null,
        capabilities: next.capabilities,
        stopping: false,
        optimistic,
        waiting: new Set(),
      },
    })
    player = next
    hudThrottle = createHudThrottle({
      now: () => performance.now(),
      setTimer: (fn, ms) => setTimeout(fn, ms),
      clearTimer: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
      onEmit: (liveHud) =>
        set((s) => (s.session === null ? s : { session: { ...s.session, liveHud } })),
    })
    let loaded = false
    const fold = (event: PlayerEvent): void =>
      set((s) => {
        if (s.session === null) return s
        const playerView = reducePlayerView(s.session.playerView, event)
        return { session: { ...s.session, playerView, view: mirrorOf(playerView) } }
      })
    const reportOnEvent = (event: PlayerEvent): void => {
      if (finishedReported) return
      if (event.kind === 'position') {
        const second = Math.floor(event.positionMs / 1000)
        if (!reportNextPosition && second === reportedSecond) return
        reportNextPosition = false
        reportedSecond = second
        reportLastDemo()
      } else if (event.kind === 'paused' || event.kind === 'pov') {
        reportLastDemo()
      }
    }
    const applyRememberedHud = (): void => {
      const remembered = useHudOptionsStore.getState().options.integrated
      // The engine's crosshair cvar starts at the config's value, so the choice is always sent.
      const diff = {
        ...hudDiffFromDefaults('integrated', remembered),
        crosshair: remembered.crosshair,
      }
      void next.send({ kind: 'setHud', options: diff })
    }
    const onIntegratedEvent = (event: PlayerEvent): void => {
      switch (event.kind) {
        case 'ready': {
          const { capabilities } = event
          set((s) => (s.session === null ? s : { session: { ...s.session, capabilities } }))
          return
        }
        case 'loading':
          get().setIntegratedPhase('loading')
          return
        case 'loaded':
          loaded = true
          get().setIntegratedPhase('playing')
          fold(event)
          if (useHudOptionsStore.getState().loaded) applyRememberedHud()
          else void hudLoad?.then(() => player === next && applyRememberedHud())
          return
        case 'finished':
          get().setIntegratedPhase('finished')
          fold(event)
          reportFinishedDemo()
          return
        case 'error':
          if (loaded) {
            fold(event)
            // The canvas overlay already shows a lost GPU context.
            if (event.key !== 'replays.integrated.error.gpuLost') {
              get().setStageReason({
                key: event.key,
                ...(event.params ? { params: event.params } : {}),
              })
            }
            return
          }
          get().setIntegratedPhase('failed')
          get().setStageReason({
            key: event.key,
            ...(event.params ? { params: event.params } : {}),
          })
          return
        case 'ended':
          get().endSession()
          return
        case 'hud':
          hudThrottle?.push(event.stats)
          return
        case 'volume': {
          const volume = { percent: event.percent, muted: event.muted }
          set((s) => (s.session === null ? s : { session: { ...s.session, volume } }))
          return
        }
        default:
          fold(event)
          if (loaded) reportOnEvent(event)
      }
    }
    const onEvent = (event: PlayerEvent): void => {
      switch (event.kind) {
        case 'ready': {
          const { capabilities } = event
          set((s) => (s.session === null ? s : { session: { ...s.session, capabilities } }))
          return
        }
        case 'position':
          get().applyPosition(event.positionMs, event.durationMs, enginePaused)
          return
        case 'paused':
          enginePaused = event.paused
          if (event.paused !== null) applyEnginePaused(set, event.paused)
          return
        case 'finished':
          get().applyState('finished')
          return
        case 'ended':
          get().endSession()
          return
      }
    }
    unsubscribers = [
      next.subscribe(integrated ? onIntegratedEvent : onEvent),
      onPlaybackDisplay((p) => get().applyDisplay(p)),
    ]
    // The display event only fires on change; read the state the session starts in (cinema availability).
    // Main knows no integrated session, so there is no display state to read for one.
    if (integrated) {
      const { id, installationId, startAtS, startPaused } = demo
      void (async () => {
        const result = await sendCommand(
          {
            kind: 'load',
            demoId: id,
            installationId: installationId ?? '',
            ...(startAtS !== undefined ? { startAtMs: Math.round(startAtS * 1000) } : {}),
            ...(startPaused ? { startPaused: true } : {}),
          },
          () => Promise.resolve(fail('replays.playback.error.noSession')),
        )
        if (result !== null && get().session !== null) {
          get().setIntegratedPhase('failed')
          get().setStageReason(result)
        }
      })()
      return
    }
    void playbackDisplayRead()
      .then((result) => {
        if (result.ok && get().session !== null) get().applyDisplay(result.value)
      })
      .catch(() => {})
  },
  endSession: () => {
    // The window is the launcher's own: a session must not leave it fullscreen behind.
    if (get().session?.kind === 'integrated' && get().session?.mode === 'fullscreen') {
      void setWindowFullScreen(false).catch(() => {})
    }
    if (get().integratedPhase !== 'failed' && !finishedReported) reportLastDemo()
    unsubscribeAll()
    clearTimers()
    disposePlayer()
    set({
      session: null,
      stageArmed: false,
      stageRect: null,
      stageReason: null,
      stageReasonIsNotice: false,
      integratedPhase: null,
    })
  },
  retryIntegrated: async () => {
    const session = get().session
    if (session?.kind !== 'integrated' || session.demoId === null) return null
    const startAtMs = session.playerView?.positionMs
    // Cleared before the load is sent: its failure may arrive before the send resolves.
    const failedStart = get().integratedPhase === 'failed'
    if (failedStart) {
      get().setIntegratedPhase(null)
      get().setStageReason(null)
    }
    const refusal = await sendCommand(
      {
        kind: 'load',
        demoId: session.demoId,
        installationId: session.installationId ?? '',
        ...(startAtMs !== null && startAtMs !== undefined ? { startAtMs } : {}),
      },
      () => Promise.resolve(fail('replays.playback.error.noSession')),
    )
    if (failedStart && refusal !== null && get().session !== null) {
      get().setIntegratedPhase('failed')
      get().setStageReason(refusal)
    }
    return refusal
  },
  requestStop: async () => {
    const setStopping = (stopping: boolean): void =>
      set((s) => (s.session === null ? s : { session: { ...s.session, stopping } }))
    if (get().session?.kind === 'integrated') {
      // Disposing makes the player emit `ended` last, which ends the session.
      await player?.dispose()
      return null
    }
    setStopping(true)
    const error = await sendCommand({ kind: 'unload' }, () => playbackStop())
    if (error !== null) setStopping(false)
    return error
  },
  sendTimeline: async (action) => {
    // The game window is the launcher's to toggle; it has no chain and no readback.
    if (action.kind === 'fullscreen') {
      if (get().session?.kind === 'integrated') return get().setWindowFullscreen(true)
      try {
        const result = await playbackTimeline(action)
        return result.ok ? null : result.error
      } catch {
        return { key: 'replays.timeline.error' }
      }
    }
    const current = get().session
    if (current === null) return null
    if (current.kind === 'integrated') {
      const error = await sendCommand(toCommand(action), () => playbackTimeline(action))
      if (error !== null) return error
      if (action.kind === 'jump' || action.kind === 'seekTo') {
        reportNextPosition = true
        finishedReported = false
      }
      if (action.kind === 'speed' && get().session !== null) get().setSpeed(action.value)
      return null
    }
    const { state, id } = enqueue(current.optimistic, action, Date.now())
    update(set, () => state)
    scheduleReevaluation(set)
    const fail = (error: LocalizedMessage): LocalizedMessage => {
      update(set, (o) => refuse(o, id))
      return error
    }
    const error = await sendCommand(toCommand(action), () => playbackTimeline(action))
    if (error !== null) return fail(error)
    if (action.kind === 'speed') {
      update(set, (o) => confirmSpeed(o, id))
      if (get().session !== null) get().setSpeed(action.value)
    }
    return null
  },
  setSpeed: (speed) => set((s) => (s.session === null ? s : { session: { ...s.session, speed } })),
  setVolume: async (volume) => {
    set((s) => (s.session === null ? s : { session: { ...s.session, volume } }))
    const { percent, muted } = volume
    return sendCommand({ kind: 'setVolume', percent, muted }, () => playbackVolume(volume))
  },
  step: (frames) =>
    sendCommand({ kind: 'step', frames }, () =>
      Promise.resolve(fail('replays.playback.error.noSession')),
    ),
  stepPov: async (direction) => {
    const session = get().session
    if (session?.kind !== 'integrated' || !session.capabilities.pov) return null
    // From the engine-reported pov, never a pending request: two quick presses must not skip a player.
    const clientNum = adjacentPov(
      session.playerView?.players ?? [],
      session.playerView?.pov?.clientNum ?? null,
      direction,
    )
    if (clientNum === null) return null
    return sendCommand({ kind: 'setPov', clientNum }, () =>
      Promise.resolve(fail('replays.playback.error.noSession')),
    )
  },
  pause: () =>
    sendCommand({ kind: 'pause' }, () => {
      // No player to ask: main only toggles, so a demo the view already shows paused is left alone.
      const session = get().session
      return session === null || session.view?.paused === true
        ? Promise.resolve(ok(undefined))
        : playbackTimeline({ kind: 'togglePause' })
    }),
  sendConsole: (line) =>
    sendCommand(
      { kind: 'console', line },
      () => consoleSend(line),
      'replays.console.error.noSession',
    ),
  applyPosition: (positionMs, engineDurationMs, enginePaused = null) => {
    // Read inside `set`, so a position racing another one cannot send the seek twice.
    let seekS = null as number | null
    set((s) => {
      if (s.session === null || positionMs === null) return s
      seekS = s.session.pendingSeekS
      const view = reducePlaybackView(s.session.view, {
        positionMs,
        engineDurationMs,
        knownDurationMs: s.session.knownDurationMs,
        ended: s.session.view?.ended ?? false,
        enginePaused,
      })
      const now = Date.now()
      const optimistic = applyReadback(s.session.optimistic, view, now)
      return {
        session: {
          ...s.session,
          view,
          optimistic,
          waiting: waiting(optimistic, now),
          pendingSeekS: null,
        },
      }
    })
    if (seekS !== null) void get().sendTimeline({ kind: 'seekTo', seconds: seekS })
  },
  setCinema: async (enter) => {
    const current = get().session
    if (current?.kind === 'integrated') {
      if (!enter && current.mode === 'fullscreen') {
        const error = await get().setWindowFullscreen(false)
        if (error !== null) return error
      }
      set((s) =>
        s.session === null ? s : { session: { ...s.session, mode: enter ? 'cinema' : 'preview' } },
      )
      return null
    }
    try {
      const result = await playbackCinema(enter)
      return result.ok ? null : result.error
    } catch {
      return { key: 'replays.timeline.error' }
    }
  },
  setWindowFullscreen: async (enter) => {
    try {
      await setWindowFullScreen(enter)
    } catch {
      return { key: 'replays.timeline.error' }
    }
    set((s) =>
      s.session === null ? s : { session: { ...s.session, mode: enter ? 'fullscreen' : 'cinema' } },
    )
    return null
  },
  applyDisplay: (p) =>
    set((s) => {
      if (s.session === null) return s
      const mode: PlaybackMode = p.fullscreen ? 'fullscreen' : p.cinema ? 'cinema' : 'preview'
      const speed = p.speed ?? s.session.speed
      const cinemaAvailability = p.cinemaAvailability ?? s.session.cinemaAvailability
      const c = s.session
      const volume = p.volume ?? c.volume
      const controlsUnavailable =
        p.controlsUnavailable === undefined ? c.controlsUnavailable : p.controlsUnavailable
      // The display event's speed is authoritative: the optimistic timeline (what the speed select shows)
      // follows it unless a speed change of this window's own is still pending.
      const followSpeed = c.optimistic.speed === null && c.optimistic.confirmed.speed !== speed
      const notice = p.stageNotice
      const noticeChange =
        notice === undefined
          ? null
          : notice !== null
            ? { stageReason: notice, stageReasonIsNotice: true }
            : s.stageReasonIsNotice
              ? { stageReason: null, stageReasonIsNotice: false }
              : null
      const noticeSame =
        noticeChange === null ||
        (s.stageReasonIsNotice === noticeChange.stageReasonIsNotice &&
          JSON.stringify(s.stageReason) === JSON.stringify(noticeChange.stageReason))
      const same =
        noticeSame &&
        c.fullscreen === p.fullscreen &&
        c.mode === mode &&
        c.speed === speed &&
        c.volume.percent === volume.percent &&
        c.volume.muted === volume.muted &&
        !followSpeed &&
        JSON.stringify(c.controlsUnavailable) === JSON.stringify(controlsUnavailable) &&
        JSON.stringify(c.cinemaAvailability) === JSON.stringify(cinemaAvailability)
      if (same) return s
      const optimistic = followSpeed
        ? { ...c.optimistic, confirmed: { ...c.optimistic.confirmed, speed } }
        : c.optimistic
      return {
        ...(noticeChange ?? {}),
        session: {
          ...c,
          fullscreen: p.fullscreen,
          mode,
          speed,
          volume,
          cinemaAvailability,
          controlsUnavailable,
          optimistic,
        },
      }
    }),
  applyState: (state) => {
    if (state === 'ended') {
      get().endSession()
      return
    }
    if (state === 'finished') {
      reportFinishedDemo()
      set((s) => {
        if (s.session === null) return s
        const prev = s.session.view
        const view: PlaybackView = prev
          ? { ...prev, ended: true }
          : {
              positionMs: 0,
              durationMs: s.session.knownDurationMs,
              paused: false,
              ended: true,
              stillCount: 0,
            }
        return { session: { ...s.session, view } }
      })
    }
  },
}))

/** The session's one player, for the export, which has to drive its capture seam. */
export function getSessionPlayer(): DemoPlayer | null {
  return player
}
