import {
  ENGINE_MODE_CAPABILITIES,
  R1Q2_CAPABILITIES,
  playerCommandSchema,
  unavailableReason,
  type DemoPlayer,
  type PlayerCapabilities,
  type PlayerCommand,
  type PlayerEvent,
  type PlayerFeature,
} from '@shared/replays/player-api'
import type { TimelineAction } from '@shared/replays/timeline'
import type {
  ReplaysPlaybackDisplay,
  ReplaysPlaybackPosition,
  ReplaysPlaybackState,
} from '@shared/modules/replays'
import { fail, ok, type Outcome } from '@shared/types'
import {
  consoleSend,
  onPlaybackDisplay,
  onPlaybackPosition,
  onPlaybackState,
  playbackStop,
  playbackTimeline,
  playbackVolume,
} from '../client'

export interface NativePlayerClient {
  playbackTimeline(action: TimelineAction): Promise<Outcome<void>>
  playbackVolume(volume: { percent: number; muted: boolean }): Promise<Outcome<void>>
  consoleSend(line: string): Promise<Outcome<void>>
  playbackStop(): Promise<Outcome<void>>
  onPlaybackPosition(listener: (payload: ReplaysPlaybackPosition) => void): () => void
  onPlaybackState(listener: (payload: ReplaysPlaybackState) => void): () => void
  onPlaybackDisplay(listener: (payload: ReplaysPlaybackDisplay) => void): () => void
}

export const nativePlayerClient: NativePlayerClient = {
  playbackTimeline,
  playbackVolume,
  consoleSend,
  playbackStop,
  onPlaybackPosition,
  onPlaybackState,
  onPlaybackDisplay,
}

export interface NativePlayerDeps {
  client: NativePlayerClient
  launch: (req: {
    demoId: string
    installationId: string
    startAtS?: number
  }) => Promise<Outcome<void>>
}

type JumpDelta = Extract<TimelineAction, { kind: 'jump' }>['deltaS']

/** Relative seeks the engine has a native jump for; any other delta is computed from the position. */
const JUMP_MS = new Set([10_000, -10_000, 60_000, -60_000])

export function createNativePlayer(deps: NativePlayerDeps): DemoPlayer {
  const { client } = deps
  const listeners = new Set<(event: PlayerEvent) => void>()
  let capabilities: PlayerCapabilities = ENGINE_MODE_CAPABILITIES
  let readySent = false
  let ended = false
  let expectedPaused = false
  let lastEmittedPaused: boolean | null = null
  let lastEmittedSpeed: number | null = null
  let lastPositionMs: number | null = null
  let lastDurationMs: number | null = null
  const offs: Array<() => void> = []

  const emit = (event: PlayerEvent): void => {
    if (ended && event.kind !== 'ended') return
    for (const listener of [...listeners]) listener(event)
  }

  const run = (call: () => Promise<Outcome<void>>): Outcome<void> => {
    call().then(
      (outcome) => {
        if (outcome.ok) return
        const { key, params } = outcome.error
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
      () => emit({ kind: 'error', key: 'replays.timeline.error' }),
    )
    return ok(undefined)
  }

  const timeline = (action: TimelineAction): Outcome<void> =>
    run(() => client.playbackTimeline(action))

  const gated = (feature: PlayerFeature, act: () => Outcome<void>): Outcome<void> => {
    const reason = unavailableReason(capabilities, feature)
    return reason ? fail(reason) : act()
  }

  const togglePause = (): Outcome<void> => {
    const result = timeline({ kind: 'togglePause' })
    expectedPaused = !expectedPaused
    return result
  }

  const seek = (target: Extract<PlayerCommand, { kind: 'seek' }>['target']): Outcome<void> => {
    if (target.kind === 'absolute') {
      return timeline({ kind: 'seekTo', seconds: Math.max(0, Math.round(target.ms / 1000)) })
    }
    if (target.kind === 'relative') {
      if (JUMP_MS.has(target.ms)) {
        return timeline({ kind: 'jump', deltaS: (target.ms / 1000) as JumpDelta })
      }
      if (lastPositionMs === null) return fail('replays.player.error.notSeekableYet')
      return timeline({
        kind: 'seekTo',
        seconds: Math.max(0, Math.round((lastPositionMs + target.ms) / 1000)),
      })
    }
    if (lastDurationMs === null) return fail('replays.player.error.notSeekableYet')
    return timeline({
      kind: 'seekTo',
      seconds: Math.round(((target.percent / 100) * lastDurationMs) / 1000),
    })
  }

  const dispatch = (command: PlayerCommand): Outcome<void> => {
    switch (command.kind) {
      case 'load': {
        const { demoId, installationId, startAtMs } = command
        const req = { demoId, installationId }
        return run(() =>
          deps.launch(
            startAtMs === undefined ? req : { ...req, startAtS: Math.round(startAtMs / 1000) },
          ),
        )
      }
      case 'togglePause':
        return togglePause()
      case 'pause':
        return expectedPaused ? ok(undefined) : togglePause()
      case 'play':
        return expectedPaused ? togglePause() : ok(undefined)
      case 'seek':
        return gated('seek', () => seek(command.target))
      case 'setSpeed':
        return gated('speed', () => timeline({ kind: 'speed', value: command.value }))
      case 'setVolume':
        return gated('volume', () =>
          run(() => client.playbackVolume({ percent: command.percent, muted: command.muted })),
        )
      case 'setHud':
        return gated('hud', () => fail('replays.player.error.notImplemented'))
      case 'setPov':
        return fail('replays.player.error.notImplemented')
      case 'step':
        return gated('step', () => fail('replays.player.error.notImplemented'))
      case 'console':
        return run(() => client.consoleSend(command.line))
      case 'unload':
        return run(() => client.playbackStop())
    }
  }

  const detach = (): void => {
    for (const off of offs.splice(0)) off()
  }

  offs.push(
    client.onPlaybackPosition((p) => {
      if (p.positionMs !== null) {
        lastPositionMs = p.positionMs
        lastDurationMs = p.durationMs
        emit({ kind: 'position', positionMs: p.positionMs, durationMs: p.durationMs })
      }
      if (p.paused !== null) {
        expectedPaused = p.paused
        if (p.paused !== lastEmittedPaused) {
          lastEmittedPaused = p.paused
          emit({ kind: 'paused', paused: p.paused })
        }
      }
    }),
    client.onPlaybackState((s) => {
      if (s.state === 'finished') emit({ kind: 'finished' })
      if (s.state === 'ended') {
        emit({ kind: 'ended' })
        ended = true
        detach()
      }
    }),
    client.onPlaybackDisplay((d) => {
      const next = d.controlsUnavailable ? R1Q2_CAPABILITIES : ENGINE_MODE_CAPABILITIES
      if (!readySent || next !== capabilities) {
        readySent = true
        capabilities = next
        emit({ kind: 'ready', mode: 'engine', capabilities })
      }
      if (d.speed !== lastEmittedSpeed) {
        lastEmittedSpeed = d.speed
        emit({ kind: 'speed', value: d.speed })
      }
    }),
  )

  return {
    mode: 'engine',
    get capabilities() {
      return capabilities
    },
    send(command) {
      if (ended) return fail('replays.playback.error.noSession')
      if (!playerCommandSchema.safeParse(command).success) {
        return fail('replays.player.error.invalidCommand')
      }
      return dispatch(command)
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    dispose() {
      detach()
      listeners.clear()
      return Promise.resolve()
    },
  }
}
