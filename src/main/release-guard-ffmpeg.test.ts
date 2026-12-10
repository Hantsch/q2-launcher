import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { load } from 'js-yaml'
import { describe, expect, it } from 'vitest'
import { REPO_ROOT } from '../test-support/source-tree'

/**
 * ffmpeg is a GPL binary whose licence (L5) and patents (L6) are open, so no release may package
 * it. A later story clears it by shipping `resources/licenses/MANIFEST.json`: an object whose
 * entries (an array, or a map keyed by id) include one with id/name `ffmpeg` and `cleared: true`.
 */

interface ManifestEntry {
  id?: unknown
  name?: unknown
  cleared?: unknown
}

export function ffmpegCleared(manifest: unknown): boolean {
  const entries: unknown[] = Array.isArray(manifest)
    ? manifest
    : manifest !== null && typeof manifest === 'object'
      ? Object.entries(manifest).map(([key, value]) =>
          value !== null && typeof value === 'object' ? { id: key, ...value } : { id: key },
        )
      : []
  return entries.some((entry) => {
    const e = entry as ManifestEntry
    return (e.id === 'ffmpeg' || e.name === 'ffmpeg') && e.cleared === true
  })
}

const collectExtraResources = (node: unknown, out: unknown[]): void => {
  if (Array.isArray(node)) {
    for (const item of node) collectExtraResources(item, out)
  } else if (node !== null && typeof node === 'object') {
    for (const [key, value] of Object.entries(node)) {
      if (key === 'extraResources' && Array.isArray(value)) out.push(...value)
      else collectExtraResources(value, out)
    }
  }
}

/** The extraResources entries of a parsed builder config that mention ffmpeg anywhere. */
export function ffmpegPackagingEntries(config: unknown): string[] {
  const entries: unknown[] = []
  collectExtraResources(config, entries)
  return entries.map((entry) => JSON.stringify(entry)).filter((e) => /ffmpeg/i.test(e))
}

/** Violations of the guard for one config; empty means it may ship. */
export function ffmpegGuardViolations(config: unknown, manifest: unknown): string[] {
  return ffmpegCleared(manifest) ? [] : ffmpegPackagingEntries(config)
}

const readManifest = (): unknown => {
  const path = join(REPO_ROOT, 'resources', 'licenses', 'MANIFEST.json')
  return existsSync(path) ? (JSON.parse(readFileSync(path, 'utf-8')) as unknown) : null
}

describe('ffmpeg release guard', () => {
  it('a builder config that packages ffmpeg fails while L5 is not cleared', () => {
    const config = {
      win: { extraResources: [{ from: 'resources/bin', to: 'bin', filter: ['ffmpeg.exe'] }] },
    }
    expect(ffmpegGuardViolations(config, null)).toHaveLength(1)
    expect(ffmpegGuardViolations(config, { ffmpeg: { cleared: false } })).toHaveLength(1)
    expect(ffmpegGuardViolations(config, [{ id: 'ffmpeg', cleared: true }])).toEqual([])
    expect(ffmpegGuardViolations(config, { ffmpeg: { cleared: true } })).toEqual([])
  })

  it('packages no ffmpeg in any electron-builder*.yml of the repo', () => {
    const files = readdirSync(REPO_ROOT).filter((f) => /^electron-builder.*\.yml$/.test(f))
    expect(files.length).toBeGreaterThan(0)
    const manifest = readManifest()
    for (const file of files) {
      const config = load(readFileSync(join(REPO_ROOT, file), 'utf-8'))
      expect(ffmpegGuardViolations(config, manifest), file).toEqual([])
    }
  })
})
