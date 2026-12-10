import type { LauncherBridge } from '@shared/ipc'

/**
 * Opened from the Vite dev server in a plain browser there is no preload, and the kit's imports
 * (the shell store behind `Toasts`) need a bridge to exist at import time. Inside Electron the
 * real bridge is kept. Imported first by `main.tsx`, so it runs before any kit module.
 */
if (window.q2 === undefined) {
  const bridge: LauncherBridge = {
    invoke: (() =>
      Promise.reject(new Error('design reference: no main process'))) as LauncherBridge['invoke'],
    on: () => () => undefined,
  }
  Object.defineProperty(window, 'q2', { value: bridge })
}
