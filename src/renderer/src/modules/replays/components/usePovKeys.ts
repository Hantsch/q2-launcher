import { useEffect, useRef } from 'react'
import { povKeyDirection } from '../pov-cycle'

/** Typing into a field or working in a dialog must never switch the watched player. */
function ignoresKeys(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  return (
    target.isContentEditable || target.closest('input, textarea, select, [role="dialog"]') !== null
  )
}

/** `]` and `[` anywhere on the page step to the next and previous player while `enabled`. (story 357) */
export function usePovKeys(onStep: (direction: 1 | -1) => void, enabled: boolean): void {
  const step = useRef(onStep)
  useEffect(() => {
    step.current = onStep
  })
  useEffect(() => {
    if (!enabled) return
    function onKeyDown(event: KeyboardEvent): void {
      if (ignoresKeys(event.target)) return
      const direction = povKeyDirection(event)
      if (direction === null) return
      event.preventDefault()
      step.current(direction)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [enabled])
}
