/**
 * Pure edits of a demo's time-anchored comment list: add, edit and remove one comment against the
 * list as it is now. A comment is identified by its time plus text, so an edit made against a list
 * that changed meanwhile finds its target or is refused.
 *
 * Pure by contract: this file lives in `src/shared`, so no `node:*` import, no DOM types, no
 * `Buffer`, no IPC, no electron.
 */

import { SIDECAR_LIMITS, normalizeComments, type SidecarComment } from './sidecar'
import { formatPlaybackPosition, parsePlaybackPosition } from './timeline'

export type CommentOp =
  | { kind: 'add'; atMs: number; text: string }
  | { kind: 'edit'; atMs: number; text: string; newText: string; newAtMs?: number }
  | { kind: 'remove'; atMs: number; text: string }

export const COMMENT_ERROR_KEYS = {
  limit: 'replays.comments.error.limit',
  tooLong: 'replays.comments.error.tooLong',
  empty: 'replays.comments.error.empty',
  notFound: 'replays.comments.error.notFound',
  timeUnreadable: 'replays.comments.error.timeUnreadable',
  timeOutOfRange: 'replays.comments.error.timeOutOfRange',
} as const

type CommentErrorKey = (typeof COMMENT_ERROR_KEYS)[keyof typeof COMMENT_ERROR_KEYS]

export type CommentOpResult =
  { ok: true; comments: SidecarComment[] } | { ok: false; key: CommentErrorKey }

export type CommentTimeResult =
  | { ok: true; atMs: number }
  | {
      ok: false
      key: typeof COMMENT_ERROR_KEYS.timeUnreadable | typeof COMMENT_ERROR_KEYS.timeOutOfRange
    }

/**
 * Resolves the time a user typed for a comment. Text equal to the original's own formatting means
 * the field was left alone, so the original millisecond value survives (the text has only whole
 * seconds) and an old comment past the demo's end is not refused for a time nobody changed.
 */
export function resolveCommentTime(
  text: string,
  originalAtMs: number,
  durationMs: number | null,
): CommentTimeResult {
  if (text.trim() === formatPlaybackPosition(originalAtMs)) return { ok: true, atMs: originalAtMs }
  const atMs = parsePlaybackPosition(text)
  if (atMs === null) return { ok: false, key: COMMENT_ERROR_KEYS.timeUnreadable }
  if (durationMs !== null && atMs > durationMs) {
    return { ok: false, key: COMMENT_ERROR_KEYS.timeOutOfRange }
  }
  return { ok: true, atMs }
}

function checkText(text: string): CommentOpResult | null {
  const trimmed = text.trim()
  if (trimmed === '') return { ok: false, key: COMMENT_ERROR_KEYS.empty }
  if (trimmed.length > SIDECAR_LIMITS.comment) return { ok: false, key: COMMENT_ERROR_KEYS.tooLong }
  return null
}

export function applyCommentOp(
  comments: readonly SidecarComment[] | undefined,
  op: CommentOp,
): CommentOpResult {
  const list = (comments ?? []).map((c) => ({ ...c }))

  if (op.kind === 'add') {
    const refused = checkText(op.text)
    if (refused !== null) return refused
    if (list.length >= SIDECAR_LIMITS.comments) return { ok: false, key: COMMENT_ERROR_KEYS.limit }
    list.push({ atMs: op.atMs, text: op.text })
    return { ok: true, comments: normalizeComments(list) }
  }

  const index = list.findIndex((c) => c.atMs === op.atMs && c.text === op.text)
  if (index < 0) return { ok: false, key: COMMENT_ERROR_KEYS.notFound }

  if (op.kind === 'remove') {
    list.splice(index, 1)
    return { ok: true, comments: normalizeComments(list) }
  }

  const refused = checkText(op.newText)
  if (refused !== null) return refused
  list[index] = { atMs: op.newAtMs ?? op.atMs, text: op.newText }
  return { ok: true, comments: normalizeComments(list) }
}
