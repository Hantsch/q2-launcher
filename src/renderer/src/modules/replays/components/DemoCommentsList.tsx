import { useTranslation } from 'react-i18next'
import type { DemoRow } from '@shared/modules/replays'
import type { LocalizedMessage } from '@shared/types'
import type { SidecarComment } from '@shared/replays/sidecar'
import type { RowPatcher } from '../demo-editor-store'
import { usePlaybackStore } from '../playback-store'
import { useDemoPlay } from '../useDemoPlay'
import { CommentsList } from './CommentsList'

export interface DemoCommentsListProps {
  row: DemoRow
  onRowPatched: RowPatcher
}

/**
 * The comments of the demo open in the detail, with the detail's play session behind "play from
 * here": a session on this demo only seeks, otherwise the demo is started at the comment. (story 241)
 */
export function DemoCommentsList({ row, onRowPatched }: DemoCommentsListProps) {
  const { t } = useTranslation()
  const { eligibility, busy: playBusy, error: playError, play } = useDemoPlay(row)
  const playingHere = usePlaybackStore((state) => state.session?.demoId === row.id)
  // A session on this demo only seeks; otherwise the demo must be playable to start there.
  const playRefusal = !playingHere && eligibility !== null && !eligibility.ok ? eligibility : null
  const canPlay = playingHere || (eligibility !== null && eligibility.ok && !playBusy)

  const playFrom = async (comment: SidecarComment): Promise<LocalizedMessage | null> => {
    const seconds = Math.floor(comment.atMs / 1000)
    if (!playingHere) {
      await play(false, seconds)
      return null
    }
    return usePlaybackStore.getState().sendTimeline({ kind: 'seekTo', seconds })
  }

  return (
    <div className="space-y-1" data-testid="replays-detail-comments">
      <span className="text-sm text-ink-muted">{t('replays.comments.heading')}</span>
      <CommentsList
        demoId={row.id}
        comments={row.sidecar.values.comments ?? []}
        durationMs={row.durationMs}
        archived={row.archiveEntry !== null}
        onRowPatched={onRowPatched}
        onPlayFrom={playFrom}
        canPlay={canPlay}
        playReason={playRefusal !== null ? t(playRefusal.reasonKey, playRefusal.params) : undefined}
      />
      {playError !== null && (
        <p
          className="text-xs text-danger"
          role="alert"
          data-testid="replays-detail-comment-play-error"
        >
          {t(playError.key, playError.params)}
        </p>
      )}
    </div>
  )
}
