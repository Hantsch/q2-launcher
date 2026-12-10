import manifestJson from '../../../resources/licenses/MANIFEST.json'
import { licenceManifestSchema, shipsInRelease } from '@shared/licences'
import type { ThirdPartyComponent } from '@shared/types'

const manifest = licenceManifestSchema.parse(manifestJson)

/** The components this build ships, with `{version}` in each source URL filled in. */
export function shippedComponents(version: string): ThirdPartyComponent[] {
  return manifest.filter(shipsInRelease).map((entry) => ({
    id: entry.id,
    name: entry.name,
    license: entry.license,
    sourceUrl: entry.sourceUrl?.replaceAll('{version}', version) ?? null,
  }))
}

/** Licence file (relative to `resources/licenses`) of a shipping component, or null. */
export function shippedLicenceFile(id: string): string | null {
  return manifest.filter(shipsInRelease).find((entry) => entry.id === id)?.licenseFile ?? null
}
