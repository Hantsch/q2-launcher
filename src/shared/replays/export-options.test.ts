import { describe, expect, it } from 'vitest'
import {
  EXPORT_OPTIONS_DEFAULTS,
  exportOptionsSchema,
  presetBitrates,
  renderExportFileName,
  validateExportNameTemplate,
  type ExportNameFacts,
} from './export-options'

const facts: ExportNameFacts = {
  demoFileName: 'duel.dm2',
  range: { fromMs: 10_000, toMs: 20_000 },
  durationMs: 60_000,
  resolution: '1080p',
  fps: 30,
  speed: 1,
}

describe('export options', () => {
  it('each preset has its fixed video and audio bitrate', () => {
    const table = {
      '1080p60': [4, 12, 24],
      '1080p30': [3, 8, 16],
      '720p60': [2, 6, 12],
      '720p30': [1.5, 4, 8],
    } as const
    const audio = [128_000, 192_000, 192_000]
    for (const [key, mbit] of Object.entries(table)) {
      const resolution = key.slice(0, -2) as '1080p' | '720p'
      const fps = Number(key.slice(-2)) as 60 | 30
      ;(['small', 'standard', 'high'] as const).forEach((preset, i) => {
        expect(presetBitrates(preset, resolution, fps)).toEqual({
          videoBps: mbit[i] * 1_000_000,
          audioBps: audio[i],
        })
      })
    }
  })

  it('a file name template resolves to a safe .mp4 name', () => {
    expect(renderExportFileName('{demo}_{from}-{to}_{res}', facts)).toBe('duel_10-20_1080p.mp4')
    expect(renderExportFileName('a/b\\c:d?e', facts)).toBe('a_b_c_d_e.mp4')
    expect(renderExportFileName('{demo}.mp4', facts)).toBe('duel.mp4')
    expect(renderExportFileName('{demo}_{speed}_{fps}...', facts)).toBe('duel_1x_30.mp4')
    expect(
      renderExportFileName('{to}', {
        ...facts,
        range: { fromMs: 0, toMs: null },
        durationMs: null,
      }),
    ).toBe('end.mp4')
    expect(renderExportFileName('con', facts)).toBe('_con.mp4')
  })

  it('an invalid template is refused with its reason', () => {
    const reason = (t: string) => {
      const r = validateExportNameTemplate(t)
      return r.ok ? null : r.reasonKey
    }
    expect(reason('')).toBe('replays.nameTemplate.error.empty')
    expect(reason('{demo')).toBe('replays.nameTemplate.error.unclosedBrace')
    expect(reason('demo}')).toBe('replays.nameTemplate.error.strayBrace')
    expect(validateExportNameTemplate('{map}')).toMatchObject({
      ok: false,
      reasonKey: 'replays.nameTemplate.error.unknownToken',
      params: { token: 'map' },
    })
    expect(validateExportNameTemplate('{demo}_{from}-{to}_{res}{fps}{speed}').ok).toBe(true)
  })

  it('an empty rendering falls back to a safe demo stem', () => {
    const name = (demoFileName: string): string =>
      renderExportFileName('{map}', { ...facts, demoFileName })
    expect(name('a:b*c.dm2')).toBe('a_b_c.mp4')
    expect(name('x. .dm2')).toBe('x.mp4')
    expect(name('con.dm2')).toBe('_con.mp4')
    expect(name(`${'n'.repeat(150)}.dm2`)).toBe(`${'n'.repeat(120)}.mp4`)
  })

  it('the defaults parse', () => {
    expect(exportOptionsSchema.parse(EXPORT_OPTIONS_DEFAULTS)).toEqual(EXPORT_OPTIONS_DEFAULTS)
  })
})
