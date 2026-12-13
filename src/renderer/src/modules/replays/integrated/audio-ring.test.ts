import { describe, expect, it } from 'vitest'
import { AudioRing, PREBUFFER_FRAMES, QUANTUM_FRAMES } from './audio-ring'

const block = (value: number, frames = 1024): [Float32Array, Float32Array] => [
  new Float32Array(frames).fill(value),
  new Float32Array(frames).fill(-value),
]

function primed(value = 0.5): AudioRing {
  const ring = new AudioRing()
  for (let i = 0; i < PREBUFFER_FRAMES / 1024; i++) ring.push(...block(value))
  return ring
}

const quantum = (): [Float32Array, Float32Array] => [
  new Float32Array(QUANTUM_FRAMES),
  new Float32Array(QUANTUM_FRAMES),
]

describe('AudioRing', () => {
  it('a gain change applies to the very next quantum', () => {
    const ring = primed(0.5)
    const [l1, r1] = quantum()
    ring.pull(l1, r1)
    expect(l1[0]).toBe(0.5)
    expect(r1[0]).toBe(-0.5)

    ring.setGain(0.5)
    const [l2, r2] = quantum()
    ring.pull(l2, r2)
    expect(l2[0]).toBe(0.25)
    expect(r2[QUANTUM_FRAMES - 1]).toBe(-0.25)
  })

  it('an empty ring after the prebuffer counts one under-run and plays silence', () => {
    const ring = primed()
    const [l, r] = quantum()
    for (let i = 0; i < PREBUFFER_FRAMES / QUANTUM_FRAMES; i++) ring.pull(l, r)
    expect(ring.underruns).toBe(0)

    l.fill(1)
    r.fill(1)
    ring.pull(l, r)
    expect(ring.underruns).toBe(1)
    expect(l.every((v) => v === 0)).toBe(true)
    expect(r.every((v) => v === 0)).toBe(true)
  })

  it('nothing counts as an under-run before the prebuffer fills', () => {
    const ring = new AudioRing()
    ring.push(...block(0.5, PREBUFFER_FRAMES - 1))
    const [l, r] = quantum()
    ring.pull(l, r)
    ring.pull(l, r)
    expect(ring.underruns).toBe(0)
    expect(ring.consumedFrames).toBe(0)
    expect(l.every((v) => v === 0)).toBe(true)
    expect(ring.buffered).toBe(PREBUFFER_FRAMES - 1)
  })

  it('a quantum short of frames plays them, pads silence and counts consumed frames played only', () => {
    const ring = primed()
    const [l, r] = quantum()
    for (let i = 0; i < PREBUFFER_FRAMES / QUANTUM_FRAMES - 1; i++) ring.pull(l, r)
    ring.pull(l, r)
    expect(ring.consumedFrames).toBe(PREBUFFER_FRAMES)
    ring.push(...block(0.5, 100))
    ring.pull(l, r)
    expect(l[99]).toBe(0.5)
    expect(l[100]).toBe(0)
    expect(ring.consumedFrames).toBe(PREBUFFER_FRAMES + 100)
    expect(ring.underruns).toBe(1)
  })

  it('a flush drops the queue and counts it as played', () => {
    const ring = primed(0.5)
    const [l, r] = quantum()
    ring.pull(l, r)
    expect(ring.flush()).toBe(PREBUFFER_FRAMES - QUANTUM_FRAMES)
    expect(ring.buffered).toBe(0)
    expect(ring.consumedFrames).toBe(PREBUFFER_FRAMES)
    expect(ring.status()).toMatchObject({
      consumedFrames: PREBUFFER_FRAMES,
      buffered: 0,
      flushes: 1,
    })

    // Still primed: a block shorter than the prebuffer plays at once.
    ring.push(...block(0.25, QUANTUM_FRAMES))
    ring.pull(l, r)
    expect(l[0]).toBe(0.25)
    expect(ring.consumedFrames).toBe(PREBUFFER_FRAMES + QUANTUM_FRAMES)
    expect(ring.underruns).toBe(0)
  })
})
