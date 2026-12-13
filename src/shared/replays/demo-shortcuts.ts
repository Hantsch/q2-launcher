import { z } from 'zod'

/** Demo-player shortcut model: pure by contract (no DOM types), shared by the player and the settings UI. */

export const DEMO_SHORTCUT_ACTIONS = [
  'togglePause',
  'cinema',
  'fullscreen',
  'seekBack',
  'seekForward',
  'volumeDown',
  'volumeUp',
  'mute',
  'addComment',
  'previousPlayer',
  'nextPlayer',
  'stepBack',
  'stepForward',
] as const

export type DemoShortcutAction = (typeof DEMO_SHORTCUT_ACTIONS)[number]

export const DEFAULT_DEMO_SHORTCUTS: Record<DemoShortcutAction, string> = {
  togglePause: 'Space',
  cinema: 'C',
  fullscreen: 'F',
  seekBack: 'ArrowLeft',
  seekForward: 'ArrowRight',
  volumeDown: 'ArrowDown',
  volumeUp: 'ArrowUp',
  mute: 'M',
  addComment: 'N',
  previousPlayer: '1',
  nextPlayer: '2',
  stepBack: ',',
  stepForward: '.',
}

const keyField = z.string().min(1)

export const demoShortcutsSchema = z.strictObject({
  togglePause: keyField,
  cinema: keyField,
  fullscreen: keyField,
  seekBack: keyField,
  seekForward: keyField,
  volumeDown: keyField,
  volumeUp: keyField,
  mute: keyField,
  addComment: keyField,
  previousPlayer: keyField,
  nextPlayer: keyField,
  stepBack: keyField,
  stepForward: keyField,
})

export type DemoShortcuts = z.infer<typeof demoShortcutsSchema>

export interface ShortcutKeyEvent {
  key: string
  ctrlKey: boolean
  altKey: boolean
  metaKey: boolean
  shiftKey: boolean
}

/** Single letters compare upper-cased and the space bar is named `Space`; every other key is kept as given. */
export function normalizeShortcutKey(key: string): string {
  if (key === ' ') return 'Space'
  if (key.length !== 1) return key
  const upper = key.toUpperCase()
  return upper.length === 1 ? upper : key
}

const RESERVED_KEYS: ReadonlySet<string> = new Set([
  'Escape',
  'Tab',
  'Enter',
  'F11',
  'Shift',
  'Control',
  'Alt',
  'Meta',
  'AltGraph',
  'Dead',
  'Unidentified',
  'Process',
  'Compose',
])

export function isReservedShortcutKey(key: string): boolean {
  return RESERVED_KEYS.has(key)
}

/** Shift is not part of the match; AltGr reports Ctrl+Alt and must still type its character. */
export function matchShortcut(
  map: Readonly<Record<DemoShortcutAction, string>>,
  event: ShortcutKeyEvent,
): DemoShortcutAction | null {
  if (event.metaKey || (event.ctrlKey && !event.altKey)) return null
  const key = normalizeShortcutKey(event.key)
  return DEMO_SHORTCUT_ACTIONS.find((a) => normalizeShortcutKey(map[a]) === key) ?? null
}

export function shortcutConflict(
  map: Readonly<Record<DemoShortcutAction, string>>,
  action: DemoShortcutAction,
  key: string,
): DemoShortcutAction | null {
  const wanted = normalizeShortcutKey(key)
  return (
    DEMO_SHORTCUT_ACTIONS.find((a) => a !== action && normalizeShortcutKey(map[a]) === wanted) ??
    null
  )
}
