import { describe, expect, it } from 'vitest'
import { validateExportSize } from './export-config'

describe('export size check', () => {
  it('export sizes outside 320×240…3840×2160 are refused', () => {
    for (const [w, h] of [
      [319, 240],
      [320, 239],
      [3842, 2160],
      [3840, 2162]
    ]) {
      const result = validateExportSize(w, h)
      expect(result.ok).toBe(false)
      if (!result.ok) expect(result.error.key).toBe('replays.export.error.resolution')
    }
    for (const [w, h] of [
      [320, 240],
      [1280, 720],
      [1920, 1080],
      [3840, 2160]
    ]) {
      expect(validateExportSize(w, h)).toEqual({ ok: true, value: { width: w, height: h } })
    }
  })

  it('an odd width or height is refused', () => {
    expect(validateExportSize(1921, 1080).ok).toBe(false)
    expect(validateExportSize(1920, 1081).ok).toBe(false)
  })
})
