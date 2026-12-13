import { useEffect, useRef, useState } from 'react'
import type { DemoRow, ReplaysLastDemo } from '@shared/modules/replays'
import { useDemoEditorStore } from './demo-editor-store'
import { useLastDemoStore } from './last-demo-store'
import { getSessionPlayer, usePlaybackStore } from './playback-store'
import { useDemoPlay } from './useDemoPlay'

interface RestoreTarget {
  row: DemoRow
  last: ReplaysLastDemo
}

/**
 * Reopens the remembered last demo, paused at its position, once per mount of Demos: when the demo
 * list and the remembered value are both read and no session is playing. A demo that is gone, or
 * that would now play through another installation, is left alone - nothing selected, nothing said,
 * the remembered value untouched; "gone" is decided only once the scan is over, as a list read
 * before it may not hold the demo yet. Decided at most once per mount, so a Stop in the same visit never
 * reloads it; a session the user starts before the decision wins. (story 375)
 */
export function useLastDemoRestore(demos: DemoRow[] | null, scanning: boolean): void {
  const loaded = useLastDemoStore((s) => s.loaded)
  const value = useLastDemoStore((s) => s.value)
  const idle = usePlaybackStore((s) => s.session === null)
  // A session still stopping is the previous visit's, ended by leaving Demos; only a live one wins.
  const userPlaying = usePlaybackStore((s) => s.session !== null && !s.session.stopping)
  const decided = useRef(false)
  const started = useRef(false)
  const [target, setTarget] = useState<RestoreTarget | null>(null)
  const [restored, setRestored] = useState(false)
  // Plays through the row's own eligibility: the same check and path as the Play button.
  const { eligibility, play } = useDemoPlay(target?.row ?? null)

  useEffect(() => {
    // An unreadable value is no last demo: Demos simply opens without one.
    useLastDemoStore
      .getState()
      .load()
      .catch(() => {})
  }, [])

  useEffect(() => {
    if (decided.current) return
    if (userPlaying) {
      decided.current = true
      return
    }
    if (demos === null || !loaded || !idle) return
    const last = value
    const row = last === null ? undefined : demos.find((d) => d.id === last.demoId)
    if (last !== null && row === undefined && scanning) return
    decided.current = true
    if (last !== null && row !== undefined) setTarget({ row, last })
  }, [demos, scanning, loaded, value, idle, userPlaying])

  useEffect(() => {
    if (target === null || eligibility === null || started.current) return
    started.current = true
    if (!eligibility.ok || eligibility.installationId !== target.last.installationId) return
    // The decision and this render are apart: a play the user started in between wins.
    if (usePlaybackStore.getState().session !== null) return
    useDemoEditorStore.getState().select(target.row.id)
    void play(undefined, target.last.positionMs / 1000, { paused: true })
    setRestored(true)
  }, [target, eligibility, play])

  const povClientNum = restored ? (target?.last.povClientNum ?? null) : null
  const demoId = restored ? (target?.row.id ?? null) : null
  useEffect(() => {
    if (povClientNum === null || demoId === null) return
    let done = false
    const settle = (session: ReturnType<typeof usePlaybackStore.getState>['session']): void => {
      if (done || session === null || session.demoId !== demoId) return
      const players = session.playerView?.players ?? []
      // The engine takes a pov only once it knows the players; an absent client is not chosen.
      if (players.length === 0) return
      done = true
      unsubscribe()
      if (players.some((p) => p.clientNum === povClientNum)) {
        const player = getSessionPlayer()
        if (player !== null) {
          void Promise.resolve(player.send({ kind: 'setPov', clientNum: povClientNum })).catch(
            () => {},
          )
        }
      }
    }
    // Only this restore's own session counts: once it ends, a later session gets no pov from here.
    let seen = false
    const unsubscribe = usePlaybackStore.subscribe((s) => {
      if (s.session?.demoId === demoId) seen = true
      else if (seen) {
        done = true
        unsubscribe()
        return
      }
      settle(s.session)
    })
    settle(usePlaybackStore.getState().session)
    return () => {
      done = true
      unsubscribe()
    }
  }, [povClientNum, demoId])
}
