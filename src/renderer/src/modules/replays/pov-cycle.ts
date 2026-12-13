import type { PovInfo } from '@shared/replays/player-api'

/** The next (`1`) or previous (`-1`) player by client number, wrapping at both ends; null with nobody to watch. (story 357) */
export function adjacentPov(
  players: PovInfo[],
  current: number | null,
  direction: 1 | -1,
): number | null {
  if (players.length === 0) return null
  const ordered = players.map((p) => p.clientNum).sort((a, b) => a - b)
  const at = current === null ? -1 : ordered.indexOf(current)
  // Not in the roster (or nobody watched yet): next starts at the first, previous at the last.
  if (at === -1) return direction === 1 ? ordered[0]! : ordered[ordered.length - 1]!
  return ordered[(at + direction + ordered.length) % ordered.length]!
}
