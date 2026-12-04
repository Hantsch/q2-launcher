import { create } from 'zustand'
import type { LocalizedMessage } from '@shared/types'
import { DEFAULT_HUD_OPTIONS } from '@shared/replays/hud-options'
import type { HudOptions } from '@shared/replays/player-api'
import type { PlayerMode } from '@shared/replays/player-mode'
import { readHudOptions, setHudOptions } from './client'

interface HudOptionsState {
  options: Record<PlayerMode, HudOptions>
  loaded: boolean
  error: LocalizedMessage | null
  /** Reads main's remembered HUD once; calls while loading share the pending read. */
  load: () => Promise<void>
  /** Takes the options main answers with; a refusal leaves the old value and sets `error`. */
  set: (mode: PlayerMode, options: HudOptions) => Promise<void>
}

let loading: Promise<void> | null = null

export const useHudOptionsStore = create<HudOptionsState>((set, get) => ({
  options: DEFAULT_HUD_OPTIONS,
  loaded: false,
  error: null,
  load: () => {
    if (get().loaded) return Promise.resolve()
    if (loading) return loading
    loading = (async () => {
      try {
        const result = await readHudOptions()
        if (result.ok) set({ options: result.value, loaded: true, error: null })
        else set({ error: result.error })
      } finally {
        loading = null
      }
    })()
    return loading
  },
  set: async (mode, options) => {
    const result = await setHudOptions(mode, options)
    if (result.ok) set({ options: result.value, loaded: true, error: null })
    else set({ error: result.error })
  },
}))
