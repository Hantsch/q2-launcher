import { useEffect } from 'react'
import { usePlaybackStore } from './playback-store'

/** Ends an integrated session when Demos unmounts, the same path as Stop. Engine-window sessions
 * live outside the launcher document and survive a tab switch. Mounted at the view's top, never in
 * the stage, which unmounts whenever the stage closes. (story 374) */
export function useEndSessionOnLeave(): void {
  useEffect(
    () => () => {
      const { session, requestStop } = usePlaybackStore.getState()
      if (session?.kind === 'integrated') requestStop().catch(() => {})
    },
    [],
  )
}
