import { BrowserWindow, type IpcMainInvokeEvent } from 'electron'
import type { WindowChromeState } from '@shared/ipc'
import {
  windowCloseSchema,
  windowExportThrottleSchema,
  windowGetStateSchema,
  windowMinimizeSchema,
  windowSetFullScreenSchema,
  windowToggleMaximizeSchema,
} from '@shared/ipc-schemas'
import { chromeState } from '../lib/chrome-state'
import { setExportThrottle } from '../lib/export-throttle'
import { handle } from './index'

/**
 * Window controls for the custom title bar.
 *
 * Every handler acts on the window that sent the request rather than on a
 * captured reference, so this stays correct if the launcher ever opens a second
 * window.
 */
export function registerWindowIpc(offscreen: boolean): void {
  handle('window:minimize', windowMinimizeSchema, (_payload, event) => {
    windowFrom(event)?.minimize()
  })

  handle('window:toggleMaximize', windowToggleMaximizeSchema, (_payload, event) => {
    const window = windowFrom(event)
    if (!window) return
    if (window.isMaximized()) window.unmaximize()
    else window.maximize()
  })

  handle('window:close', windowCloseSchema, (_payload, event) => {
    windowFrom(event)?.close()
  })

  handle('window:exportThrottle', windowExportThrottleSchema, ({ active }, event) => {
    setExportThrottle(event.sender, active)
  })

  // An offscreen harness run must stay off every display, which a fullscreen window would not.
  handle('window:setFullScreen', windowSetFullScreenSchema, ({ enter }, event) => {
    if (offscreen) return
    windowFrom(event)?.setFullScreen(enter)
  })

  handle('window:getState', windowGetStateSchema, (_payload, event): WindowChromeState => {
    return chromeState(windowFrom(event))
  })
}

function windowFrom(event: IpcMainInvokeEvent): BrowserWindow | null {
  return BrowserWindow.fromWebContents(event.sender)
}
