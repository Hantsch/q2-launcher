import { z } from 'zod'
import { exportHandleSchema, exportSuggestedNameSchema } from './export-sink'

/** Largest Matroska chunk one push may carry; bounds main's memory per call. */
export const EXPORT_FFMPEG_PUSH_MAX_BYTES = 8 * 1024 * 1024

/** Largest video or audio bitrate the ffmpeg command line accepts. */
export const EXPORT_FFMPEG_MAX_BPS = 1e9

const demoIdSchema = z.string().min(1).max(512)

export const replaysExportFfmpegOpenSchema = z
  .object({
    demoId: demoIdSchema,
    suggestedName: exportSuggestedNameSchema,
    fps: z.number().int().min(1).max(240),
    videoBps: z.number().int().min(1).max(EXPORT_FFMPEG_MAX_BPS),
    audioBps: z.number().int().min(1).max(EXPORT_FFMPEG_MAX_BPS),
  })
  .strict()

export const replaysExportFfmpegPushSchema = z
  .object({
    handle: exportHandleSchema,
    seq: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
    bytes: z
      .instanceof(Uint8Array)
      .refine((b) => b.byteLength >= 1 && b.byteLength <= EXPORT_FFMPEG_PUSH_MAX_BYTES),
  })
  .strict()

/** Which video encoder tier the export may use; `ffmpeg` is off unless a dev build opts in. */
export type ExportFfmpegState = 'off' | 'missing' | 'ready'

export function ffmpegExportState(enabled: boolean, binaryExists: boolean): ExportFfmpegState {
  if (!enabled) return 'off'
  return binaryExists ? 'ready' : 'missing'
}

/** A release build never honours the override, whatever the environment carries. */
export function forcedVideoTier(raw: string | undefined, devBuild: boolean): 'ffmpeg' | null {
  return devBuild && raw === 'ffmpeg' ? 'ffmpeg' : null
}
