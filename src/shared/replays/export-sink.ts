import { z } from 'zod'

/** Largest single write the renderer may send; bounds main's memory per call. */
export const EXPORT_CHUNK_MAX_BYTES = 64 * 1024 * 1024

export const exportHandleSchema = z.string().uuid()

// Same bounds as replaysDemoIdSchema; kept local so modules/replays can import this file without a cycle.
const exportDemoIdSchema = z.string().min(1).max(512)

// The name is only a dialog suggestion, but it must never be able to carry a path or a reserved character.
const FORBIDDEN_NAME_CHARS = /[/\\:*?"<>|]/

const hasControlChar = (n: string): boolean =>
  [...n].some((c) => c.charCodeAt(0) < 0x20 || c.charCodeAt(0) === 0x7f)

export const exportSuggestedNameSchema = z
  .string()
  .min(1)
  .max(200)
  .refine((n) => /\.mp4$/i.test(n), 'must end in .mp4')
  .refine(
    (n) => !FORBIDDEN_NAME_CHARS.test(n) && !hasControlChar(n),
    'must not contain path or reserved characters',
  )
  .refine((n) => !n.includes('..'), 'must not contain ..')

export const replaysExportOpenSchema = z
  .object({ demoId: exportDemoIdSchema, suggestedName: exportSuggestedNameSchema })
  .strict()

export const replaysExportWriteSchema = z
  .object({
    handle: exportHandleSchema,
    position: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
    bytes: z
      .instanceof(Uint8Array)
      .refine((b) => b.byteLength >= 1 && b.byteLength <= EXPORT_CHUNK_MAX_BYTES),
  })
  .strict()

/** Finish and abort carry only the handle. */
export const replaysExportHandleSchema = z.object({ handle: exportHandleSchema }).strict()

/** The picked path stays in main; the renderer only ever sees an opaque handle. */
export type ReplaysExportOpenResult = { handle: string } | { cancelled: true }

export const EXPORT_ERROR_KEYS = [
  'replays.export.error.unknownHandle',
  'replays.export.error.unknownDemo',
  'replays.export.error.diskFull',
  'replays.export.error.writeFailed',
  'replays.export.error.openFailed',
  'replays.export.error.finishFailed',
  'replays.export.error.encodeFailed',
  'replays.export.error.ffmpegDisabled',
  'replays.export.error.ffmpegMissing',
  'replays.export.error.outOfOrder',
] as const
