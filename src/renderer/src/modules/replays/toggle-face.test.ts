import { describe, expect, it } from 'vitest'
import { toggleShowsPlay } from './toggle-face'

describe('toggleShowsPlay', () => {
  it('a playing demo shows Pause, a paused one Play', () => {
    expect(toggleShowsPlay({ paused: false, ended: false, failed: false })).toBe(false)
    expect(toggleShowsPlay({ paused: true, ended: false, failed: false })).toBe(true)
  })

  it('a finished or failed demo shows Play', () => {
    expect(toggleShowsPlay({ paused: false, ended: true, failed: false })).toBe(true)
    expect(toggleShowsPlay({ paused: true, ended: true, failed: false })).toBe(true)
    expect(toggleShowsPlay({ paused: false, ended: false, failed: true })).toBe(true)
  })
})
