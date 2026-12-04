import { describe, expect, it } from 'vitest'
import {
  DEFAULT_HUD_OPTIONS,
  HUD_CVAR_NAMES,
  hudConsoleLines,
  hudCvarSettings,
  hudDiffFromDefaults,
} from './hud-options'

describe('HUD options', () => {
  it('a HUD option outside the allowlist is refused', () => {
    for (const bad of [{ fov: 90 }, { draw2d: 3 }, 'crosshair', null, 42]) {
      expect(hudCvarSettings(bad)).toEqual({
        ok: false,
        error: { key: 'replays.player.error.hudOption' },
      })
      expect(hudConsoleLines(bad).ok).toBe(false)
    }
  })

  it('HUD options map to their cvars in a fixed order', () => {
    const result = hudCvarSettings({ crosshair: false, draw2d: 0 })
    expect(result).toEqual({
      ok: true,
      value: [
        { name: 'scr_draw2d', value: '0' },
        { name: 'crosshair', value: '0' },
      ],
    })
    expect(hudConsoleLines({ crosshair: false, draw2d: 0 })).toEqual({
      ok: true,
      value: ['scr_draw2d 0', 'crosshair 0'],
    })
    expect(HUD_CVAR_NAMES).toHaveLength(5)
  })

  it("only options that differ from the mode's defaults are kept", () => {
    expect(hudDiffFromDefaults('engine', DEFAULT_HUD_OPTIONS.engine)).toEqual({})
    expect(hudDiffFromDefaults('integrated', DEFAULT_HUD_OPTIONS.integrated)).toEqual({})
    expect(hudDiffFromDefaults('integrated', DEFAULT_HUD_OPTIONS.engine)).toEqual({
      demoBar: true,
      showPause: true,
    })
    expect(hudDiffFromDefaults('engine', { ...DEFAULT_HUD_OPTIONS.integrated, draw2d: 1 })).toEqual(
      { draw2d: 1, demoBar: false, showPause: false },
    )
  })
})
