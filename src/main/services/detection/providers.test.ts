import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { stubPlatform } from '../../../test-support/platform'
import { installTempDir } from '../../../test-support/temp-dir'
import { findSteamRoot } from './providers'

/**
 * Story 100 D2: `findSteamRoot`'s non-Windows branch probes the native and Flatpak Steam roots.
 * `home` is injected at a real temp directory (mirroring `installations.test.ts`'s fixture
 * style) rather than mocking `node:fs`, and `process.platform` is stubbed via the shared
 * `stubPlatform` helper rather than assigned directly (enforced by
 * `scripts/platform-assertions.test.mjs`).
 */

const tempDir = installTempDir('q2-launcher-providers-')
let dir: string
let home: string
let restorePlatform: () => void

beforeEach(async () => {
  dir = tempDir()
  home = join(dir, 'home')
  await mkdir(home, { recursive: true })
})

afterEach(async () => {
  restorePlatform?.()
})

describe('findSteamRoot on Linux', () => {
  it('finds the Steam root under the native Linux paths', async () => {
    restorePlatform = stubPlatform('linux')
    const steamRoot = join(home, '.steam', 'steam')
    await mkdir(steamRoot, { recursive: true })

    await expect(findSteamRoot(home)).resolves.toBe(steamRoot)
  })

  it('finds the Steam root under the native Linux data-dir fallback', async () => {
    restorePlatform = stubPlatform('linux')
    const steamRoot = join(home, '.local', 'share', 'Steam')
    await mkdir(steamRoot, { recursive: true })

    await expect(findSteamRoot(home)).resolves.toBe(steamRoot)
  })

  it('finds the Steam root under the Flatpak path', async () => {
    restorePlatform = stubPlatform('linux')
    const steamRoot = join(
      home,
      '.var',
      'app',
      'com.valvesoftware.Steam',
      '.local',
      'share',
      'Steam',
    )
    await mkdir(steamRoot, { recursive: true })

    await expect(findSteamRoot(home)).resolves.toBe(steamRoot)
  })

  it('returns null when no Steam root is present', async () => {
    restorePlatform = stubPlatform('linux')

    await expect(findSteamRoot(home)).resolves.toBeNull()
  })

  it('prefers the native ~/.steam/steam root when multiple candidates exist', async () => {
    restorePlatform = stubPlatform('linux')
    const nativeRoot = join(home, '.steam', 'steam')
    const dataDirRoot = join(home, '.local', 'share', 'Steam')
    await mkdir(nativeRoot, { recursive: true })
    await mkdir(dataDirRoot, { recursive: true })

    await expect(findSteamRoot(home)).resolves.toBe(nativeRoot)
  })
})

describe('findSteamRoot on macOS', () => {
  it('finds the Steam root under ~/Library/Application Support/Steam', async () => {
    restorePlatform = stubPlatform('darwin')
    const steamRoot = join(home, 'Library', 'Application Support', 'Steam')
    await mkdir(steamRoot, { recursive: true })

    await expect(findSteamRoot(home)).resolves.toBe(steamRoot)
  })

  it('returns null when no macOS Steam root is present', async () => {
    restorePlatform = stubPlatform('darwin')

    await expect(findSteamRoot(home)).resolves.toBeNull()
  })
})
