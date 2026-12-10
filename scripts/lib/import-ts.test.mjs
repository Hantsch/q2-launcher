import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { importTs } from './import-ts.mjs'

const ONSET = fileURLToPath(
  new URL('../../src/renderer/src/modules/replays/export/onset.ts', import.meta.url),
)
const SOUNDS = fileURLToPath(new URL('../../src/shared/demos/dm2-sounds.ts', import.meta.url))

describe('importTs', () => {
  it('loads a TypeScript module with its relative imports bundled', async () => {
    const { extractSoundEvents } = await importTs(SOUNDS)
    expect(extractSoundEvents(new Uint8Array(0))).toEqual([])
  })

  it('gives the module its own exports', async () => {
    const { detectOnsets } = await importTs(ONSET)
    expect(detectOnsets(new Float32Array(4800), 48000)).toEqual([])
  })
})
