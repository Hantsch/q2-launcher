import { useId, useRef, useState, type FocusEvent, type KeyboardEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Pencil, Play, X } from 'lucide-react'
import type { LocalizedMessage } from '@shared/types'
import { resolveCommentTime } from '@shared/replays/demo-comments'
import { formatPlaybackPosition } from '@shared/replays/timeline'
import { SIDECAR_LIMITS, type SidecarComment } from '@shared/replays/sidecar'
import { IconButton } from '../../../components/ui/Button'
import { Input } from '../../../components/ui/controls'
import { useDemoEditorStore, type CommentEditResult, type RowPatcher } from '../demo-editor-store'

export interface CommentsListProps {
  demoId: string
  comments: readonly SidecarComment[]
  /** The demo's length, which bounds a comment's edited time; null while it is unknown. */
  durationMs: number | null
  archived: boolean
  onRowPatched: RowPatcher
  /** Starts or seeks the demo at the comment; a refusal is shown on the list's error line. */
  onPlayFrom: (comment: SidecarComment) => Promise<LocalizedMessage | null>
  canPlay: boolean
  /** Why playing is unavailable, as visible text under the list; absent when it is available. */
  playReason?: ReactNode
}

/** One key per comment; equal time and text are allowed, so repeats carry their occurrence number. */
export function commentKeys(comments: readonly SidecarComment[]): string[] {
  const seen = new Map<string, number>()
  return comments.map((comment) => {
    const base = `${comment.atMs}-${comment.text}`
    const n = seen.get(base) ?? 0
    seen.set(base, n + 1)
    return `${base}-${n}`
  })
}

export const commentFailureKey = (result: CommentEditResult): string =>
  result.status === 'refused' ? result.key : 'replays.comments.error.failed'

/**
 * A demo's time-anchored comments, sorted by time. A comment's time and text are edited in place
 * (Enter or leaving the row saves, Escape reverts) or deleted at once; every change goes through
 * the editor store's queued fresh-read write. A refused or failed change keeps the typed drafts and
 * says why. It owns no play session: playing is the caller's `onPlayFrom`. (story 241)
 */
export function CommentsList({
  demoId,
  comments: unsorted,
  durationMs,
  archived,
  onRowPatched,
  onPlayFrom,
  canPlay,
  playReason,
}: CommentsListProps) {
  const { t } = useTranslation()
  const comments = [...unsorted].sort((a, b) => a.atMs - b.atMs)
  const keys = commentKeys(comments)
  const [editing, setEditing] = useState<{ key: string; comment: SidecarComment } | null>(null)
  const [draft, setDraft] = useState('')
  const [timeDraft, setTimeDraft] = useState('')
  const [errorKey, setErrorKey] = useState<string | null>(null)
  // Escape unmounts the input; the blur that may follow must not save the discarded text.
  const discarding = useRef(false)
  const saving = useRef(false)
  const playReasonId = useId()
  const hasPlayReason = playReason !== undefined && playReason !== null

  const stopEditing = (): void => {
    setEditing(null)
    setErrorKey(null)
  }

  const save = async (): Promise<void> => {
    if (editing === null || saving.current || discarding.current) return
    const { atMs, text } = editing.comment
    if (draft === text && timeDraft === formatPlaybackPosition(atMs)) return stopEditing()
    if (draft.trim() === '') return setErrorKey('replays.comments.error.empty')
    // An untouched time field resolves to the exact original, so a comment past the demo's length
    // stays editable by text.
    const resolved = resolveCommentTime(timeDraft, atMs, durationMs)
    if (!resolved.ok) return setErrorKey(resolved.key)
    if (draft === text && resolved.atMs === atMs) return stopEditing()
    saving.current = true
    try {
      const result = await useDemoEditorStore.getState().commentEdit(
        demoId,
        {
          kind: 'edit',
          atMs,
          text,
          newText: draft,
          ...(resolved.atMs !== atMs ? { newAtMs: resolved.atMs } : {}),
        },
        onRowPatched,
      )
      if (result.status === 'saved') stopEditing()
      else setErrorKey(commentFailureKey(result))
    } finally {
      saving.current = false
    }
  }

  const onEditKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'Escape') {
      discarding.current = true
      stopEditing()
    } else if (event.key === 'Enter') {
      event.preventDefault()
      void save()
    }
  }

  // Time and text are one edit: focus moving between them inside the row must not save half of it.
  const onEditBlur = (event: FocusEvent<HTMLInputElement>): void => {
    if (event.currentTarget.closest('li')?.contains(event.relatedTarget)) return
    void save()
  }

  const remove = async (comment: SidecarComment): Promise<void> => {
    const result = await useDemoEditorStore
      .getState()
      .commentEdit(demoId, { kind: 'remove', atMs: comment.atMs, text: comment.text }, onRowPatched)
    setErrorKey(result.status === 'saved' ? null : commentFailureKey(result))
  }

  const playFrom = async (comment: SidecarComment): Promise<void> => {
    const refusal = await onPlayFrom(comment)
    setErrorKey(refusal === null ? null : refusal.key)
  }

  return (
    <div className="space-y-1">
      {comments.length === 0 && (
        <p className="text-sm text-ink-faint" data-testid="replays-detail-comments-empty">
          {t('replays.comments.empty')}
        </p>
      )}
      <ul className="space-y-1">
        {comments.map((comment, index) => {
          const key = keys[index]!
          const time = formatPlaybackPosition(comment.atMs)
          const isEditing = editing?.key === key
          return (
            <li
              key={key}
              className="flex items-center gap-2 text-sm"
              data-testid="replays-detail-comment"
              data-at-ms={comment.atMs}
            >
              {isEditing ? (
                <>
                  <Input
                    value={timeDraft}
                    aria-label={t('replays.comments.timeLabel')}
                    aria-invalid={errorKey !== null}
                    size="sm"
                    className="w-16! shrink-0 tabular-nums"
                    data-testid="replays-comment-time-input"
                    onChange={(event) => {
                      setTimeDraft(event.target.value)
                      setErrorKey(null)
                    }}
                    onKeyDown={onEditKeyDown}
                    onBlur={onEditBlur}
                  />
                  <Input
                    autoFocus
                    value={draft}
                    maxLength={SIDECAR_LIMITS.comment}
                    aria-label={t('replays.comments.textLabel')}
                    aria-invalid={errorKey !== null}
                    size="sm"
                    className="min-w-0 flex-1"
                    data-testid="replays-comment-input"
                    onChange={(event) => {
                      setDraft(event.target.value)
                      setErrorKey(null)
                    }}
                    onKeyDown={onEditKeyDown}
                    onBlur={onEditBlur}
                  />
                </>
              ) : (
                <>
                  <span
                    className="numeric w-14 shrink-0 text-ink-dim"
                    data-testid="replays-comment-time"
                  >
                    {time}
                  </span>
                  <span
                    className="min-w-0 flex-1 break-words text-ink"
                    data-testid="replays-comment-text"
                  >
                    {comment.text}
                  </span>
                </>
              )}
              {!isEditing && (
                <IconButton
                  label={t('replays.comments.playFromHere', { time })}
                  size="sm"
                  disabled={!canPlay}
                  aria-describedby={hasPlayReason ? playReasonId : undefined}
                  data-testid="replays-detail-comment-play"
                  onClick={() => void playFrom(comment)}
                >
                  <Play className="size-3.5" aria-hidden="true" />
                </IconButton>
              )}
              {!archived && !isEditing && (
                <>
                  <IconButton
                    label={t('replays.comments.edit', { time })}
                    size="sm"
                    data-testid="replays-comment-edit"
                    onClick={() => {
                      discarding.current = false
                      setDraft(comment.text)
                      setTimeDraft(time)
                      setErrorKey(null)
                      setEditing({ key, comment })
                    }}
                  >
                    <Pencil className="size-3.5" aria-hidden="true" />
                  </IconButton>
                  <IconButton
                    label={t('replays.comments.delete', { time })}
                    size="sm"
                    data-testid="replays-comment-delete"
                    onClick={() => void remove(comment)}
                  >
                    <X className="size-3.5" aria-hidden="true" />
                  </IconButton>
                </>
              )}
            </li>
          )
        })}
      </ul>
      {errorKey !== null && (
        <p className="text-xs text-danger" role="alert" data-testid="replays-detail-comments-error">
          {t(errorKey)}
        </p>
      )}
      {hasPlayReason && comments.length > 0 && (
        <p
          id={playReasonId}
          className="text-xs text-ink-dim"
          data-testid="replays-detail-comment-play-reason"
        >
          {playReason}
        </p>
      )}
      {archived && (
        <p className="text-xs text-ink-dim" data-testid="replays-detail-comments-readonly">
          {t('replays.comments.archiveReadOnly')}
        </p>
      )}
    </div>
  )
}
