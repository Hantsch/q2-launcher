import { useCallback } from 'react'
import type { DemoRow, ReplaysPlaybackDisplay } from '@shared/modules/replays'
import type { SidecarComment } from '@shared/replays/sidecar'
import type { Outcome } from '@shared/types/common'
import { useModuleQuery } from '../../../lib/useModuleQuery'
import { onPlaybackDisplay, onSidecarChanged, playbackDisplayRead, sidecarRead } from '../client'
import type { RowPatcher, SidecarReadResult } from '../demo-editor-store'

export interface CinemaComments {
  demoId: string
  comments: readonly SidecarComment[]
  /** The demo sits inside a zip, so it cannot carry comments. */
  archived: boolean
  onRowPatched: RowPatcher
}

interface HeldComments {
  demoId: string
  comments: SidecarComment[]
}

const ignoreRowPatch: RowPatcher = () => {}
const noValue = (): Promise<Outcome<null>> => Promise.resolve({ ok: true, value: null })

const held = (demoId: string, sidecar: SidecarReadResult): HeldComments => ({
  demoId,
  comments: sidecar.values.comments ?? [],
})

/**
 * The comments of the demo the cinema overlay plays, in both player modes. The integrated cinema
 * lives in the launcher window and passes the list's row (`null` when the list does not hold it);
 * the engine overlay is its own window with no list, so it leaves `demo` undefined and asks main
 * which demo plays, then keeps that demo's comments itself. (story 359)
 */
export function useCinemaComments(
  demo: DemoRow | null | undefined,
  onRowPatched?: RowPatcher,
): CinemaComments | null {
  const engineWindow = demo === undefined

  const display = useModuleQuery<ReplaysPlaybackDisplay['demo']>(
    () =>
      engineWindow
        ? playbackDisplayRead().then((read) =>
            read.ok ? { ok: true as const, value: read.value.demo } : read,
          )
        : noValue(),
    {
      subscribe: engineWindow ? (push) => onPlaybackDisplay((next) => push(next.demo)) : undefined,
      deps: [engineWindow],
    },
  )
  const playing = engineWindow ? (display.data ?? null) : null
  const playingId = playing?.id ?? null

  const sidecar = useModuleQuery<HeldComments | null>(
    () =>
      playingId === null
        ? noValue()
        : sidecarRead(playingId).then((read) =>
            read.ok ? { ok: true as const, value: held(playingId, read.value) } : read,
          ),
    {
      subscribe:
        playingId === null
          ? undefined
          : (push) =>
              onSidecarChanged(({ demoId }) => {
                if (demoId !== playingId) return
                sidecarRead(demoId)
                  .then((read) => {
                    if (read.ok) push(held(demoId, read.value))
                  })
                  // A failed read keeps what is shown; the next change event refreshes it.
                  .catch(() => {})
              }),
      deps: [playingId],
    },
  )
  const { setData } = sidecar
  const patchSidecar = useCallback<RowPatcher>(
    (demoId, next) => {
      if (demoId === playingId) setData(held(demoId, next))
    },
    [playingId, setData],
  )

  if (!engineWindow) {
    if (demo === null) return null
    return {
      demoId: demo.id,
      comments: demo.sidecar.values.comments ?? [],
      archived: demo.archiveEntry !== null,
      onRowPatched: onRowPatched ?? ignoreRowPatch,
    }
  }
  if (playing === null) return null
  // The previous demo's comments stay in the query until the new read lands.
  const current = sidecar.data?.demoId === playing.id ? sidecar.data : null
  return {
    demoId: playing.id,
    comments: current?.comments ?? [],
    archived: playing.archived,
    onRowPatched: patchSidecar,
  }
}
