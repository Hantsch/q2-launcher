import type { RatingsReadResult } from '@shared/modules/servers'
import {
  Q2STATS_API_BASE,
  parseRankReply,
  q2statsName,
  type RatingKind,
} from '@shared/servers/q2stats'
import { fetchWithPolicy, type FetchImpl } from '../../lib/http'
import {
  UI_HARNESS_Q2STATS_BASE_ENV,
  parseHarnessBaseUrl,
  type UiHarness,
} from '../../lib/ui-harness'

/**
 * Player ratings looked up on q2stats.com, one `rank_player` request per distinct name. The
 * transport is injected, so this file never reaches the network on its own (story 367).
 */

export const Q2STATS_CACHE_TTL_MS = 5 * 60_000
const MAX_IN_FLIGHT = 4

const LOOKUP_POLICY = {
  timeoutMs: 5_000,
  retries: 0,
  maxBytes: 64 * 1024,
  headers: { Accept: 'application/json' },
} as const

/**
 * Where ratings are fetched from: the production site while the harness gate is closed; under the
 * gate only a loopback `Q2L_UI_Q2STATS_BASE`, and `null` (no request at all) without one - a
 * harness run must never reach q2stats.com, so there is no fall-through to production here.
 */
export function resolveQ2statsBase(harness: UiHarness): string | null {
  if (!harness.enabled) return Q2STATS_API_BASE
  return parseHarnessBaseUrl(harness.read(UI_HARNESS_Q2STATS_BASE_ENV)) ?? null
}

export interface Q2statsRatingsDeps {
  fetchImpl: FetchImpl
  now: () => number
  /** `null` answers every read `unavailable` without a request (see `resolveQ2statsBase`). */
  baseUrl: string | null
}

export interface Q2statsRatings {
  read(kind: RatingKind, names: readonly string[]): Promise<RatingsReadResult>
}

export function createQ2statsRatings(deps: Q2statsRatingsDeps): Q2statsRatings {
  const { fetchImpl, now, baseUrl } = deps
  // Keyed by the mapped name, so two spellings q2stats sees as one player share an entry; `null`
  // ("not ranked") is cached like a rating, a failure never is.
  const cache = new Map<string, { elo: number | null; at: number }>()
  const cacheKey = (kind: RatingKind, mapped: string): string => `${kind}\u0000${mapped}`

  function cached(kind: RatingKind, mapped: string): { elo: number | null } | undefined {
    const key = cacheKey(kind, mapped)
    const entry = cache.get(key)
    if (entry === undefined) return undefined
    if (now() - entry.at >= Q2STATS_CACHE_TTL_MS) {
      cache.delete(key)
      return undefined
    }
    return entry
  }

  async function lookup(
    base: string,
    kind: RatingKind,
    mapped: string,
  ): Promise<{ elo: number | null } | undefined> {
    const url =
      `${base}/.netlify/functions/elo?type=${encodeURIComponent(kind)}` +
      `&rank_player=${encodeURIComponent(mapped)}`
    const outcome = await fetchWithPolicy(url, { fetchImpl, ...LOOKUP_POLICY })
    if (!outcome.ok) return undefined
    let reply: unknown
    try {
      reply = JSON.parse(new TextDecoder().decode(outcome.body))
    } catch {
      // a reply that is not JSON is a failed lookup, answered as `unavailable` by the caller
      return undefined
    }
    const parsed = parseRankReply(reply)
    if (!parsed.ok) return undefined
    cache.set(cacheKey(kind, mapped), { elo: parsed.elo, at: now() })
    return { elo: parsed.elo }
  }

  return {
    async read(kind, names) {
      if (baseUrl === null) return { status: 'unavailable' }

      const mappedBySent = names.map((name) => [name, q2statsName(name)] as const)
      // Answers gathered for this call only: a concurrent read may evict an entry as stale while
      // this one is in flight, and a missing entry must never read as "not ranked".
      const known = new Map<string, number | null>()
      const missing: string[] = []
      for (const mapped of new Set(mappedBySent.map(([, mapped]) => mapped))) {
        // A name that maps to nothing (only control characters/blanks) cannot be a q2stats player.
        const hit = mapped.length === 0 ? { elo: null } : cached(kind, mapped)
        if (hit === undefined) missing.push(mapped)
        else known.set(mapped, hit.elo)
      }

      let failed = false
      let next = 0
      const worker = async (): Promise<void> => {
        while (!failed && next < missing.length) {
          const mapped = missing[next++]!
          const answer = await lookup(baseUrl, kind, mapped)
          if (answer === undefined) failed = true
          else known.set(mapped, answer.elo)
        }
      }
      await Promise.all(Array.from({ length: Math.min(MAX_IN_FLIGHT, missing.length) }, worker))
      if (failed) return { status: 'unavailable' }

      // `fromEntries` defines own properties, so a player named `__proto__` stays a plain key.
      const ratings: Record<string, number | null> = Object.fromEntries(
        mappedBySent.map(([name, mapped]) => [name, known.get(mapped) ?? null]),
      )
      return { status: 'ok', ratings }
    },
  }
}
