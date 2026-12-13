import type { BigIntStats } from 'node:fs'
import type { FileHandle } from 'node:fs/promises'
import { join } from 'node:path'
import { integratedConfigCvars } from '@shared/replays/integrated-config'
import { isInside, listDir } from '../../lib/fs-utils'
import { asciiLower } from '../../lib/game-dir-fs'

export const CONFIG_FILE_MAX_BYTES = 256 * 1024
export const CONFIG_TOTAL_MAX_BYTES = 1024 * 1024
export const CONFIG_CVAR_MAX = 2048

/** The slice of the session's fs the config reader uses. */
export interface IntegratedConfigFs {
  realpath: (path: string) => Promise<string>
  stat: (path: string) => Promise<BigIntStats>
  open: (path: string) => Promise<FileHandle>
}

/** A located game folder and the realpath of the root it must stay inside. */
export interface IntegratedConfigDir {
  dir: string
  realRoot: string
}

const FIRST = ['default.cfg', 'config.cfg']
const LAST = 'autoexec.cfg'

function rank(lowerName: string): number {
  const first = FIRST.indexOf(lowerName)
  if (first >= 0) return first
  return lowerName === LAST ? FIRST.length + 2 : FIRST.length
}

function ordered(names: readonly string[]): string[] {
  return names
    .filter((name) => name.toLowerCase().endsWith('.cfg'))
    .map((name) => ({ name, lower: asciiLower(name) }))
    .sort(
      (a, b) =>
        rank(a.lower) - rank(b.lower) || (a.lower < b.lower ? -1 : a.lower > b.lower ? 1 : 0),
    )
    .map((entry) => entry.name)
}

/**
 * The cvars the user's own cfg files set, folders lowest priority first. Bounded: a file over
 * 256 KiB is skipped, reading stops at 1 MiB in total, and a file that cannot be read is skipped.
 * (story 372)
 */
export async function readIntegratedConfig(
  dirs: readonly IntegratedConfigDir[],
  fs: IntegratedConfigFs,
): Promise<{ name: string; value: string }[]> {
  const texts: string[] = []
  let total = 0
  for (const { dir, realRoot } of dirs) {
    for (const name of ordered((await listDir(dir)).files)) {
      if (total >= CONFIG_TOTAL_MAX_BYTES) break
      const path = join(dir, name)
      let handle: FileHandle | null = null
      try {
        const realPath = await fs.realpath(path)
        if (!isInside(realRoot, realPath)) continue
        const info = await fs.stat(realPath)
        if (!info.isFile() || info.size > BigInt(CONFIG_FILE_MAX_BYTES)) continue
        handle = await fs.open(realPath)
        const bytes = await handle.readFile()
        total += bytes.byteLength
        texts.push(bytes.toString('latin1'))
      } catch {
        // gone or unreadable since the listing - the file contributes nothing
      } finally {
        await handle?.close().catch(() => undefined)
      }
    }
  }
  return integratedConfigCvars(texts).slice(-CONFIG_CVAR_MAX)
}
