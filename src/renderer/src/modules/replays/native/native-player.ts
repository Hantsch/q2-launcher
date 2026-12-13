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
import { hudConsoleLines } from '@shared/replays/hud-options'
import { JUMP_STEP_S, PAGE_STEP_S, type TimelineAction } from '@shared/replays/timeline'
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
  playbackDisplayRead,
  playbackStop,
  playbackTimeline,
  playbackVolume,
} from '../client'

export interface NativePlayerClient {
  playbackTimeline(action: TimelineAction): Promise<Outcome<void>>
  playbackVolume(volume: { percent: number; muted: boolean }): Promise<Outcome<void>>
  consoleSend(line: string): Promise<Outcome<void>>
  playbackStop(): Promise<Outcome<void>>
  playbackDisplayRead(): Promise<Outcome<ReplaysPlaybackDisplay>>
  onPlaybackPosition(listener: (payload: ReplaysPlaybackPosition) => void): () => void
  onPlaybackState(listener: (payload: ReplaysPlaybackState) => void): () => void
  onPlaybackDisplay(listener: (payload: ReplaysPlaybackDisplay) => void): () => void
}

export const nativePlayerClient: NativePlayerClient = {
  playbackTimeline,
  playbackVolume,
  consoleSend,
  playbackStop,
  playbackDisplayRead,
  onPlaybackPosition,
  onPlaybackState,
  onPlaybackDisplay,
}

type Sent = Outcome<void> | Promise<Outcome<void>>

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
const JUMP_MS = new Set([JUMP_STEP_S, PAGE_STEP_S].flatMap((s) => [s * 1000, -s * 1000]))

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

  // Main's refusal is both resolved (the sender rolls back) and emitted (listeners see the error).
  const run = (
    call: () => Promise<Outcome<void>>,
    thrownKey = 'replays.timeline.error',
  ): Promise<Outcome<void>> =>
    call().then(
      (outcome) => {
        if (outcome.ok) return outcome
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
        return outcome
      },
      () => {
        emit({ kind: 'error', key: thrownKey })
        return fail(thrownKey)
      },
    )

  const timeline = (action: TimelineAction): Promise<Outcome<void>> =>
    run(() => client.playbackTimeline(action))

  const gated = (feature: PlayerFeature, act: () => Sent): Sent => {
    const reason = unavailableReason(capabilities, feature)
    return reason ? fail(reason) : act()
  }

  const togglePause = (): Sent => {
    const result = timeline({ kind: 'togglePause' })
    expectedPaused = !expectedPaused
    return result
  }

  const seek = (target: Extract<PlayerCommand, { kind: 'seek' }>['target']): Sent => {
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

  const dispatch = (command: PlayerCommand): Sent => {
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
        return gated('hud', () => {
          const lines = hudConsoleLines(command.options)
          if (!lines.ok) return lines
          return run(async () => {
            for (const line of lines.value) {
              const sent = await client.consoleSend(line)
              if (!sent.ok) return sent
            }
            return ok(undefined)
          }, 'replays.console.error.noSession')
        })
      case 'setPov':
        return fail('replays.player.error.notImplemented')
      case 'step':
        return gated('step', () => fail('replays.player.error.notImplemented'))
      case 'console':
        return run(() => client.consoleSend(command.line), 'replays.console.error.noSession')
      case 'unload':
        return run(() => client.playbackStop())
    }
  }

  let detached = false
  const detach = (): void => {
    detached = true
    for (const off of offs.splice(0)) off()
  }

  function applyDisplay(d: ReplaysPlaybackDisplay): void {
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
  }

  offs.push(
    client.onPlaybackPosition((p) => {
      if (p.positionMs !== null) {
        lastPositionMs = p.positionMs
        lastDurationMs = p.durationMs
        emit({ kind: 'position', positionMs: p.positionMs, durationMs: p.durationMs })
      }
      if (p.paused !== null) expectedPaused = p.paused
      if (p.paused !== lastEmittedPaused && (p.paused !== null || lastEmittedPaused !== null)) {
        lastEmittedPaused = p.paused
        emit({ kind: 'paused', paused: p.paused })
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
    client.onPlaybackDisplay(applyDisplay),
  )
  // Main pushes the display only on change, so an R1Q2 session that never changes it is recognised
  // only from the state read at creation.
  client.playbackDisplayRead().then(
    (result) => {
      if (result.ok && !detached) applyDisplay(result.value)
    },
    () => {},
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
