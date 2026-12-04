import { describe, expect, it } from 'vitest'
import type { HudStats } from '@shared/replays/player-api'
import { createHudThrottle } from './live-hud-throttle'

function harness() {
  let t = 0
  let timer: { at: number; fn: () => void } | null = null
  const emitted: HudStats[] = []
  const throttle = createHudThrottle({
    now: () => t,
    setTimer: (fn, ms) => (timer = { at: t + ms, fn }),
    clearTimer: () => (timer = null),
    onEmit: (s) => emitted.push(s),
  })
  const advance = (to: number): void => {
    if (timer && timer.at <= to) {
      const { fn, at } = timer
      t = at
      timer = null
      fn()
    }
    t = to
  }
  return { throttle, emitted, advance, hasTimer: () => timer !== null }
}

const stats = (health: number): HudStats => ({ health, armor: 0, ammo: 0, frags: 0 })

describe('createHudThrottle', () => {
  it('ten HUD updates within one second reach the screen at most four times', () => {
    const h = harness()
    for (let i = 0; i < 10; i++) {
      h.advance(i * 100)
      h.throttle.push(stats(100 - i))
    }
    h.advance(999)
    expect(h.emitted.length).toBeLessThanOrEqual(4)
    h.advance(1000)
    expect(h.emitted.at(-1)).toEqual(stats(91))
  })

  it('the last value of a burst is shown when the window closes', () => {
    const h = harness()
    h.throttle.push(stats(100))
    h.advance(10)
    h.throttle.push(stats(90))
    h.advance(20)
    h.throttle.push(stats(80))
    expect(h.emitted).toEqual([stats(100)])
    h.advance(250)
    expect(h.emitted).toEqual([stats(100), stats(80)])
  })

  it('an unchanged value is not emitted twice', () => {
    const h = harness()
    h.throttle.push(stats(100))
    h.advance(300)
    h.throttle.push(stats(100))
    expect(h.emitted).toEqual([stats(100)])
  })

  it('dispose drops the pending value', () => {
    const h = harness()
    h.throttle.push(stats(100))
    h.throttle.push(stats(50))
    h.throttle.dispose()
    expect(h.hasTimer()).toBe(false)
    h.advance(1000)
    expect(h.emitted).toEqual([stats(100)])
  })
})
