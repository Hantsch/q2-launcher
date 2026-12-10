import { describe, expect, it } from 'vitest'
import { stepCadence } from './step-cadence'

const RATES = [24, 25, 30, 50, 60]

describe('stepCadence', () => {
  it.each(RATES)('every cadence sums to exactly 10 000 ms over 10 s (%i fps)', (fps) => {
    const total = stepCadence(fps, 10 * fps).reduce((a, b) => a + b, 0)
    expect(total).toBe(10000)
  })

  it.each(RATES)('no step deviates from 1000/fps by more than 1 ms (%i fps)', (fps) => {
    for (const ms of stepCadence(fps, 10 * fps)) {
      expect(Math.abs(ms - 1000 / fps)).toBeLessThanOrEqual(1)
    }
  })
})
