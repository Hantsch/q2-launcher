/**
 * The q2stats.com rules the servers list shares between main (the rating lookup) and the renderer
 * (which rating a roster asks for, the player's profile link): which rating kind a roster asks
 * for, the exact name the site knows a player by, and how one `rank_player` reply is read.
 *
 * Pure by contract: this file lives in `src/shared`, so no `node:*` import, no DOM types, no IPC.
 */
import { z } from 'zod'
import { fromAltCharset } from '../config/syntax/q2-charset'
import { isLikelyBot } from './row-markers'
import type { ServerPlayer } from './status-reply'

export const Q2STATS_API_BASE = 'https://q2stats.com'

export const RATING_KINDS = ['1v1', 'team'] as const
export type RatingKind = (typeof RATING_KINDS)[number]

/**
 * Which rating a server's roster asks for. A live server reports no duel gamemode, so the roster
 * alone decides: at most two players that are not likely bots is a duel, anything more is a team
 * game. Bots are excluded by the same estimate the "waiting for an opponent" marker uses.
 */
export function ratingKindFor(players: ServerPlayer[]): RatingKind {
  return players.filter((player) => !isLikelyBot(player)).length <= 2 ? '1v1' : 'team'
}

/**
 * The name q2stats knows a player by: Quake II's high-bit characters mapped to their plain ASCII
 * twins, control characters dropped, surrounding whitespace trimmed.
 */
export function q2statsName(name: string): string {
  let plain = ''
  for (const char of fromAltCharset(name)) {
    if (char.charCodeAt(0) >= 0x20) plain += char
  }
  return plain.trim()
}

export function q2statsPlayerUrl(name: string): string {
  return `${Q2STATS_API_BASE}/player.html?name=${encodeURIComponent(q2statsName(name))}`
}

/**
 * One `rank_player` reply is a wrapper (`status`, `type`, `player`, ...) whose `ranking` is `null`
 * for a player with no rating, otherwise an object whose `elo` is the only field read (`rank`,
 * `rd`, `matches`, ... stay unread). A body without a `ranking` key is not a reply.
 */
export const rankReplySchema = z.object({
  ranking: z.union([z.null(), z.object({ elo: z.number().finite() })]),
})

export type RankReplyResult = { ok: true; elo: number | null } | { ok: false; reason: 'malformed' }

/**
 * Reads one parsed `rank_player` reply. An unranked player is `elo: null` - never a default
 * rating; a reply of any other shape is a failure, not a guess.
 */
export function parseRankReply(reply: unknown): RankReplyResult {
  const parsed = rankReplySchema.safeParse(reply)
  if (!parsed.success) return { ok: false, reason: 'malformed' }
  const { ranking } = parsed.data
  return { ok: true, elo: ranking === null ? null : Math.round(ranking.elo) }
}
