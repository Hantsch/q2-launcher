import { describe, expect, it } from 'vitest'
import { setExportThrottle, type ThrottleContents } from './export-throttle'

function fakeContents(initial: boolean): ThrottleContents & { calls: boolean[] } {
  const calls: boolean[] = []
  return {
    calls,
    backgroundThrottling: initial,
    setBackgroundThrottling(allowed: boolean) {
      calls.push(allowed)
      this.backgroundThrottling = allowed
    },
  }
}

describe('setExportThrottle', () => {
  it('an export turns throttling off and restores it at its end', () => {
    const contents = fakeContents(true)
    setExportThrottle(contents, true)
    expect(contents.backgroundThrottling).toBe(false)
    setExportThrottle(contents, false)
    expect(contents.backgroundThrottling).toBe(true)
  })

  it('a window that ran unthrottled stays unthrottled after the export', () => {
    const contents = fakeContents(false)
    setExportThrottle(contents, true)
    setExportThrottle(contents, true)
    setExportThrottle(contents, false)
    expect(contents.backgroundThrottling).toBe(false)
  })

  it('ending twice restores once', () => {
    const contents = fakeContents(true)
    setExportThrottle(contents, true)
    setExportThrottle(contents, false)
    setExportThrottle(contents, false)
    expect(contents.calls).toEqual([false, true])
  })
})
