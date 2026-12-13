import {
  POV_NEEDS_MVD2_KEY,
  unavailableReason,
  type PlayerCapabilities,
  type PovInfo,
} from '@shared/replays/player-api'

/** The i18n key saying why the player trio is unavailable; null when it works or there is no session. */
export function povUnavailableReason(
  session: {
    capabilities: PlayerCapabilities
    playerView: { players: PovInfo[] } | null
  } | null,
): string | null {
  if (session === null) return null
  return (
    unavailableReason(session.capabilities, 'pov') ??
    ((session.playerView?.players ?? []).length === 0 ? POV_NEEDS_MVD2_KEY : null)
  )
}

/** The players by client number, as the picker lists them and next/previous visit them; never mutates. (story 380) */
export function povOrder(players: PovInfo[]): PovInfo[] {
  return [...players].sort((a, b) => a.clientNum - b.clientNum)
}

/**
 * The next (`1`) or previous (`-1`) player in the picker's order, wrapping at both ends; null with
 * nobody to watch. A current player missing from the roster resumes at his place in that order.
 */
export function adjacentPov(
  players: PovInfo[],
  current: number | null,
  direction: 1 | -1,
): number | null {
  const ordered = povOrder(players).map((p) => p.clientNum)
  if (ordered.length === 0) return null
  if (current === null) return direction === 1 ? ordered[0]! : ordered[ordered.length - 1]!
  const at = ordered.indexOf(current)
  if (at !== -1) return ordered[(at + direction + ordered.length) % ordered.length]!
  if (direction === 1) return ordered.find((n) => n > current) ?? ordered[0]!
  return ordered.findLast((n) => n < current) ?? ordered[ordered.length - 1]!
}
