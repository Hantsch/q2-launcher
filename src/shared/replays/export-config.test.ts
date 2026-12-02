import { describe, expect, it } from 'vitest'
import {
  exportFileName,
  exportFrameCount,
  exportSize,
  resolveExportRange,
  validateExportSize,
} from './export-config'

describe('export size check', () => {
  it('export sizes outside 320×240…3840×2160 are refused', () => {
    for (const [w, h] of [
      [319, 240],
      [320, 239],
      [3842, 2160],
      [3840, 2162],
    ]) {
      const result = validateExportSize(w, h)
      expect(result.ok).toBe(false)
      if (!result.ok) expect(result.error.key).toBe('replays.export.error.resolution')
    }
    for (const [w, h] of [
      [320, 240],
      [1280, 720],
      [1920, 1080],
      [3840, 2160],
    ]) {
      expect(validateExportSize(w, h)).toEqual({ ok: true, value: { width: w, height: h } })
    }
  })

  it('an odd width or height is refused', () => {
    expect(validateExportSize(1921, 1080).ok).toBe(false)
    expect(validateExportSize(1920, 1081).ok).toBe(false)
  })
})

const comments = [
  { atMs: 5_000, text: 'a' },
  { atMs: 12_000, text: 'b' },
]

describe('export range', () => {
  it('whole demo runs to the end', () => {
    expect(resolveExportRange({ kind: 'whole' }, comments, 60_000)).toEqual({
      ok: true,
      value: { fromMs: 0, toMs: null },
    })
  })

  it('from the current position runs to the end', () => {
    expect(
      resolveExportRange({ kind: 'fromCurrent', positionMs: 7_000 }, comments, 60_000),
    ).toEqual({ ok: true, value: { fromMs: 7_000, toMs: null } })
  })

  it('between two marks takes them in time order', () => {
    const expected = { ok: true, value: { fromMs: 5_000, toMs: 12_000 } }
    for (const [fromAtMs, toAtMs] of [
      [5_000, 12_000],
      [12_000, 5_000],
    ]) {
      expect(
        resolveExportRange({ kind: 'betweenComments', fromAtMs, toAtMs }, comments, 60_000),
      ).toEqual(expected)
    }
  })

  it('a mark that is not a comment is refused', () => {
    const r = resolveExportRange(
      { kind: 'betweenComments', fromAtMs: 5_000, toAtMs: 9_999 },
      comments,
      60_000,
    )
    expect(r).toMatchObject({ ok: false, error: { key: 'replays.export.error.commentMissing' } })
  })

  it('from–to is clamped to the demo', () => {
    expect(
      resolveExportRange({ kind: 'fromTo', fromMs: -500, toMs: 90_000 }, comments, 60_000),
    ).toEqual({ ok: true, value: { fromMs: 0, toMs: 60_000 } })
  })

  it('a range shorter than a frame is refused', () => {
    const key = 'replays.export.error.emptyRange'
    const refused = [
      resolveExportRange({ kind: 'fromTo', fromMs: 1_000, toMs: 1_020 }, comments, 60_000),
      resolveExportRange({ kind: 'fromTo', fromMs: 70_000, toMs: 80_000 }, comments, 60_000),
      resolveExportRange({ kind: 'fromCurrent', positionMs: 60_000 }, comments, 60_000),
    ]
    for (const r of refused) expect(r).toMatchObject({ ok: false, error: { key } })
  })

  it('an unknown duration leaves the end open', () => {
    expect(resolveExportRange({ kind: 'fromCurrent', positionMs: 7_000 }, comments, null)).toEqual({
      ok: true,
      value: { fromMs: 7_000, toMs: null },
    })
    expect(exportFrameCount({ fromMs: 7_000, toMs: null }, 30, null)).toBeNull()
  })
})

describe('export derived values', () => {
  it('10–20 s at 30 fps is 300 frames', () => {
    expect(exportFrameCount({ fromMs: 10_000, toMs: 20_000 }, 30, 60_000)).toBe(300)
    expect(exportFrameCount({ fromMs: 10_000, toMs: null }, 30, 20_000)).toBe(300)
  })

  it('sizes per resolution and aspect', () => {
    expect(exportSize('1080p', '16:9')).toEqual({ width: 1920, height: 1080 })
    expect(exportSize('1080p', '4:3')).toEqual({ width: 1440, height: 1080 })
    expect(exportSize('720p', '16:9')).toEqual({ width: 1280, height: 720 })
    expect(exportSize('720p', '4:3')).toEqual({ width: 960, height: 720 })
    for (const res of ['1080p', '720p'] as const) {
      for (const aspect of ['16:9', '4:3'] as const) {
        const { width, height } = exportSize(res, aspect)
        expect(validateExportSize(width, height).ok).toBe(true)
      }
    }
  })

  it('file names carry the range', () => {
    expect(exportFileName('match.dm2', { fromMs: 0, toMs: null })).toBe('match.mp4')
    expect(exportFileName('match.dm2', { fromMs: 10_900, toMs: 20_100 })).toBe('match_10-21s.mp4')
    expect(exportFileName('my.match.dm2', { fromMs: 7_000, toMs: null })).toBe('my.match_7-end.mp4')
  })
})
