import {
  RATINGS_READ_NAMES_MAX,
  RATINGS_READ_NAME_MAX,
  type RatingsReadResult,
} from '@shared/modules/servers'
import { ratingKindFor, type RatingKind } from '@shared/servers/q2stats'
import type { ServerPlayer } from '@shared/servers/status-reply'
import { ok } from '@shared/types'
import { useModuleQuery } from '../../lib/useModuleQuery'
import { readRatings } from './client'

export interface ServerRatings {
  /** The rating the roster asks for - decided by the roster alone, answered or not. */
  kind: RatingKind
  /** `off` is the lookup setting being off: there is nothing to show and nothing to apologise for. */
  state: 'off' | 'loading' | 'ok' | 'unavailable'
  /** Keyed by player name as the roster carries it; a missing key and a `null` both mean unrated. */
  ratings: Record<string, number | null>
}

const NO_RATINGS: Record<string, number | null> = {}

// Process-wide, not per panel: the detail pane remounts its panel on every server switch, and a
// user with the lookup off must not see the rating column flash in for each new roster.
let lookupKnownOff = false

/** Back to not knowing the lookup setting, as at start-up. */
export function forgetRatingsLookupSetting(): void {
  lookupKnownOff = false
}

/** The names one lookup sends: distinct, within the contract's count and length limits (a name the
 * contract refuses simply has no rating shown). */
function lookupNames(players: ServerPlayer[]): string[] {
  const names = players
    .map((player) => player.name)
    .filter((name) => name.length > 0 && name.length <= RATINGS_READ_NAME_MAX)
  return [...new Set(names)].slice(0, RATINGS_READ_NAMES_MAX)
}

/**
 * The q2stats ratings of one roster: one `ratings.read` per distinct roster (same kind, same
 * names), none for a roster with nobody to look up. A reply for an earlier roster is never taken
 * for the current one - until the current roster answers, the state is `loading`, or `off` when
 * an earlier reply already said the lookup is off (the request still goes out, so turning the
 * setting back on is noticed).
 */
export function useServerRatings(players: ServerPlayer[]): ServerRatings {
  const kind = ratingKindFor(players)
  const names = lookupNames(players)
  const key = JSON.stringify([kind, names])

  const query = useModuleQuery<{ key: string; result: RatingsReadResult }>(
    async () => {
      if (names.length === 0) return ok({ key, result: { status: 'ok', ratings: NO_RATINGS } })
      const outcome = await readRatings({ kind, names })
      const result: RatingsReadResult = outcome.ok ? outcome.value : { status: 'unavailable' }
      if (outcome.ok) lookupKnownOff = result.status === 'disabled'
      return ok({ key, result })
    },
    { deps: [key] },
  )

  const answer = query.data?.key === key ? query.data.result : undefined
  if (answer === undefined) {
    return { kind, state: lookupKnownOff ? 'off' : 'loading', ratings: NO_RATINGS }
  }
  if (answer.status === 'ok') return { kind, state: 'ok', ratings: answer.ratings }
  return { kind, state: answer.status === 'disabled' ? 'off' : 'unavailable', ratings: NO_RATINGS }
}
