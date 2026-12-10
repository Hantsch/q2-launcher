import { describe, expect, it } from 'vitest'
import { DEAD_TIME_MS, detectOnsets } from './onset'

const RATE = 48000

function noise(length: number, amplitude: number): Float32Array {
  const out = new Float32Array(length)
  let state = 12345
  for (let i = 0; i < length; i++) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    out[i] = (state / 0xffffffff - 0.5) * 2 * amplitude
  }
  return out
}

function addClick(pcm: Float32Array, atMs: number): void {
  const start = Math.round((atMs * RATE) / 1000)
  const length = Math.round(0.004 * RATE)
  for (let i = 0; i < length && start + i < pcm.length; i++) {
    const t = i / RATE
    pcm[start + i] += 0.5 * Math.sin(2 * Math.PI * 1500 * t) * Math.exp(-t / 0.001)
  }
}

const CLICKS_MS = [103.3, 307.7, 512.1, 718.9, 921.4, 1126.6, 1330.2, 1533.8, 1737.5, 1941.1]

describe('detectOnsets', () => {
  it('finds every click within 2 ms and nothing else', () => {
    const pcm = new Float32Array(RATE * 2.2)
    for (const ms of CLICKS_MS) addClick(pcm, ms)
    const found = detectOnsets(pcm, RATE)
    expect(found).toHaveLength(CLICKS_MS.length)
    CLICKS_MS.forEach((ms, i) => expect(Math.abs(found[i] - ms)).toBeLessThanOrEqual(2))
  })

  it('clicks over a -60 dBFS noise floor are found', () => {
    // Uniform noise of peak 10^(-60/20) * sqrt(3) has an RMS of -60 dBFS.
    const pcm = noise(RATE * 2.2, 10 ** (-60 / 20) * Math.sqrt(3))
    for (const ms of CLICKS_MS) addClick(pcm, ms)
    const found = detectOnsets(pcm, RATE)
    expect(found).toHaveLength(CLICKS_MS.length)
    CLICKS_MS.forEach((ms, i) => expect(Math.abs(found[i] - ms)).toBeLessThanOrEqual(2))
  })

  it('a sustained tone is one onset', () => {
    const pcm = new Float32Array(RATE)
    const from = Math.round(0.2 * RATE)
    for (let i = from; i < pcm.length; i++) pcm[i] = 0.4 * Math.sin((2 * Math.PI * 440 * i) / RATE)
    const found = detectOnsets(pcm, RATE)
    expect(found).toHaveLength(1)
    expect(Math.abs(found[0] - 200)).toBeLessThanOrEqual(2)
  })

  it('a second click inside the dead time is not reported', () => {
    const pcm = new Float32Array(RATE)
    addClick(pcm, 200.3)
    addClick(pcm, 200.3 + DEAD_TIME_MS / 2)
    expect(detectOnsets(pcm, RATE)).toHaveLength(1)
  })

  it('rejects a non-positive sample rate', () => {
    expect(() => detectOnsets(new Float32Array(10), 0)).toThrow()
  })
})
