import { useEffect, useState } from 'react'
import { expected, type ExpectedTimeline, type OptimisticTimeline } from '../optimistic-timeline'

/**
 * Story 184: the expected timeline at this instant. While the demo plays in the window the
 * position moves between readbacks, so the component re-renders once per animation frame.
 */
export function useExpectedTimeline(
  optimistic: OptimisticTimeline,
  running: boolean,
): ExpectedTimeline {
  const [, setFrame] = useState(0)
  const now = Date.now()
  const current = expected(optimistic, now)
  const animate = running && !current.paused
  useEffect(() => {
    if (!animate) return
    let handle = requestAnimationFrame(function tick() {
      setFrame((n) => n + 1)
      handle = requestAnimationFrame(tick)
    })
    return () => cancelAnimationFrame(handle)
  }, [animate])
  return current
}
