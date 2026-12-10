/**
 * HUD options of a playing demo and the cvars that carry them - pure. Only the five cvars in
 * HUD_CVARS can ever be set through this map, so the renderer never composes a console line.
 *
 * Pure by contract: this file lives in `src/shared`, so no `node:*` import, no DOM types, no IPC,
 * no electron.
 */
import { fail, ok, type Outcome } from '../types'
import { hudOptionsSchema, type HudOptions } from './player-api'
import type { PlayerMode } from './player-mode'

export const HUD_CVARS = {
  draw2d: 'scr_draw2d',
  chatHud: 'scr_chathud',
  crosshair: 'crosshair',
  demoBar: 'scr_demobar',
  showPause: 'scr_showpause',
} as const satisfies Record<keyof HudOptions, string>

export const HUD_CVAR_NAMES: readonly string[] = Object.values(HUD_CVARS)

export const DEFAULT_HUD_OPTIONS: Record<PlayerMode, HudOptions> = {
  engine: { draw2d: 2, chatHud: true, crosshair: true, demoBar: true, showPause: true },
  integrated: { draw2d: 2, chatHud: true, crosshair: true, demoBar: false, showPause: false },
}

const HUD_KEYS = Object.keys(HUD_CVARS) as Array<keyof HudOptions>

const partialHudSchema = hudOptionsSchema.partial().strict()

export function hudCvarSettings(
  options: unknown,
): Outcome<ReadonlyArray<{ name: string; value: string }>> {
  const parsed = partialHudSchema.safeParse(options)
  if (!parsed.success) return fail('replays.player.error.hudOption')
  const settings: Array<{ name: string; value: string }> = []
  for (const key of HUD_KEYS) {
    const value = parsed.data[key]
    if (value === undefined) continue
    settings.push({
      name: HUD_CVARS[key],
      value: typeof value === 'boolean' ? (value ? '1' : '0') : String(value),
    })
  }
  return ok(settings)
}

export function hudConsoleLines(options: unknown): Outcome<string[]> {
  const settings = hudCvarSettings(options)
  if (!settings.ok) return settings
  return ok(settings.value.map(({ name, value }) => `${name} ${value}`))
}

export function hudDiffFromDefaults(mode: PlayerMode, options: HudOptions): Partial<HudOptions> {
  const defaults = DEFAULT_HUD_OPTIONS[mode]
  const diff: Partial<HudOptions> = {}
  for (const key of HUD_KEYS) {
    if (options[key] !== defaults[key]) Object.assign(diff, { [key]: options[key] })
  }
  return diff
}
