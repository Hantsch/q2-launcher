import { describe, expect, it } from 'vitest'
import {
  DEFAULT_DEMO_SHORTCUTS,
  DEMO_SHORTCUT_ACTIONS,
  demoShortcutsSchema,
  isReservedShortcutKey,
  matchShortcut,
  normalizeShortcutKey,
  shortcutConflict,
  type ShortcutKeyEvent,
} from './demo-shortcuts'

const ev = (key: string, over: Partial<ShortcutKeyEvent> = {}): ShortcutKeyEvent => ({
  key,
  ctrlKey: false,
  altKey: false,
  metaKey: false,
  shiftKey: false,
  ...over,
})

describe('demo shortcuts', () => {
  it('every action has a distinct default key', () => {
    expect(demoShortcutsSchema.safeParse(DEFAULT_DEMO_SHORTCUTS).success).toBe(true)
    const keys = DEMO_SHORTCUT_ACTIONS.map((a) => DEFAULT_DEMO_SHORTCUTS[a])
    expect(new Set(keys).size).toBe(DEMO_SHORTCUT_ACTIONS.length)
    expect(DEMO_SHORTCUT_ACTIONS).toHaveLength(13)
    expect(matchShortcut(DEFAULT_DEMO_SHORTCUTS, ev(' '))).toBe('togglePause')
    expect(matchShortcut(DEFAULT_DEMO_SHORTCUTS, ev('c', { shiftKey: true }))).toBe('cinema')
  })

  it('a key held by another action is a conflict naming that action', () => {
    expect(shortcutConflict(DEFAULT_DEMO_SHORTCUTS, 'cinema', 'f')).toBe('fullscreen')
    expect(shortcutConflict(DEFAULT_DEMO_SHORTCUTS, 'cinema', ' ')).toBe('togglePause')
    expect(shortcutConflict(DEFAULT_DEMO_SHORTCUTS, 'cinema', 'C')).toBeNull()
    expect(shortcutConflict(DEFAULT_DEMO_SHORTCUTS, 'cinema', 'Q')).toBeNull()
  })

  it('Ctrl or Meta chords never match, AltGr characters do', () => {
    expect(matchShortcut(DEFAULT_DEMO_SHORTCUTS, ev('c', { ctrlKey: true }))).toBeNull()
    expect(matchShortcut(DEFAULT_DEMO_SHORTCUTS, ev('c', { metaKey: true }))).toBeNull()
    const altGr = { ...DEFAULT_DEMO_SHORTCUTS, cinema: '@' }
    expect(matchShortcut(altGr, ev('@', { ctrlKey: true, altKey: true }))).toBe('cinema')
  })

  it('a character whose upper case is longer keeps its own form', () => {
    expect(normalizeShortcutKey('ß')).toBe('ß')
    expect(normalizeShortcutKey('c')).toBe('C')
  })

  it('reserved keys are refused', () => {
    for (const k of [
      'Escape',
      'Tab',
      'Enter',
      'F11',
      'Shift',
      'Control',
      'Alt',
      'Meta',
      'AltGraph',
    ]) {
      expect(isReservedShortcutKey(k)).toBe(true)
    }
    for (const k of ['Dead', 'Unidentified', 'Process', 'Compose']) {
      expect(isReservedShortcutKey(k)).toBe(true)
    }
    expect(isReservedShortcutKey('C')).toBe(false)
  })
})
