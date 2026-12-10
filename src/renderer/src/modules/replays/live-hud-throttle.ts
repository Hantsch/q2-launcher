import type { HudStats } from '@shared/replays/player-api'

export interface HudThrottle {
  push(stats: HudStats): void
  dispose(): void
}

export interface HudThrottleOptions {
  intervalMs?: number
  now: () => number
  setTimer: (fn: () => void, ms: number) => unknown
  clearTimer: (handle: unknown) => void
  onEmit: (stats: HudStats) => void
}

const same = (a: HudStats, b: HudStats): boolean =>
  a.health === b.health && a.armor === b.armor && a.ammo === b.ammo && a.frags === b.frags

/** Leading edge plus one trailing emit per window, so the screen sees the latest value at most 4 times a second. (story 315) */
export function createHudThrottle(opts: HudThrottleOptions): HudThrottle {
  const { intervalMs = 250, now, setTimer, clearTimer, onEmit } = opts
  let lastEmitAt = Number.NEGATIVE_INFINITY
  let lastEmitted: HudStats | null = null
  let pending: HudStats | null = null
  let timer: unknown = null

  const emit = (stats: HudStats): void => {
    lastEmitAt = now()
    if (lastEmitted !== null && same(lastEmitted, stats)) return
    lastEmitted = stats
    onEmit(stats)
  }

  return {
    push(stats) {
      const wait = lastEmitAt + intervalMs - now()
      if (wait <= 0 && timer === null) {
        emit(stats)
        return
      }
      pending = stats
      if (timer !== null) return
      timer = setTimer(() => {
        timer = null
        const value = pending
        pending = null
        if (value) emit(value)
      }, wait)
    },
    dispose() {
      if (timer !== null) clearTimer(timer)
      timer = null
      pending = null
    },
  }
}
