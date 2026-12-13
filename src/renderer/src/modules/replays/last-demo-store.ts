import { create } from 'zustand'
import type { ReplaysLastDemo } from '@shared/modules/replays'
import { readLastDemo, rememberLastDemo } from './client'

interface LastDemoState {
  loaded: boolean
  value: ReplaysLastDemo | null
  /** Reads main's remembered last demo once; calls while loading share the pending read. */
  load: () => Promise<void>
  /** Keeps the value locally at once and sends it to main; main's refusal leaves the local copy. */
  remember: (value: ReplaysLastDemo) => void
}

let loading: Promise<void> | null = null

export const useLastDemoStore = create<LastDemoState>((set, get) => ({
  loaded: false,
  value: null,
  load: () => {
    if (get().loaded) return Promise.resolve()
    if (loading) return loading
    loading = (async () => {
      try {
        const result = await readLastDemo()
        if (result.ok) set({ value: result.value, loaded: true })
      } finally {
        loading = null
      }
    })()
    return loading
  },
  remember: (value) => {
    set({ value, loaded: true })
    void Promise.resolve(rememberLastDemo(value)).catch(() => {})
  },
}))
