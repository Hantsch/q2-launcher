/** The slice of Electron's WebContents the export throttle touches. */
export interface ThrottleContents {
  backgroundThrottling: boolean
  setBackgroundThrottling(allowed: boolean): void
}

// Keyed weakly so a closed window drops its entry; presence means an export is active.
const remembered = new WeakMap<object, boolean>()

/**
 * Turns background throttling off for the duration of an export and puts back what the window
 * had before. Idempotent both ways: a second `true` keeps the first remembered value, a second
 * `false` restores nothing (story 300).
 */
export function setExportThrottle(contents: ThrottleContents, active: boolean): void {
  if (active) {
    if (remembered.has(contents)) return
    remembered.set(contents, contents.backgroundThrottling)
    contents.setBackgroundThrottling(false)
    return
  }
  if (!remembered.has(contents)) return
  const previous = remembered.get(contents)!
  remembered.delete(contents)
  contents.setBackgroundThrottling(previous)
}
