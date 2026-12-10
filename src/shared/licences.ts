import { z } from 'zod'

export const licenceEntrySchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  license: z.string().min(1),
  /** Relative to `resources/licenses`; the first segment is the packaged directory. */
  licenseFile: z.string().regex(/^[^/]+\/[^/]+$/),
  sourceUrl: z.string().optional(),
  cleared: z.boolean(),
  gatedOnClearance: z.boolean(),
  clearedRef: z.string().min(1),
})

export const licenceManifestSchema = z.array(licenceEntrySchema)

export type LicenceEntry = z.infer<typeof licenceEntrySchema>
export type LicenceManifest = z.infer<typeof licenceManifestSchema>

export interface LicenceResource {
  from: string
  to: string
  filter: string[]
}

/** A component gated on an open licence point ships only once it is cleared. */
export const shipsInRelease = (entry: LicenceEntry): boolean =>
  entry.cleared || !entry.gatedOnClearance

/** The `extraResources` entries the package must carry: one per directory, files of shipping components. */
export function licenceResources(manifest: LicenceManifest): LicenceResource[] {
  const byDir = new Map<string, string[]>()
  for (const entry of manifest.filter(shipsInRelease)) {
    const slash = entry.licenseFile.indexOf('/')
    const dir = entry.licenseFile.slice(0, slash)
    const file = entry.licenseFile.slice(slash + 1)
    byDir.set(dir, [...(byDir.get(dir) ?? []), file])
  }
  return [...byDir].map(([dir, filter]) => ({
    from: `resources/licenses/${dir}`,
    to: `licenses/${dir}`,
    filter,
  }))
}
