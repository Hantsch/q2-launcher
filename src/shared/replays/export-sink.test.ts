import { describe, expect, expectTypeOf, it } from 'vitest'
import {
  EXPORT_CHUNK_MAX_BYTES,
  replaysExportOpenSchema,
  replaysExportWriteSchema,
  type ReplaysExportOpenResult,
} from './export-sink'

const HANDLE = '3f2b8c1e-9d4a-4b6e-8a57-1c2d3e4f5a6b'

describe('export sink contract', () => {
  it('the open result carries no path-shaped field', () => {
    type Keys = ReplaysExportOpenResult extends infer M
      ? M extends unknown
        ? keyof M
        : never
      : never
    expectTypeOf<Extract<Keys, 'path' | 'dir' | 'file' | 'target'>>().toBeNever()
  })

  it('a negative position, an oversized or empty chunk and a non-uuid handle are refused', () => {
    const ok = { handle: HANDLE, position: 0, bytes: new Uint8Array(1) }
    expect(replaysExportWriteSchema.safeParse(ok).success).toBe(true)
    expect(replaysExportWriteSchema.safeParse({ ...ok, position: -1 }).success).toBe(false)
    expect(replaysExportWriteSchema.safeParse({ ...ok, position: 1.5 }).success).toBe(false)
    expect(replaysExportWriteSchema.safeParse({ ...ok, bytes: new Uint8Array(0) }).success).toBe(
      false,
    )
    expect(
      replaysExportWriteSchema.safeParse({
        ...ok,
        bytes: new Uint8Array(EXPORT_CHUNK_MAX_BYTES + 1),
      }).success,
    ).toBe(false)
    expect(replaysExportWriteSchema.safeParse({ ...ok, handle: 'not-a-uuid' }).success).toBe(false)
  })

  it('a webm open requires a .webm name', () => {
    const open = { demoId: 'd1', suggestedName: 'clip.webm', container: 'webm' }
    expect(replaysExportOpenSchema.safeParse(open).success).toBe(true)
    expect(replaysExportOpenSchema.safeParse({ ...open, suggestedName: 'clip.mp4' }).success).toBe(
      false,
    )
    expect(
      replaysExportOpenSchema.safeParse({ demoId: 'd1', suggestedName: 'clip.webm' }).success,
    ).toBe(false)
    expect(
      replaysExportOpenSchema.parse({ demoId: 'd1', suggestedName: 'clip.mp4' }).container,
    ).toBe('mp4')
  })

  it('a chunk of exactly the maximum size is accepted', () => {
    const bytes = new Uint8Array(EXPORT_CHUNK_MAX_BYTES)
    expect(replaysExportWriteSchema.safeParse({ handle: HANDLE, position: 0, bytes }).success).toBe(
      true,
    )
  })

  it('a path-shaped suggested name is refused', () => {
    for (const suggestedName of [
      '../x.mp4',
      'C:\\x.mp4',
      'a/b.mp4',
      'x.txt',
      '..mp4',
      'a\u0000.mp4',
    ]) {
      expect(replaysExportOpenSchema.safeParse({ demoId: 'd', suggestedName }).success).toBe(false)
    }
    expect(
      replaysExportOpenSchema.safeParse({ demoId: 'd', suggestedName: 'Run 1.MP4' }).success,
    ).toBe(true)
  })
})
