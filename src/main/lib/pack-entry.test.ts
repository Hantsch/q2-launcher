import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { pakWith } from '../../test-support/pak'
import { installTempDir } from '../../test-support/temp-dir'
import { packHoldsEntry } from './pack-entry'
import type { ZipDeps } from './zip-entries'

/** A pak never reaches 7-Zip, so a missing extractor is a safe stand-in. */
const noExtractor: ZipDeps = { extractorPath: 'unused', extractorExists: false }

describe('packHoldsEntry', () => {
  const dir = installTempDir('q2-launcher-pack-entry-')

  async function pack(name: string, bytes: Buffer | string): Promise<string> {
    const path = join(dir(), name)
    await writeFile(path, bytes)
    return path
  }

  it('a pak holding the entry in another case answers true', async () => {
    const path = await pack('PAK1.PAK', pakWith(['pics/x.pcx', 'MAPS\\Q2DM1.Bsp']))
    expect(await packHoldsEntry(path, 'maps/q2dm1.bsp', noExtractor)).toBe(true)
  })

  it('a pak without it answers false', async () => {
    const path = await pack('pak0.pak', pakWith(['pics/x.pcx', 'maps/q2dm2.bsp']))
    expect(await packHoldsEntry(path, 'maps/q2dm1.bsp', noExtractor)).toBe(false)
  })

  it('a pack that is not a PACK answers null', async () => {
    const path = await pack('broken.pak', 'PACKÿÿÿ\u007fgarbage')
    expect(await packHoldsEntry(path, 'maps/q2dm1.bsp', noExtractor)).toBeNull()
  })
})
