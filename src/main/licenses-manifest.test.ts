import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { load } from 'js-yaml'
import { describe, expect, it } from 'vitest'
import {
  licenceManifestSchema,
  licenceResources,
  shipsInRelease,
  type LicenceManifest,
} from '../shared/licences'
import { REPO_ROOT } from '../test-support/source-tree'

const LICENSES_DIR = join(REPO_ROOT, 'resources', 'licenses')

/** Install boilerplate copied into a downloaded client, not a licence of something the app ships. */
const INSTALL_BOILERPLATE_DIR = 'licenses/r1q2'

/** Written by the engine build at release time, so it is absent from a checkout. */
const GENERATED_LICENCE_FILES = new Set(['q2pro/COPYING'])

const manifest: LicenceManifest = licenceManifestSchema.parse(
  JSON.parse(readFileSync(join(LICENSES_DIR, 'MANIFEST.json'), 'utf-8')),
)

interface Resource {
  from?: string
  to?: string
  filter?: string[]
}

const packagedLicenceResources = (): Resource[] => {
  const config = load(readFileSync(join(REPO_ROOT, 'electron-builder.yml'), 'utf-8')) as {
    extraResources?: Resource[]
  }
  return (config.extraResources ?? []).filter(
    (r) => r.to?.startsWith('licenses/') && r.to !== INSTALL_BOILERPLATE_DIR,
  )
}

describe('licence manifest', () => {
  it('the packaged licence folders are exactly what the manifest ships', () => {
    expect(packagedLicenceResources()).toEqual(licenceResources(manifest))
  })

  it('a component gated on an open licence point is in no package filter', () => {
    const filters = packagedLicenceResources().flatMap((r) =>
      (r.filter ?? []).map((f) => `${r.to?.replace(/^licenses\//, '')}/${f}`),
    )
    const gated = manifest.filter((e) => e.gatedOnClearance && !e.cleared)
    expect(gated.length).toBeGreaterThan(0)
    for (const entry of gated) expect(filters).not.toContain(entry.licenseFile)
  })

  it('every checked-in licence file of a shipping component exists', () => {
    for (const entry of manifest.filter(shipsInRelease)) {
      if (GENERATED_LICENCE_FILES.has(entry.licenseFile)) continue
      expect(existsSync(join(LICENSES_DIR, entry.licenseFile)), entry.licenseFile).toBe(true)
    }
  })

  it('clearing the AAC encoder requires its licence and the FFmpeg LGPL text in the package', () => {
    const cleared = manifest.map((e) =>
      e.id === 'aac-encoder' || e.id === 'aac-encoder-ffmpeg' ? { ...e, cleared: true } : e,
    )
    const aac = licenceResources(cleared).find((r) => r.to === 'licenses/aac-encoder')
    expect(aac?.filter).toEqual(['LICENSE', 'COPYING.LGPLv2.1'])
  })

  it('the checked-in Mediabunny licence matches the installed package', () => {
    const shipped = readFileSync(join(LICENSES_DIR, 'mediabunny', 'LICENSE'))
    const installed = readFileSync(join(REPO_ROOT, 'node_modules', 'mediabunny', 'LICENSE'))
    expect(shipped.equals(installed)).toBe(true)
  })
})
