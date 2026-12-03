/** Options of one export and the pure rules derived from them. Pure: no node, DOM or electron. (story 308) */

import { z } from 'zod'
import { refuse, type DomainResult } from '../types/common'
import type { ExportAspect, ExportFps, ExportRange, ExportResolution } from './export-config'
import { endsWithDotOrSpace, firstInvalidChar, reservedNameIn } from './file-name-rules'
import { NAME_TEMPLATE_ERROR, splitTemplatePieces } from './name-template'

export const exportOptionsSchema = z.object({
  resolution: z.enum(['1080p', '720p']) satisfies z.ZodType<ExportResolution>,
  fps: z.union([z.literal(60), z.literal(30)]) satisfies z.ZodType<ExportFps>,
  aspect: z.enum(['16:9', '4:3']) satisfies z.ZodType<ExportAspect>,
  hud: z.enum(['asPlayback', 'off', 'noStatusbar']),
  audio: z.boolean(),
  preset: z.enum(['small', 'standard', 'high']),
  speed: z.union([z.literal(0.5), z.literal(1), z.literal(2)]),
  nameTemplate: z.string().min(1).max(200),
})

export type ExportOptions = z.infer<typeof exportOptionsSchema>
export type ExportHud = ExportOptions['hud']
export type ExportPreset = ExportOptions['preset']
export type ExportSpeed = ExportOptions['speed']

export const EXPORT_OPTIONS_DEFAULTS: ExportOptions = {
  resolution: '1080p',
  fps: 30,
  aspect: '16:9',
  hud: 'asPlayback',
  audio: true,
  preset: 'standard',
  speed: 1,
  nameTemplate: '{demo}_{from}-{to}',
}

export const EXPORT_PRESETS: readonly ExportPreset[] = ['small', 'standard', 'high']

const MBIT = 1_000_000

/** Video bit/s per preset, keyed `<resolution><fps>`. */
const VIDEO_BPS: Record<`${ExportResolution}${ExportFps}`, Record<ExportPreset, number>> = {
  '1080p60': { small: 4 * MBIT, standard: 12 * MBIT, high: 24 * MBIT },
  '1080p30': { small: 3 * MBIT, standard: 8 * MBIT, high: 16 * MBIT },
  '720p60': { small: 2 * MBIT, standard: 6 * MBIT, high: 12 * MBIT },
  '720p30': { small: 1.5 * MBIT, standard: 4 * MBIT, high: 8 * MBIT },
}

const AUDIO_BPS: Record<ExportPreset, number> = { small: 128_000, standard: 192_000, high: 192_000 }

export function presetBitrates(
  preset: ExportPreset,
  resolution: ExportResolution,
  fps: ExportFps,
): { videoBps: number; audioBps: number } {
  return { videoBps: VIDEO_BPS[`${resolution}${fps}`][preset], audioBps: AUDIO_BPS[preset] }
}

/** The `r_draw2d` value for a HUD choice; `null` leaves the game's own setting alone. */
export function hudDraw2d(hud: ExportHud): 0 | 1 | null {
  return hud === 'asPlayback' ? null : hud === 'off' ? 0 : 1
}

const EXPORT_TOKENS = ['demo', 'from', 'to', 'res', 'fps', 'speed'] as const

type ExportNameErrorKey =
  | typeof NAME_TEMPLATE_ERROR.empty
  | typeof NAME_TEMPLATE_ERROR.unclosedBrace
  | typeof NAME_TEMPLATE_ERROR.strayBrace
  | typeof NAME_TEMPLATE_ERROR.unknownToken

export function validateExportNameTemplate(text: string): DomainResult<object, ExportNameErrorKey> {
  if (text === '') return refuse(NAME_TEMPLATE_ERROR.empty)
  const split = splitTemplatePieces(text)
  if (!split.ok) return split
  for (const p of split.pieces) {
    if (p.kind === 'token' && !(EXPORT_TOKENS as readonly string[]).includes(p.name)) {
      return refuse(NAME_TEMPLATE_ERROR.unknownToken, { token: p.name })
    }
  }
  return { ok: true }
}

export interface ExportNameFacts {
  demoFileName: string
  range: ExportRange
  durationMs: number | null
  resolution: ExportResolution
  fps: ExportFps
  speed: ExportSpeed
}

const MAX_STEM = 120

function demoStem(fileName: string): string {
  const lower = fileName.toLowerCase()
  for (const ext of ['.dm2.gz', '.dm2', '.mvd2']) {
    if (lower.endsWith(ext)) return fileName.slice(0, fileName.length - ext.length)
  }
  return fileName
}

function sanitize(s: string): string {
  let out = ''
  for (const ch of s) {
    out += ch === '/' || ch === '\\' || firstInvalidChar(ch) !== null ? '_' : ch
  }
  return out
}

function cleanStem(raw: string): string {
  let name = sanitize(raw)
  if (name.toLowerCase().endsWith('.mp4')) name = name.slice(0, -4)
  while (endsWithDotOrSpace(name)) name = name.slice(0, -1)
  name = name.slice(0, MAX_STEM)
  while (endsWithDotOrSpace(name)) name = name.slice(0, -1)
  return name
}

/** `<name>.mp4` from a validated template; an invalid template falls back to the demo stem. */
export function renderExportFileName(template: string, facts: ExportNameFacts): string {
  const stem = demoStem(facts.demoFileName)
  const end = facts.range.toMs ?? facts.durationMs
  const values: Record<(typeof EXPORT_TOKENS)[number], string> = {
    demo: stem,
    from: String(Math.floor(facts.range.fromMs / 1000)),
    to: end === null ? 'end' : String(Math.ceil(end / 1000)),
    res: facts.resolution,
    fps: String(facts.fps),
    speed: `${facts.speed}x`,
  }
  const split = splitTemplatePieces(template)
  let raw = ''
  if (split.ok) {
    for (const p of split.pieces) {
      raw += p.kind === 'literal' ? p.text : ((values as Record<string, string>)[p.name] ?? '')
    }
  }

  let name = cleanStem(raw)
  if (name === '') name = cleanStem(stem)
  if (reservedNameIn(name) !== null) name = `_${name}`
  return `${name}.mp4`
}
