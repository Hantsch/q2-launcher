import { asciiLower } from './game-dir-fs'
import { readPakDirectory } from './pak-directory'
import { listZipEntries, type ZipDeps } from './zip-entries'

/**
 * Does a `.pak` or `.pkz` hold one entry? `target` is the wanted entry, already lower-case and
 * `/`-separated (`maps/q2dm1.bsp`); archive names are compared after `\` -> `/`, ignoring ASCII
 * case. `null` means "could not tell" - an unreadable pack, a missing extractor or any other
 * extension - which callers must not confuse with `false`, a pack that was read and lacks the entry.
 * Listing a `.pkz` spawns 7-Zip, so callers that can should try `.pak` packs first. (story 363)
 */
export async function packHoldsEntry(
  path: string,
  target: string,
  zipDeps: ZipDeps,
): Promise<boolean | null> {
  const extension = asciiLower(path)
  const isTarget = (name: string): boolean => asciiLower(name.replace(/\\/g, '/')) === target

  if (extension.endsWith('.pak')) {
    const listing = await readPakDirectory(path)
    return listing.ok ? listing.names.some(isTarget) : null
  }
  if (extension.endsWith('.pkz')) {
    const listing = await listZipEntries(path, zipDeps)
    return listing.ok ? listing.entries.some((e) => !e.isFolder && isTarget(e.path)) : null
  }
  return null
}
