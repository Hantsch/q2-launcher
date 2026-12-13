import { checkLine } from '@shared/replays/console-line'
import { hudCvarSettings } from '@shared/replays/hud-options'
import {
  INTEGRATED_CAPABILITIES,
  playerCommandSchema,
  type DemoPlayer,
  type PlayerCommand,
  type PlayerEvent,
  type PovInfo,
} from '@shared/replays/player-api'
import { fail, ok, type Outcome } from '@shared/types'
import { engineLoader } from './engine-loader'
import { createEngineCapture, type EngineCapture } from './engine-capture'
import { runConsole, type EngineHost, type RawEngineModule } from './engine-module'
import { FORMAT_BITS, STATE_VERSION, readState, type EngineState } from './engine-state'
import { mapEngineError } from './errors'
import {
  flushIntegratedAudio,
  holdIntegratedAudio,
  onEngineLost,
  pauseIntegratedAudio,
  playIntegrated,
  setIntegratedVolume,
  stopIntegrated,
  type IntegratedHooks,
} from './integrated-session'

const NO_SESSION = 'replays.playback.error.noSession'
const INVALID_COMMAND = 'replays.playback.error.invalidCommand'
const STEP_WHILE_PLAYING = 'replays.player.error.stepWhilePlaying'
const POV_NEEDS_MVD2 = 'replays.player.error.povNeedsMvd2'
const BUSY_EXPORTING = 'replays.player.error.busyExporting'
const ENGINE_START_FAILED = 'replays.integrated.error.engineStartFailed'
const ENGINE_OUTDATED = 'replays.integrated.error.engineOutdated'
const GPU_LOST = 'replays.integrated.error.gpuLost'

const DEMO_FINISHED = 3
const POSITION_INTERVAL_MS = 100
// A dm2 server frame is 100 ms, so one step is one relative seek of that size.
const STEP_MS = 100

export interface IntegratedPlayerDeps {
  now(): number
  requestFrame(callback: () => void): number
  cancelFrame(id: number): void
  loadEngine(): Promise<EngineHost>
  /** Drops the engine instance, so the next `loadEngine` builds a fresh one. */
  discardEngine(): void
  play(args: { demoId: string; installationId: string }, hooks: IntegratedHooks): Promise<void>
  stop(): Promise<void>
  durationOf(demoId: string): number | null
  /** The GL context is gone: nothing may call into the module again. */
  onLost(listener: () => void): () => void
  /** Tells main to stop (false: resume) throttling the window while frames are captured. */
  setExportThrottle(active: boolean): Promise<unknown>
}

export type IntegratedPlayer = Omit<DemoPlayer, 'send'> & {
  /** The engine answers in-process: every outcome is known synchronously. */
  send(command: PlayerCommand): Outcome<void>
  latestPosition(): number | null
  /** The step-mode capture seam for the export controller; not part of `DemoPlayer`. */
  capture(): EngineCapture
}

const defaultDeps: IntegratedPlayerDeps = {
  now: () => performance.now(),
  requestFrame: (callback) => requestAnimationFrame(() => callback()),
  cancelFrame: (id) => cancelAnimationFrame(id),
  loadEngine: () => engineLoader.load(),
  discardEngine: () => engineLoader.discard(),
  play: playIntegrated,
  stop: stopIntegrated,
  durationOf: () => null,
  onLost: onEngineLost,
  // Loaded on use: the bridge throws at import time where there is no preload.
  setExportThrottle: async (active) => {
    const { invoke } = await import('../../../lib/bridge')
    return invoke('window:exportThrottle', { active })
  },
}

type Control = Exclude<PlayerCommand, { kind: 'load' | 'unload' }>

const povOf = (s: EngineState): PovInfo | null =>
  s.povClient >= 0 ? { clientNum: s.povClient, name: s.povName } : null

const samePlayers = (a: PovInfo[], b: PovInfo[]): boolean =>
  a.length === b.length && a.every((p, i) => p.clientNum === b[i].clientNum && p.name === b[i].name)

const engineSupportsPlayer = (s: EngineState): boolean =>
  s.version === STATE_VERSION &&
  INTEGRATED_CAPABILITIES.formats.every((format) => (s.formats & FORMAT_BITS[format]) !== 0)

const sameStats = (a: EngineState['stats'], b: EngineState['stats']): boolean =>
  a.every((v, i) => v === b[i])

/**
 * The integrated `DemoPlayer`: it owns the engine's frame loop (the host loop is paused) and turns
 * changes of the engine's state struct into player events. (story 296)
 */
export function createIntegratedPlayer(
  overrides: Partial<IntegratedPlayerDeps> = {},
): IntegratedPlayer {
  const deps: IntegratedPlayerDeps = { ...defaultDeps, ...overrides }
  const listeners = new Set<(event: PlayerEvent) => void>()
  // Bumped by every load and by the end: hooks and engine loads of an older load see a stale
  // generation and do nothing, so a late onPlaying never emits or seeks into a newer session.
  let generation = 0
  let accepted = false
  let playStarted = false
  let closed = false
  let capturing = false
  let ended = false
  let ending: Promise<void> | null = null
  let module: RawEngineModule | null = null
  let engineHost: EngineHost | null = null
  // This player asked the loader for an instance and has not dropped it yet. Dropped only
  // synchronously, so a discard can never reach an instance a later session loaded. (story 374)
  let holdsEngine = false
  let frame: number | null = null
  // The last read struct while a demo is loaded; null means nothing is diffed.
  let snapshot: EngineState | null = null
  let durationMs: number | null = null
  let latest: number | null = null
  let lastPosition: { at: number; positionMs: number } | null = null
  // A seek or step was sent: the next diffed frame reports its position past the throttle.
  let positionDue = false

  const emit = (event: PlayerEvent): void => {
    if (ended) return
    for (const listener of [...listeners]) listener(event)
  }

  const live = (gen: number): boolean => gen === generation && !closed

  // The wasm heap and the game data in MEMFS are freed only once nothing holds the instance.
  const dropEngine = (): void => {
    snapshot = null
    module = null
    engineHost = null
    if (!holdsEngine) return
    holdsEngine = false
    deps.discardEngine()
  }

  const diff = (prev: EngineState, s: EngineState, at: number): void => {
    if (s.paused !== prev.paused) {
      pauseIntegratedAudio(s.paused !== 0)
      emit({ kind: 'paused', paused: s.paused !== 0 })
    }
    if (s.seeking !== prev.seeking) emit({ kind: 'seeking', active: s.seeking !== 0 })
    if (s.speed !== prev.speed) emit({ kind: 'speed', value: s.speed })
    if (s.map !== prev.map && s.map !== '') emit({ kind: 'map', map: s.map })
    if (s.povClient !== prev.povClient || s.povName !== prev.povName) {
      const pov = povOf(s)
      if (pov) emit({ kind: 'pov', pov })
    }
    if (!samePlayers(s.players, prev.players)) emit({ kind: 'players', players: s.players })
    if (!sameStats(s.stats, prev.stats)) {
      const [health, armor, ammo, frags] = s.stats
      emit({ kind: 'hud', stats: { health, armor, ammo, frags } })
    }
    if (s.errorSeq > prev.errorSeq) emit(mapEngineError(s.error, s.demoState))
    // Compared with the last emitted value, not the last read one: a change swallowed by the
    // throttle still goes out on a later frame.
    const due = positionDue
    positionDue = false
    if (
      lastPosition !== null &&
      s.positionMs !== lastPosition.positionMs &&
      (due || at - lastPosition.at >= POSITION_INTERVAL_MS)
    ) {
      lastPosition = { at, positionMs: s.positionMs }
      emit({ kind: 'position', positionMs: s.positionMs, durationMs })
    }
    if (s.demoState === DEMO_FINISHED && prev.demoState !== DEMO_FINISHED) {
      emit({ kind: 'finished' })
    }
  }

  const tick = (): void => {
    frame = null
    const mod = module
    // A callback that fires after its cancel, or while stop is awaited, must not step the engine.
    if (closed || !mod || capturing) return
    const at = deps.now()
    // `_q2l_frame` takes absolute real time like the host loop it replaces; a throw stops the loop
    // and is reported once, so a frozen picture never goes unexplained.
    try {
      mod._q2l_frame(Math.floor(at))
    } catch (error) {
      // An aborted wasm module throws on every later call: it is dropped before anyone hears of the
      // error, so neither this loop nor the next load can reach it again. (story 312)
      const demoState = snapshot?.demoState ?? 0
      dropEngine()
      emit(mapEngineError(error instanceof Error ? error.message : String(error), demoState))
      return
    }
    // Rescheduled before any listener runs, so a dispose from a listener cancels this request.
    frame = deps.requestFrame(tick)
    if (snapshot === null) return
    const s = readState(mod.HEAPU8, mod._q2l_state())
    latest = s.positionMs
    if (s.frameSeq === snapshot.frameSeq) return
    const prev = snapshot
    snapshot = s
    diff(prev, s, at)
  }

  // A lost context ends the loop for good: the module is unusable until a new load. `latest` is
  // kept, so a retry can load again with `startAtMs` where the demo stopped. (story 312)
  const unsubscribeLost = deps.onLost(() => {
    if (frame !== null) deps.cancelFrame(frame)
    frame = null
    const wasLoaded = snapshot !== null
    module = null
    engineHost = null
    snapshot = null
    // The loader already dropped the lost instance; a later discard could only hit a newer one.
    holdsEngine = false
    if (!wasLoaded) return
    emit({ kind: 'paused', paused: true })
    emit({ kind: 'error', key: GPU_LOST })
  })

  const startLoop = (): void => {
    if (frame === null) frame = deps.requestFrame(tick)
  }

  // `errorBase` is the engine's error_seq just before the demo command: a higher one at onPlaying is
  // an error the command itself raised (a missing map), which the play never got past.
  const hooksFor = (
    gen: number,
    startAtMs: number | undefined,
    errorBase: number,
  ): IntegratedHooks => ({
    onLoading: () => {
      if (live(gen)) emit({ kind: 'loading', progress: null })
    },
    onVolume: ({ percent, muted }) => {
      if (live(gen)) emit({ kind: 'volume', percent, muted })
    },
    onPlaying: () => {
      const mod = module
      if (!live(gen) || !mod) return
      const s = readState(mod.HEAPU8, mod._q2l_state())
      if (!engineSupportsPlayer(s)) {
        emit({ kind: 'error', key: ENGINE_OUTDATED })
        return
      }
      if (s.errorSeq > errorBase) {
        emit(mapEngineError(s.error, s.demoState))
        return
      }
      snapshot = s
      latest = s.positionMs
      // The loaded position counts as emitted; only a later change is a position event.
      lastPosition = { at: Number.NEGATIVE_INFINITY, positionMs: s.positionMs }
      emit({ kind: 'loaded', map: s.map, durationMs, pov: povOf(s) })
      // A demo loaded paused has no later pause change to report, so its first state says so.
      if (s.paused !== 0) {
        pauseIntegratedAudio(true)
        emit({ kind: 'paused', paused: true })
      }
      if (s.players.length > 0) emit({ kind: 'players', players: s.players })
      if (startAtMs !== undefined && live(gen)) {
        mod._q2l_seek(1, startAtMs)
        flushIntegratedAudio()
        // 'loaded' carries no position and the state read above can already hold the target (a
        // state published before the demo command), so the start position is reported on the next
        // frame either way: a paused demo never moves its clock to report it later. (story 375)
        lastPosition = { at: Number.NEGATIVE_INFINITY, positionMs: Number.NaN }
      }
    },
    onRefused: ({ key, params }) => {
      if (!live(gen)) return
      emit(
        params
          ? {
              kind: 'error',
              key,
              params: Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)])),
            }
          : { kind: 'error', key },
      )
    },
    // The end comes from the state struct's demo_state, read once per frame.
    onFinished: () => {},
  })

  const load = (command: Extract<PlayerCommand, { kind: 'load' }>): Outcome<void> => {
    const gen = ++generation
    accepted = true
    snapshot = null
    latest = null
    lastPosition = null
    positionDue = false
    durationMs = deps.durationOf(command.demoId)
    emit({ kind: 'ready', mode: 'integrated', capabilities: INTEGRATED_CAPABILITIES })
    holdsEngine = true
    deps.loadEngine().then(
      (host) => {
        if (!live(gen)) return
        // One owner of `_q2l_frame`: two loops would step the engine twice per animation frame.
        host.pauseLoop()
        module = host.module
        engineHost = host
        // Paused before the first frame and before audio, so the demo opens on a still picture.
        if (command.startPaused) host.module._q2l_set_paused(1)
        startLoop()
        playStarted = true
        const errorBase = readState(host.module.HEAPU8, host.module._q2l_state()).errorSeq
        void deps.play(
          { demoId: command.demoId, installationId: command.installationId },
          hooksFor(gen, command.startAtMs, errorBase),
        )
      },
      () => {
        if (live(gen)) emit({ kind: 'error', key: ENGINE_START_FAILED })
      },
    )
    return ok(undefined)
  }

  const end = (): Promise<void> => {
    if (ending) return ending
    closed = true
    unsubscribeLost()
    generation += 1
    if (frame !== null) deps.cancelFrame(frame)
    frame = null
    // Before the first await: a Play replacing this session loads in the same tick and must build
    // a fresh instance. The stop below tolerates the torn-down module. (story 374)
    dropEngine()
    // `ended` can fire before the IIFE returns, so a re-entrant `end()` needs a promise already.
    let settled: () => void = () => {}
    ending = new Promise<void>((resolve) => (settled = resolve))
    void (async () => {
      if (playStarted) {
        try {
          await deps.stop()
        } catch {
          // Stop never throws by contract; `ended` must come last either way.
        }
      }
      if (accepted) emit({ kind: 'ended' })
      ended = true
      listeners.clear()
      settled()
    })()
    return ending
  }

  const isPaused = (): boolean => (snapshot?.paused ?? 0) !== 0

  const control = (mod: RawEngineModule, command: Control): Outcome<void> => {
    switch (command.kind) {
      case 'play':
        mod._q2l_set_paused(0)
        break
      case 'pause':
        mod._q2l_set_paused(1)
        break
      case 'togglePause':
        mod._q2l_set_paused(isPaused() ? 0 : 1)
        break
      case 'seek': {
        const { target } = command
        positionDue = true
        if (target.kind === 'relative') mod._q2l_seek(0, target.ms)
        else if (target.kind === 'absolute') mod._q2l_seek(1, target.ms)
        else mod._q2l_seek(2, target.percent)
        flushIntegratedAudio()
        break
      }
      case 'setSpeed':
        mod._q2l_set_speed(command.value)
        break
      case 'step':
        if (!isPaused()) return fail(STEP_WHILE_PLAYING)
        positionDue = true
        mod._q2l_seek(0, command.frames * STEP_MS)
        flushIntegratedAudio()
        break
      case 'setVolume':
        setIntegratedVolume({ percent: command.percent, muted: command.muted })
        break
      case 'setHud': {
        const settings = hudCvarSettings(command.options)
        if (!settings.ok) return settings
        for (const { name, value } of settings.value) {
          mod.ccall('q2l_set_cvar', null, ['string', 'string'], [name, value])
        }
        break
      }
      case 'setPov': {
        if (!snapshot || snapshot.mvd === 0) return fail(POV_NEEDS_MVD2)
        if (!snapshot.players.some((p) => p.clientNum === command.clientNum))
          return fail(INVALID_COMMAND)
        mod._q2l_set_pov(command.clientNum)
        break
      }
      case 'console':
        if (!checkLine(command.line).ok) return fail(INVALID_COMMAND)
        runConsole(mod, command.line)
        break
    }
    return ok(undefined)
  }

  const capture = createEngineCapture({
    module: () => module,
    isReady: () => !closed && snapshot !== null && module !== null,
    setActive: (active) => {
      capturing = active
    },
    haltLoop: () => {
      if (frame !== null) deps.cancelFrame(frame)
      frame = null
    },
    resumeLoop: () => {
      if (!closed && module) startLoop()
    },
    setThrottle: deps.setExportThrottle,
    holdAudio: holdIntegratedAudio,
    lockBuffer: () => engineHost?.lockBuffer(),
    unlockBuffer: () => engineHost?.unlockBuffer(),
  })

  return {
    mode: 'integrated',
    capabilities: INTEGRATED_CAPABILITIES,
    send(command) {
      if (closed) return fail(NO_SESSION)
      if (capturing) return fail(BUSY_EXPORTING)
      if (!playerCommandSchema.safeParse(command).success) return fail(INVALID_COMMAND)
      if (command.kind === 'load') return load(command)
      if (command.kind === 'unload') {
        if (!accepted) return fail(NO_SESSION)
        void end()
        return ok(undefined)
      }
      if (snapshot === null || module === null) return fail(NO_SESSION)
      return control(module, command)
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    // Closing stays synchronous unless a capture has to end first; a failed end must not leak the session.
    dispose: () => {
      if (!capture.isActive()) return end()
      // The capture's engine calls all run before its first await, so the engine leaves the loader
      // now and a Play replacing this session never gets the instance this end drops. (story 374)
      const captureEnded = capture.end().catch(() => undefined)
      dropEngine()
      return captureEnded.then(end)
    },
    latestPosition: () => latest,
    capture: () => capture,
  }
}
