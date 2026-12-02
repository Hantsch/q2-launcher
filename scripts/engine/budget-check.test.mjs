import { describe, expect, it } from 'vitest'
import {
  buildReference,
  checkBudget,
  compareHashes,
  formatParity,
  pinBudgets,
} from './budget-check.mjs'

const measured = {
  wasmGzipBytes: 2_000_000,
  startupMs: 400,
  firstFrameMs: 900,
  meanFrameMs: 8,
  step1080pMs: 30,
  renderer: 'swiftshader',
}

const budgets = {
  size: { wasmGzipBytes: { max: 2_500_000, origin: 'test' } },
  time: {
    startupMs: { maxFactor: 1.25, origin: 'test' },
    firstFrameMs: { maxFactor: 1.25, origin: 'test' },
    meanFrameMs: { maxFactor: 1.25, origin: 'test' },
    step1080pMs: { maxFactor: 1.25, origin: 'test' },
  },
}

describe('checkBudget', () => {
  it('within every budget there is no overrun', () => {
    expect(checkBudget(measured, measured, budgets)).toEqual([])
  })

  it('a time over its factor against the baseline is an overrun', () => {
    const slow = { ...measured, meanFrameMs: 10.5 }
    const problems = checkBudget(slow, measured, budgets)
    expect(problems).toHaveLength(1)
    expect(problems[0]).toMatchObject({ kind: 'overrun', metric: 'meanFrameMs', value: 10.5 })
    expect(problems[0].limit).toBeCloseTo(10)
    expect(problems[0].message).toMatch(/meanFrameMs: 10\.5 > 10/)
  })

  it('a time exactly at its factor is within budget', () => {
    expect(checkBudget({ ...measured, startupMs: 500 }, measured, budgets)).toEqual([])
  })

  it('a wasm over the gzip budget is an overrun', () => {
    const problems = checkBudget({ ...measured, wasmGzipBytes: 2_500_001 }, measured, budgets)
    expect(problems).toEqual([
      expect.objectContaining({ kind: 'overrun', metric: 'wasmGzipBytes', limit: 2_500_000 }),
    ])
  })

  it('a missing baseline is an error naming --baseline', () => {
    const problems = checkBudget(measured, null, budgets)
    expect(problems).toEqual([expect.objectContaining({ kind: 'missing-baseline' })])
    expect(problems[0].message).toContain('--baseline')
  })

  it('an unmeasured budget is an error naming the pin command, never a skipped check', () => {
    const unpinned = {
      size: { wasmGzipBytes: { max: null } },
      time: { ...budgets.time, step1080pMs: { maxFactor: null } },
    }
    const problems = checkBudget(measured, measured, unpinned)
    expect(problems.map((p) => [p.kind, p.metric])).toEqual([
      ['unmeasured', 'wasmGzipBytes'],
      ['unmeasured', 'step1080pMs'],
    ])
    for (const p of problems) expect(p.message).toContain('--pin')
    expect(checkBudget(measured, measured, {}).filter((p) => p.kind === 'unmeasured')).toHaveLength(
      5,
    )
  })

  it('a baseline from another renderer is an error, not a comparison', () => {
    const problems = checkBudget(measured, { ...measured, renderer: 'gpu' }, budgets)
    expect(problems).toEqual([expect.objectContaining({ kind: 'renderer-mismatch' })])
  })
})

describe('pinBudgets', () => {
  const opts = { date: '2026-12-02', origin: 'npm run engine:budget -- --pin' }

  it('gives the size 25 % headroom rounded up to 0.1 MB and every time a factor of 1.25', () => {
    const pinned = pinBudgets({ ...measured, wasmGzipBytes: 2_345_678 }, undefined, opts)
    // 2 345 678 x 1.25 = 2 932 097.5, rounded up to the next 100 000 bytes.
    expect(pinned.size.wasmGzipBytes.max).toBe(3_000_000)
    for (const metric of ['startupMs', 'firstFrameMs', 'meanFrameMs', 'step1080pMs'])
      expect(pinned.time[metric].maxFactor).toBe(1.25)
    expect(pinned).not.toHaveProperty('reference')
  })

  it('every leaf names the command and date it was pinned by', () => {
    const pinned = pinBudgets(measured, undefined, opts)
    const leaves = [pinned.size.wasmGzipBytes, ...Object.values(pinned.time)]
    expect(leaves).toHaveLength(5)
    for (const leaf of leaves) {
      expect(leaf.origin).toContain('npm run engine:budget -- --pin')
      expect(leaf.origin).toContain('2026-12-02')
    }
  })

  it('keeps an existing reference block and passes its own check', () => {
    const reference = { step1080pMs: 12, cpu: 'x', gpu: 'y', date: '2026-11-01', origin: 'z' }
    const pinned = pinBudgets(measured, { ...budgets, reference }, opts)
    expect(pinned.reference).toEqual(reference)
    expect(checkBudget(measured, measured, pinned)).toEqual([])
  })

  it('refuses a measurement with a missing value', () => {
    expect(() => pinBudgets({ ...measured, step1080pMs: undefined }, undefined, opts)).toThrow(
      /step1080pMs/,
    )
  })
})

const samples = (...hashes) => hashes.map((sha256, i) => ({ frame: (i + 1) * 15, sha256 }))

describe('compareHashes', () => {
  it('equal frame hashes report N/N equal', () => {
    const result = compareHashes(samples('a', 'b', 'c'), samples('a', 'b', 'c'))
    expect(result).toEqual({ total: 3, equal: 3, firstDifferentFrame: null })
    expect(formatParity(result)).toBe('parity: 3/3 equal')
  })

  it('frame hashes that differ name the first differing frame', () => {
    const result = compareHashes(samples('a', 'b', 'c', 'd'), samples('a', 'x', 'c', 'y'))
    expect(result).toEqual({ total: 4, equal: 2, firstDifferentFrame: 30 })
    expect(formatParity(result)).toContain('first difference at frame 30')
  })

  it('a list that is shorter than the other differs at its first missing frame', () => {
    expect(compareHashes(samples('a', 'b'), samples('a')).firstDifferentFrame).toBe(30)
  })
})

describe('buildReference', () => {
  const info = { cpu: 'cpu', gpu: 'gpu', date: '2026-12-02', origin: 'npm run engine:budget' }

  it('rejects a step slower than one 60 Hz frame', () => {
    expect(() => buildReference({ step1080pMs: 16.7 }, budgets, info)).toThrow(/60 fps/)
  })

  it('records the reference and keeps every other key', () => {
    const result = buildReference({ step1080pMs: 9.5 }, budgets, info)
    expect(result.reference).toEqual({ step1080pMs: 9.5, ...info })
    expect(result.size).toEqual(budgets.size)
    expect(result.time).toEqual(budgets.time)
  })
})
