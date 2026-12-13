import { describe, expect, it } from 'vitest'
import type { PovInfo } from '@shared/replays/player-api'
import { POV_NEEDS_MVD2_KEY, R1Q2_CAPABILITIES } from '@shared/replays/player-api'
import { adjacentPov, povUnavailableReason } from './pov-cycle'

const roster = (...nums: number[]): PovInfo[] =>
  nums.map((clientNum) => ({ clientNum, name: `p${clientNum}` }))

describe('cycling the watched player', () => {
  it('next after the last player wraps to the first', () => {
    expect(adjacentPov(roster(0, 1, 2), 2, 1)).toBe(0)
    expect(adjacentPov(roster(0, 1, 2), 0, 1)).toBe(1)
  })

  it('previous before the first player wraps to the last', () => {
    expect(adjacentPov(roster(0, 1, 2), 0, -1)).toBe(2)
    expect(adjacentPov(roster(0, 1, 2), 2, -1)).toBe(1)
  })

  it('players are cycled in client-number order', () => {
    const unsorted = roster(7, 2, 5)
    expect(adjacentPov(unsorted, 2, 1)).toBe(5)
    expect(adjacentPov(unsorted, 5, 1)).toBe(7)
    expect(adjacentPov(unsorted, 7, -1)).toBe(5)
    expect(unsorted.map((p) => p.clientNum)).toEqual([7, 2, 5])
  })

  it('with no watched player next is the first and previous the last', () => {
    expect(adjacentPov(roster(4, 1, 9), null, 1)).toBe(1)
    expect(adjacentPov(roster(4, 1, 9), null, -1)).toBe(9)
  })

  it('N presses of next from any start visit every player once and return', () => {
    const players = roster(9, 2, 6, 4)
    for (const start of [2, 4, 6, 9]) {
      const visited: number[] = []
      let at = start
      for (let i = 0; i < players.length; i++) {
        at = adjacentPov(players, at, 1)!
        visited.push(at)
      }
      const at0 = [2, 4, 6, 9].indexOf(start)
      expect(visited).toEqual([1, 2, 3, 4].map((k) => [2, 4, 6, 9][(at0 + k) % 4]))
      expect(at).toBe(start)
    }
  })

  it('N presses of previous visit them in reverse and return', () => {
    const players = roster(9, 2, 6, 4)
    for (const start of [2, 4, 6, 9]) {
      const visited: number[] = []
      let at = start
      for (let i = 0; i < players.length; i++) {
        at = adjacentPov(players, at, -1)!
        visited.push(at)
      }
      const at0 = [2, 4, 6, 9].indexOf(start)
      const expected = [1, 2, 3, 4].map((k) => [2, 4, 6, 9][(at0 - k + 8) % 4])
      expect(visited).toEqual(expected)
    }
  })

  it('a watched player missing from the roster resumes at his place in the order', () => {
    expect(adjacentPov(roster(4, 1, 9), 3, 1)).toBe(4)
    expect(adjacentPov(roster(4, 1, 9), 3, -1)).toBe(1)
    expect(adjacentPov(roster(4, 1, 9), 12, 1)).toBe(1)
    expect(adjacentPov(roster(4, 1, 9), 0, -1)).toBe(9)
  })

  it('an empty roster has no next player', () => {
    expect(adjacentPov([], null, 1)).toBeNull()
    expect(adjacentPov([], 2, -1)).toBeNull()
  })
})

describe('the availability of the player trio', () => {
  const mvd2 = { ...R1Q2_CAPABILITIES, pov: true }

  it('a session without players has the needs-MVD2 reason', () => {
    expect(povUnavailableReason({ capabilities: mvd2, playerView: null })).toBe(POV_NEEDS_MVD2_KEY)
    expect(povUnavailableReason({ capabilities: mvd2, playerView: { players: [] } })).toBe(
      POV_NEEDS_MVD2_KEY,
    )
  })

  it('an MVD2 session with players has no reason', () => {
    expect(
      povUnavailableReason({ capabilities: mvd2, playerView: { players: roster(0, 1) } }),
    ).toBe(null)
    expect(povUnavailableReason(null)).toBe(null)
  })

  it('a session lacking the pov capability has that capability reason', () => {
    const reason = povUnavailableReason({
      capabilities: { ...mvd2, pov: false },
      playerView: { players: roster(0) },
    })
    expect(reason).not.toBeNull()
    expect(reason).not.toBe(POV_NEEDS_MVD2_KEY)
  })
})
