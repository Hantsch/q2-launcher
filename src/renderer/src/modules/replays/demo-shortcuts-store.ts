import type { TFunction } from 'i18next'
import { create } from 'zustand'
import type { LocalizedMessage } from '@shared/types'
import {
  DEFAULT_DEMO_SHORTCUTS,
  type DemoShortcutAction,
  type DemoShortcuts,
} from '@shared/replays/demo-shortcuts'
import { readDemoShortcuts, resetDemoShortcut, setDemoShortcut } from './client'

interface DemoShortcutsState {
  map: DemoShortcuts
  loaded: boolean
  error: LocalizedMessage | null
  /** Reads main's remembered keys once; calls while loading share the pending read. */
  load: () => Promise<void>
  /** Takes the map main answers with; a refusal leaves the old keys and sets `error`. */
  set: (action: DemoShortcutAction, key: string) => Promise<void>
  reset: (action: DemoShortcutAction) => Promise<void>
}

let loading: Promise<void> | null = null

export const useDemoShortcutsStore = create<DemoShortcutsState>((set, get) => {
  const take = (result: Awaited<ReturnType<typeof readDemoShortcuts>>): void => {
    if (result.ok) set({ map: result.value, loaded: true, error: null })
    else set({ error: result.error })
  }
  return {
    map: DEFAULT_DEMO_SHORTCUTS,
    loaded: false,
    error: null,
    load: () => {
      if (get().loaded) return Promise.resolve()
      if (loading) return loading
      loading = (async () => {
        try {
          take(await readDemoShortcuts())
        } finally {
          loading = null
        }
      })()
      return loading
    },
    set: async (action, key) => take(await setDemoShortcut(action, key)),
    reset: async (action) => take(await resetDemoShortcut(action)),
  }
})

const NAMED_KEYS: ReadonlySet<string> = new Set([
  'Space',
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
])

/** The key as a person reads it: the named keys by their i18n word or arrow, every other key as itself. */
export function shortcutKeyLabel(key: string, t: TFunction): string {
  return NAMED_KEYS.has(key) ? t(`replays.shortcuts.key.${key}`) : key
}

/** The tooltip text and `aria-keyshortcuts` value for the key bound to `action`. */
export function shortcutHint(
  map: DemoShortcuts,
  action: DemoShortcutAction,
  t: TFunction,
): { label: string; aria: string } {
  const key = map[action]
  return { label: shortcutKeyLabel(key, t), aria: key }
}
