import { describe, expect, it } from 'vitest'
import { expectedFileTimes, judge } from './av-sync.mjs'

const sound = (timeMs, extra = {}) => ({
  timeMs,
  kind: 'sound',
  entity: 1,
  name: 'weapons/blastf1a.wav',
  volume: 1,
  attenuation: 0,
  fromPov: true,
  ...extra,
})

const events = (n = 10) => Array.from({ length: n }, (_, i) => sound(1000 + i * 500))
const expectedOf = (evs = events()) => expectedFileTimes(evs, { fromMs: 1000, toMs: 100000 })
const timestamps = (n, fps = 30) => Array.from({ length: n }, (_, i) => i * Math.round(1e6 / fps))

function run(over = {}) {
  const expected = over.expected ?? expectedOf()
  return judge({
    expected,
    onsetsMs: expected.map((e) => e.fileMs + (over.shift ?? 0)),
    audioDurationMs: 6000,
    videoDurationMs: 6000,
    videoTimestampsUs: timestamps(30),
    fps: 30,
    injectedOffsetMs: 0,
    ...over,
  })
}

describe('av-sync judge', () => {
  it('in-sync events pass with median and max reported', () => {
    const report = run({ shift: 5 })
    expect(report.pass).toBe(true)
    expect(report.medianDeltaMs).toBeCloseTo(5)
    expect(report.maxDeltaMs).toBeCloseTo(5)
  })

  it('a pair beyond one 60 fps frame fails the check', () => {
    const expected = expectedOf()
    const onsetsMs = expected.map((e, i) => e.fileMs + (i === 3 ? 25 : 0))
    const report = run({ expected, onsetsMs })
    expect(report.pass).toBe(false)
    expect(report.maxDeltaMs).toBeCloseTo(25)
  })

  it('an audible expected event without a partner fails and names its attenuation', () => {
    const expected = expectedOf()
    const report = run({ expected, onsetsMs: expected.slice(1).map((e) => e.fileMs) })
    expect(report.pass).toBe(false)
    expect(report.failures.join('\n')).toMatch(/has no detected onset/)
    expect(report.failures.join('\n')).toMatch(/attenuation 0/)
  })

  it('an attenuated distant sound without a partner does not fail', () => {
    const evs = [...events(), sound(1250, { attenuation: 1, fromPov: false })]
    const expected = expectedOf(evs)
    const onsetsMs = expected.filter((e) => e.required).map((e) => e.fileMs)
    const report = run({ expected, onsetsMs })
    expect(report.unpairedRequired).toEqual([])
    expect(report.pass).toBe(true)
  })

  it('a 50 ms shift shows as a ~50 ms median and fails', () => {
    const report = run({ shift: 50, injectedOffsetMs: 50 })
    expect(report.medianDeltaMs).toBeCloseTo(50)
    expect(report.pass).toBe(false)
  })

  it('track durations more than one frame apart fail', () => {
    const report = run({ audioDurationMs: 6100 })
    expect(report.pass).toBe(false)
    expect(report.trackDeltaMs).toBe(100)
  })

  it('a video timestamp gap or repeat fails the CFR check', () => {
    const gap = timestamps(30)
    gap[10] += 5000
    expect(run({ videoTimestampsUs: gap }).cfr).toEqual({ ok: false, firstBadIndex: 10 })
    const repeat = timestamps(30)
    repeat[7] = repeat[6]
    const report = run({ videoTimestampsUs: repeat })
    expect(report.cfr.ok).toBe(false)
    expect(report.pass).toBe(false)
  })

  it('too few required events fail', () => {
    const report = run({ expected: expectedOf(events(3)) })
    expect(report.pass).toBe(false)
    expect(report.failures.join('\n')).toMatch(/too few sound events to judge/)
  })
})
