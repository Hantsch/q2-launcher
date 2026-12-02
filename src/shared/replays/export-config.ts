import { fail, ok, type Outcome } from '../types/common'
import type { SidecarComment } from './sidecar'

const MIN_WIDTH = 320
const MAX_WIDTH = 3840
const MIN_HEIGHT = 240
const MAX_HEIGHT = 2160

/** An export size the encoder can take; H.264 needs even dimensions. Pure: no node, no DOM. (story 301) */
export function validateExportSize(
  width: number,
  height: number,
): Outcome<{ width: number; height: number }> {
  const valid =
    Number.isInteger(width) &&
    Number.isInteger(height) &&
    width >= MIN_WIDTH &&
    width <= MAX_WIDTH &&
    height >= MIN_HEIGHT &&
    height <= MAX_HEIGHT &&
    width % 2 === 0 &&
    height % 2 === 0
  return valid ? ok({ width, height }) : fail('replays.export.error.resolution')
}

export type ExportResolution = '1080p' | '720p'
export type ExportFps = 60 | 30
export type ExportAspect = '16:9' | '4:3'

export type ExportRangeSelection =
  | { kind: 'whole' }
  | { kind: 'fromCurrent'; positionMs: number }
  | { kind: 'betweenComments'; fromAtMs: number; toAtMs: number }
  | { kind: 'fromTo'; fromMs: number; toMs: number }

export const EXPORT_DEFAULTS: {
  range: ExportRangeSelection
  resolution: ExportResolution
  fps: ExportFps
  aspect: ExportAspect
} = { range: { kind: 'whole' }, resolution: '1080p', fps: 60, aspect: '16:9' }

const EXPORT_HEIGHT: Record<ExportResolution, number> = { '1080p': 1080, '720p': 720 }
const EXPORT_ASPECT_RATIO: Record<ExportAspect, number> = { '16:9': 16 / 9, '4:3': 4 / 3 }

/** The preset names the height; the aspect decides the width. Every size is even, as H.264 needs. */
export function exportSize(
  resolution: ExportResolution,
  aspect: ExportAspect,
): { width: number; height: number } {
  const height = EXPORT_HEIGHT[resolution]
  return { width: Math.round(height * EXPORT_ASPECT_RATIO[aspect]), height }
}

/** Shortest exportable span: below one frame at the lowest offered rate nothing would be encoded. */
const MIN_RANGE_MS = 1000 / 30

/** A resolved range; `toMs: null` runs until the demo ends. */
export type ExportRange = { fromMs: number; toMs: number | null }

/** Turns what the user picked into a concrete range, clamped to the demo when its length is known. */
export function resolveExportRange(
  selection: ExportRangeSelection,
  comments: readonly SidecarComment[],
  durationMs: number | null,
): Outcome<ExportRange> {
  let fromMs = 0
  let toMs: number | null = null

  switch (selection.kind) {
    case 'whole':
      return ok({ fromMs: 0, toMs: null })
    case 'fromCurrent':
      fromMs = selection.positionMs
      break
    case 'betweenComments': {
      const known = (atMs: number): boolean => comments.some((c) => c.atMs === atMs)
      if (!known(selection.fromAtMs) || !known(selection.toAtMs)) {
        return fail('replays.export.error.commentMissing')
      }
      fromMs = Math.min(selection.fromAtMs, selection.toAtMs)
      toMs = Math.max(selection.fromAtMs, selection.toAtMs)
      break
    }
    case 'fromTo':
      fromMs = selection.fromMs
      toMs = selection.toMs
      break
  }

  fromMs = Math.max(0, fromMs)
  if (toMs !== null && durationMs !== null) toMs = Math.min(toMs, durationMs)

  const end = toMs ?? durationMs
  if (end !== null && end - fromMs < MIN_RANGE_MS) return fail('replays.export.error.emptyRange')
  return ok({ fromMs, toMs })
}

/** Frames an export will contain; null while neither the range end nor the demo length is known. */
export function exportFrameCount(
  range: ExportRange,
  fps: ExportFps,
  durationMs: number | null,
): number | null {
  const end = range.toMs ?? durationMs
  return end === null ? null : Math.round(((end - range.fromMs) * fps) / 1000)
}

/** `<stem>.mp4` for the whole demo, otherwise the range in whole seconds is part of the name. */
export function exportFileName(demoFileName: string, range: ExportRange): string {
  const stem = demoFileName.replace(/\.[^./\\]*$/, '')
  if (range.fromMs === 0 && range.toMs === null) return `${stem}.mp4`
  const from = Math.floor(range.fromMs / 1000)
  const to = range.toMs === null ? 'end' : String(Math.ceil(range.toMs / 1000))
  return `${stem}_${from}-${to}${range.toMs === null ? '' : 's'}.mp4`
}
