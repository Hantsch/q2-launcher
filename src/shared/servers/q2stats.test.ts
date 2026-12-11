import { describe, expect, it } from 'vitest'
import { parseRankReply, q2statsName, q2statsPlayerUrl, ratingKindFor } from './q2stats'
import type { ServerPlayer } from './status-reply'

const human = (name: string): ServerPlayer => ({ name, score: 0, ping: 50 })
const bot = (name: string): ServerPlayer => ({ name, score: 0, ping: 0 })

describe('q2stats ratings rules', () => {
  it('at most two non-bot players ask for 1v1 ratings', () => {
    expect(ratingKindFor([])).toBe('1v1')
    expect(ratingKindFor([human('Alice')])).toBe('1v1')
    expect(ratingKindFor([human('Alice'), human('Bob')])).toBe('1v1')
  })

  it('three players ask for team ratings', () => {
    expect(ratingKindFor([human('Alice'), human('Bob'), human('Carl')])).toBe('team')
    expect(ratingKindFor(Array.from({ length: 8 }, (_, i) => human(`P${i}`)))).toBe('team')
  })

  it('a bot does not count as a player in the game', () => {
    // A third roster entry that is a bot leaves a duel a duel - by ping 0 and by name suffix.
    expect(ratingKindFor([human('Alice'), human('Bob'), bot('Drone')])).toBe('1v1')
    expect(ratingKindFor([human('Alice'), human('Bob'), human('Grunt-X[200]')])).toBe('1v1')
    expect(ratingKindFor([bot('A'), bot('B'), bot('C'), bot('D')])).toBe('1v1')
    // Three humans stay a team game however many bots are around.
    expect(ratingKindFor([human('A'), human('B'), human('C'), bot('D')])).toBe('team')
  })

  it('a high-bit name maps to plain ASCII', () => {
    // 0xC1 0xE2 0xE3 are the high-bit twins of 'A' 'b' 'c'.
    expect(q2statsName('\xc1\xe2\xe3')).toBe('Abc')
    expect(q2statsName('Plain')).toBe('Plain')
    // 0x90 maps to the control character 0x10 and is dropped, as are surrounding blanks.
    expect(q2statsName('  \xc1\x90\xe2 ')).toBe('Ab')
  })

  it('the player URL encodes the mapped name', () => {
    expect(q2statsPlayerUrl('\xd0\xec\xe1\xf9 1&2')).toBe(
      'https://q2stats.com/player.html?name=Play%201%262',
    )
  })

  it('an unranked reply parses as null, never a default rating', () => {
    const unranked = {
      status: 'ok',
      type: '1v1',
      algorithm_version: '2',
      player: 'Alpha1',
      ranking: null,
    }

    expect(parseRankReply(unranked)).toEqual({ ok: true, elo: null })
  })

  it('a rated reply parses as its rounded elo', () => {
    const rated = {
      status: 'ok',
      type: '1v1',
      algorithm_version: '2',
      player: 'Alpha1',
      ranking: {
        rank: 3,
        player: 'Alpha1',
        rating_player: 'Alpha1',
        country_code: null,
        elo: 1623.4,
        rd: 80,
        matches: 10,
        wins: 6,
        losses: 4,
        winrate: 60,
      },
    }

    expect(parseRankReply(rated)).toEqual({ ok: true, elo: 1623 })
    expect(parseRankReply({ ranking: { elo: 1523.6 } })).toEqual({ ok: true, elo: 1524 })
  })

  it('a reply without the ranking wrapper is malformed', () => {
    expect(parseRankReply(JSON.parse('{"elo":1500}'))).toEqual({ ok: false, reason: 'malformed' })
    expect(parseRankReply(JSON.parse('null'))).toEqual({ ok: false, reason: 'malformed' })
  })

  it('a reply of any other shape is malformed', () => {
    const replies = [
      undefined,
      {},
      { status: 'ok', player: 'Alpha1' },
      { ranking: undefined },
      { ranking: {} },
      { ranking: { elo: '1500' } },
      { ranking: { elo: null } },
      { ranking: { elo: Number.NaN } },
      { ranking: 1500 },
      1500,
      'null',
      [],
    ]
    for (const reply of replies) {
      expect(parseRankReply(reply), JSON.stringify(reply)).toEqual({
        ok: false,
        reason: 'malformed',
      })
    }
  })
})
