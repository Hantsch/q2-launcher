import { describe, expect, it } from 'vitest'
import type { PovInfo } from '@shared/replays/player-api'
import { adjacentPov, povKeyDirection, type PovKeyEvent } from './pov-cycle'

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
    expect(adjacentPov(roster(4, 1, 9), 3, 1)).toBe(1)
    expect(adjacentPov(roster(4, 1, 9), 3, -1)).toBe(9)
  })

  it('an empty roster has no next player', () => {
    expect(adjacentPov([], null, 1)).toBeNull()
    expect(adjacentPov([], 2, -1)).toBeNull()
  })
})

describe('the keys that cycle players', () => {
  const key = (key: string, over: Partial<PovKeyEvent> = {}): PovKeyEvent => ({
    key,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    defaultPrevented: false,
    ...over,
  })

  it('] is next and [ is previous, other keys do nothing', () => {
    expect(povKeyDirection(key(']'))).toBe(1)
    expect(povKeyDirection(key('['))).toBe(-1)
    expect(povKeyDirection(key('a'))).toBeNull()
  })

  it('AltGr brackets count, Ctrl or Meta brackets do not', () => {
    expect(povKeyDirection(key(']', { ctrlKey: true, altKey: true }))).toBe(1)
    expect(povKeyDirection(key('[', { ctrlKey: true, altKey: true }))).toBe(-1)
    expect(povKeyDirection(key(']', { ctrlKey: true }))).toBeNull()
    expect(povKeyDirection(key('[', { metaKey: true }))).toBeNull()
  })

  it('a key another handler already took does nothing', () => {
    expect(povKeyDirection(key(']', { defaultPrevented: true }))).toBeNull()
  })
})
