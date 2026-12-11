import { describe, expect, it, vi } from 'vitest'
import { Q2STATS_API_BASE } from '@shared/servers/q2stats'
import type { FetchImpl } from '../../lib/http'
import { resolveUiHarness } from '../../lib/ui-harness'
import { Q2STATS_CACHE_TTL_MS, createQ2statsRatings, resolveQ2statsBase } from './q2stats-ratings'

const BASE = 'http://127.0.0.1:53129'

/** The body q2stats answers one `rank_player` lookup with; `ranking` is `null` for an unranked name. */
function rankBody(url: string, elo: number | null): string {
  const params = new URL(url).searchParams
  const player = params.get('rank_player') ?? ''
  return JSON.stringify({
    status: 'ok',
    type: params.get('type'),
    algorithm_version: '2',
    player,
    ranking:
      elo === null
        ? null
        : {
            rank: 3,
            player,
            rating_player: player,
            country_code: null,
            elo,
            rd: 80,
            matches: 10,
            wins: 6,
            losses: 4,
            winrate: 60,
          },
  })
}

/** A q2stats stand-in: `rank_player` answers the named player's elo, unranked for anyone else. */
function q2statsReplying(elos: Record<string, number>) {
  return vi.fn<FetchImpl>(async (url) => {
    const player = new URL(url).searchParams.get('rank_player') ?? ''
    return new Response(rankBody(url, Object.hasOwn(elos, player) ? elos[player]! : null), {
      status: 200,
    })
  })
}

/** A q2stats stand-in that holds every reply until the test releases it and records the peak. */
function q2statsHoldingReplies() {
  const held: Array<() => void> = []
  let inFlight = 0
  let peak = 0
  let wake: (() => void) | undefined
  const fetchImpl = vi.fn<FetchImpl>(async (url) => {
    inFlight += 1
    peak = Math.max(peak, inFlight)
    await new Promise<void>((release) => {
      held.push(release)
      wake?.()
    })
    inFlight -= 1
    return new Response(rankBody(url, 1500), { status: 200 })
  })
  return {
    fetchImpl,
    peak: () => peak,
    /** Releases one held reply as soon as `count` of them are waiting. */
    async releaseOnceHolding(count: number): Promise<void> {
      while (held.length < count) {
        await new Promise<void>((resolve) => {
          wake = resolve
        })
      }
      held.shift()!()
    },
  }
}

function service(fetchImpl: FetchImpl, clock = { t: 1_000_000 }, baseUrl: string | null = BASE) {
  return createQ2statsRatings({ fetchImpl, now: () => clock.t, baseUrl })
}

function requestedPlayers(fetchImpl: ReturnType<typeof q2statsReplying>): (string | null)[] {
  return fetchImpl.mock.calls.map(([url]) => new URL(url).searchParams.get('rank_player'))
}

describe('q2stats ratings', () => {
  it('a ranked player answers their rounded elo', async () => {
    const fetchImpl = q2statsReplying({ 'Big Boss': 1623.6 })

    const result = await service(fetchImpl).read('1v1', [' Big Boss\u0001'])

    expect(result).toEqual({ status: 'ok', ratings: { ' Big Boss\u0001': 1624 } })
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    const [url, init] = fetchImpl.mock.calls[0]!
    expect(url).toBe(`${BASE}/.netlify/functions/elo?type=1v1&rank_player=Big%20Boss`)
    expect(init.headers).toEqual({ Accept: 'application/json' })
  })

  it('a player q2stats does not know answers null, never 1500', async () => {
    const fetchImpl = q2statsReplying({ ranked: 1500 })

    const result = await service(fetchImpl).read('team', ['ghost', 'ranked'])

    expect(result).toEqual({ status: 'ok', ratings: { ghost: null, ranked: 1500 } })
  })

  it('an unreachable q2stats answers unavailable', async () => {
    const failures: Record<string, () => Promise<Response>> = {
      network: () => Promise.reject(new TypeError('fetch failed')),
      'non-2xx': async () =>
        new Response(rankBody(`${BASE}/?rank_player=broken`, 1700), { status: 503 }),
      'not JSON': async () => new Response('<html>down</html>', { status: 200 }),
      'wrong shape': async () => new Response('{"rating":"high"}', { status: 200 }),
      'bare reply': async () => new Response('{"elo":1700}', { status: 200 }),
    }
    for (const [mode, fail] of Object.entries(failures)) {
      const fetchImpl = vi.fn<FetchImpl>(async (url) =>
        new URL(url).searchParams.get('rank_player') === 'broken'
          ? fail()
          : new Response(rankBody(url, 1600), { status: 200 }),
      )

      // The answered player must not leak into a partial result.
      const result = await service(fetchImpl).read('1v1', ['fine', 'broken'])

      expect(result, mode).toEqual({ status: 'unavailable' })
    }
  })

  it('one failed lookup answers unavailable for the whole call', async () => {
    const fetchImpl = vi.fn<FetchImpl>(async (url) =>
      new URL(url).searchParams.get('rank_player') === 'broken'
        ? Promise.reject(new TypeError('fetch failed'))
        : new Response(rankBody(url, 1600), { status: 200 }),
    )

    const result = await service(fetchImpl).read('1v1', ['a', 'b', 'c', 'broken', 'd', 'e'])

    expect(result).toStrictEqual({ status: 'unavailable' })
  })

  it('at most four lookups are in flight', async () => {
    const names = Array.from({ length: 10 }, (_, i) => `p${i}`)
    const q2stats = q2statsHoldingReplies()

    const read = service(q2stats.fetchImpl).read('team', names)
    for (let answered = 0; answered < names.length; answered += 1) {
      await q2stats.releaseOnceHolding(Math.min(4, names.length - answered))
    }
    const result = await read

    expect(q2stats.peak()).toBe(4)
    expect(q2stats.fetchImpl).toHaveBeenCalledTimes(names.length)
    expect(result).toMatchObject({ status: 'ok' })
  })

  it('a second read within five minutes sends no request', async () => {
    const clock = { t: 1_000_000 }
    const fetchImpl = q2statsReplying({ alpha: 1800 })
    const ratings = service(fetchImpl, clock)

    await ratings.read('1v1', ['alpha', 'ghost'])
    expect(fetchImpl).toHaveBeenCalledTimes(2)

    clock.t += Q2STATS_CACHE_TTL_MS - 1
    // A spelling that maps to the same q2stats name shares the entry; a `null` answer is cached too.
    expect(await ratings.read('1v1', ['alpha', ' alpha ', 'ghost'])).toEqual({
      status: 'ok',
      ratings: { alpha: 1800, ' alpha ': 1800, ghost: null },
    })
    expect(fetchImpl).toHaveBeenCalledTimes(2)

    await ratings.read('team', ['alpha'])
    await ratings.read('1v1', ['beta'])
    expect(requestedPlayers(fetchImpl).slice(2)).toEqual(['alpha', 'beta'])
    expect(fetchImpl.mock.calls[2]![0]).toContain('type=team')

    // Two sent names mapping to one q2stats name share one lookup within a single read.
    await ratings.read('1v1', ['gamma', 'gamma\u0002'])
    expect(requestedPlayers(fetchImpl).slice(4)).toEqual(['gamma'])

    clock.t += 1
    await ratings.read('1v1', ['alpha'])
    expect(requestedPlayers(fetchImpl).slice(5)).toEqual(['alpha'])
  })

  it('a failed lookup is asked again next time', async () => {
    let reachable = false
    const fetchImpl = vi.fn<FetchImpl>(async (url) =>
      reachable
        ? new Response(rankBody(url, 1900), { status: 200 })
        : Promise.reject(new TypeError('fetch failed')),
    )
    const ratings = service(fetchImpl)

    expect(await ratings.read('1v1', ['alpha'])).toEqual({ status: 'unavailable' })
    reachable = true
    expect(await ratings.read('1v1', ['alpha'])).toEqual({ status: 'ok', ratings: { alpha: 1900 } })
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })

  it('the harness without a q2stats base sends nothing', async () => {
    for (const env of [
      { Q2L_UI_HARNESS: '1' },
      { Q2L_UI_HARNESS: '1', Q2L_UI_Q2STATS_BASE: '' },
      { Q2L_UI_HARNESS: '1', Q2L_UI_Q2STATS_BASE: 'not a url' },
    ]) {
      const fetchImpl = q2statsReplying({ alpha: 1800 })
      const baseUrl = resolveQ2statsBase(resolveUiHarness(env))

      expect(baseUrl).toBeNull()
      expect(await service(fetchImpl, undefined, baseUrl).read('1v1', ['alpha'])).toEqual({
        status: 'unavailable',
      })
      expect(fetchImpl).not.toHaveBeenCalled()
    }
  })

  it('the harness base must be loopback', async () => {
    for (const foreign of [Q2STATS_API_BASE, 'http://192.168.1.5:8080', 'http://localhost:53129']) {
      const harness = resolveUiHarness({ Q2L_UI_HARNESS: '1', Q2L_UI_Q2STATS_BASE: foreign })
      expect(resolveQ2statsBase(harness), foreign).toBeNull()
    }

    const fetchImpl = q2statsReplying({ alpha: 1800 })
    const loopback = resolveQ2statsBase(
      resolveUiHarness({ Q2L_UI_HARNESS: '1', Q2L_UI_Q2STATS_BASE: `${BASE}/` }),
    )
    await service(fetchImpl, undefined, loopback).read('1v1', ['alpha'])
    expect(fetchImpl.mock.calls[0]![0]).toBe(
      `${BASE}/.netlify/functions/elo?type=1v1&rank_player=alpha`,
    )

    // With the gate closed the variable is never read: production it is.
    expect(resolveQ2statsBase(resolveUiHarness({ Q2L_UI_Q2STATS_BASE: BASE }))).toBe(
      Q2STATS_API_BASE,
    )
  })
})
