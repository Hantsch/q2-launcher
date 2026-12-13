import { useEffect, useRef } from 'react'
import { matchShortcut, type DemoShortcutAction } from '@shared/replays/demo-shortcuts'
import { useDemoShortcutsStore } from '../demo-shortcuts-store'

const SLIDER_KEYS: ReadonlySet<string> = new Set([
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
  'Home',
  'End',
  'PageUp',
  'PageDown',
])

/** Input types that take no typed characters, so only a slider's own keys are theirs. */
const NON_TEXT_INPUT_TYPES: ReadonlySet<string> = new Set([
  'range',
  'checkbox',
  'radio',
  'button',
  'submit',
  'reset',
  'image',
  'file',
  'color',
])

/**
 * Typing into a field or working in a dialog or menu keeps every key from the player; a slider
 * keeps only the keys it handles itself, so Space, letters and digits still reach the player.
 */
export function ignoresKeys(target: EventTarget | null, key = ''): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  if (target.closest('textarea, select, [role="dialog"], [role="menu"], [role="listbox"]')) {
    return true
  }
  const input = target.closest('input')
  if (input) {
    if (!NON_TEXT_INPUT_TYPES.has(input.type)) return true
    return input.type === 'range' && SLIDER_KEYS.has(key)
  }
  return target.closest('[role="slider"]') !== null && SLIDER_KEYS.has(key)
}

export type DemoShortcutHandlers = Partial<
  Record<DemoShortcutAction, (event: { shiftKey: boolean }) => void>
>

const REPEATING: ReadonlySet<DemoShortcutAction> = new Set([
  'seekBack',
  'seekForward',
  'volumeDown',
  'volumeUp',
  'stepBack',
  'stepForward',
])

/**
 * One page-wide key listener while `enabled`. The map is read per key so a rebinding applies at
 * once; a focused button never swallows a shortcut, but a control that already handled the key does.
 */
export function useDemoShortcuts(handlers: DemoShortcutHandlers, enabled: boolean): void {
  const current = useRef(handlers)
  useEffect(() => {
    current.current = handlers
  })
  useEffect(() => {
    if (!enabled) return
    function onKeyDown(event: KeyboardEvent): void {
      if (event.defaultPrevented || ignoresKeys(event.target, event.key)) return
      const action = matchShortcut(useDemoShortcutsStore.getState().map, event)
      if (action === null) return
      if (event.repeat && !REPEATING.has(action)) return
      const handler = current.current[action]
      if (!handler) return
      event.preventDefault()
      handler({ shiftKey: event.shiftKey })
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [enabled])
}
