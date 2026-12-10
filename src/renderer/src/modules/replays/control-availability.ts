import type { PlayerCapabilities } from '@shared/replays/player-api'
import type { PlayerMode } from '@shared/replays/player-mode'
import type { LocalizedMessage } from '@shared/types/common'

export type SteeringControl =
  | 'toggle'
  | 'jump'
  | 'seek'
  | 'speed'
  | 'step'
  | 'volume'
  | 'console'
  | 'hud'
  | 'comment'
  | 'cinema'
  | 'fullscreen'
  | 'clip'

export interface ControlAvailabilityInput {
  mode: PlayerMode
  capabilities: PlayerCapabilities
  controlsReason: { key: string } | null
  paused: boolean
  ended: boolean
  fullscreen: boolean
  /** The session's engine failed after it loaded: nothing can be steered any more. */
  failed?: LocalizedMessage | null
}

export interface Availability {
  enabled: boolean
  reasonKey: string | null
}

const ON: Availability = { enabled: true, reasonKey: null }
const NO_REASON: Availability = { enabled: false, reasonKey: null }
const off = (reasonKey: string): Availability => ({ enabled: false, reasonKey })

const CONTROLS: readonly SteeringControl[] = [
  'toggle',
  'jump',
  'seek',
  'speed',
  'step',
  'volume',
  'console',
  'hud',
  'comment',
  'cinema',
  'fullscreen',
  'clip',
]

/**
 * Whether each steering control works right now, and the reason it does not. Stop is never listed:
 * it stays available in every state.
 */
export function controlAvailability(
  input: ControlAvailabilityInput,
): Record<SteeringControl, Availability> {
  const { mode, capabilities, controlsReason, paused, ended } = input
  const integrated = mode === 'integrated'

  if (input.failed) {
    const locked = off(input.failed.key)
    return Object.fromEntries(CONTROLS.map((c) => [c, locked])) as Record<
      SteeringControl,
      Availability
    >
  }

  // A session that cannot be steered at all shares one reason across every control.
  if (!integrated && !capabilities.seek && controlsReason !== null) {
    const locked = off(controlsReason.key)
    return Object.fromEntries(CONTROLS.map((c) => [c, locked])) as Record<
      SteeringControl,
      Availability
    >
  }

  const seekOk = capabilities.seek
  return {
    // A finished demo cannot be paused or resumed; the strip's state text already says "Finished".
    toggle: seekOk && !ended ? ON : NO_REASON,
    jump: seekOk ? ON : NO_REASON,
    seek: seekOk ? ON : NO_REASON,
    speed: capabilities.speed ? ON : NO_REASON,
    step: integrated
      ? capabilities.step && paused && !ended
        ? ON
        : NO_REASON
      : off('replays.player.unavailable.stepEngineMode'),
    volume: capabilities.volume ? ON : NO_REASON,
    console: capabilities.hud ? ON : NO_REASON,
    hud: capabilities.hud ? ON : NO_REASON,
    // A comment pins the playback position and pauses to compose, so it needs seeking.
    comment: seekOk ? ON : NO_REASON,
    cinema: ON,
    fullscreen: ON,
    clip: integrated ? ON : off('replays.player.unavailable.clipEngineMode'),
  }
}
