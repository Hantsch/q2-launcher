import { describe, expect, it } from 'vitest'
import { AUDIO_SAMPLE_RATE } from './audio-frames'
import { CEILING, HEADROOM_VOLUME, HeadroomLimiter } from './audio-limiter'

function sine(frames: number, amplitude: number): Int16Array {
  const out = new Int16Array(frames * 2)
  for (let i = 0; i < frames; i++) {
    const v = Math.round(amplitude * Math.sin((2 * Math.PI * 440 * i) / AUDIO_SAMPLE_RATE))
    out[2 * i] = v
    out[2 * i + 1] = v
  }
  return out
}

function run(limiter: HeadroomLimiter, s16: Int16Array): { l: Float32Array; r: Float32Array } {
  const frames = s16.length >> 1
  const l = new Float32Array(frames)
  const r = new Float32Array(frames)
  limiter.process(s16, l, r)
  return { l, r }
}

describe('HeadroomLimiter', () => {
  it('an overdriven signal leaves no run of full-scale samples', () => {
    // int16 full scale restores to 4.0, far above 1.0
    const input = sine(AUDIO_SAMPLE_RATE / 4, 32767)
    const { l } = run(new HeadroomLimiter(), input)
    for (const x of l) expect(Math.abs(x)).toBeLessThanOrEqual(CEILING + 1e-6)

    const out = new HeadroomLimiter().processInt16(input)
    const full = 32767 / 32768
    for (let i = 1; i < out.length; i++) {
      expect(Math.abs(out[i]) / 32768 <= CEILING + 1e-4).toBe(true)
      expect(Math.abs(out[i]) / 32768 >= full && Math.abs(out[i - 1]) / 32768 >= full).toBe(false)
    }
  })

  it('a signal below the ceiling after restore passes at x4 unchanged', () => {
    const input = sine(4800, 7000)
    const out = new HeadroomLimiter().processInt16(input)
    for (let i = 0; i < input.length; i++) {
      expect(Math.abs(out[i] - input[i] / HEADROOM_VOLUME)).toBeLessThanOrEqual(1)
    }
  })

  it('the envelope recovers to 1 within five release time constants', () => {
    const limiter = new HeadroomLimiter()
    run(limiter, new Int16Array([32767, 32767]))
    const releaseFrames = Math.round(0.05 * AUDIO_SAMPLE_RATE)
    const probe = new Int16Array(2 * 5 * releaseFrames).fill(1000)
    const { l } = run(limiter, probe)
    const restored = 1000 / 32768 / HEADROOM_VOLUME
    expect(l[0]).toBeLessThan(restored * 0.5)
    expect(l[l.length - 1] / restored).toBeGreaterThan(0.99)
  })

  it('state carries across calls', () => {
    const input = sine(2000, 32767)
    const whole = run(new HeadroomLimiter(), input)
    const split = new HeadroomLimiter()
    const a = run(split, input.subarray(0, 1000))
    const b = run(split, input.subarray(1000))
    expect(Array.from([...a.l, ...b.l])).toEqual(Array.from(whole.l))
    expect(Array.from([...a.r, ...b.r])).toEqual(Array.from(whole.r))
  })
})
