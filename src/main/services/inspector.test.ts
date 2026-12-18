import { chmod, mkdir, readdir, readFile, truncate, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { BASE_GAME_DIR, RETAIL_PAK_SIZES } from '@shared/constants'
import type { ValidationResult } from '@shared/types'
import { stubPlatform } from '../../test-support/platform'
import { installTempDir } from '../../test-support/temp-dir'
import {
  inspectInstallation,
  looksLikeQuake2,
  resolveAppBundle,
  resolveAppBundleRoot,
  suggestName,
} from './inspector'

/**
 * Story 093 D1: the inspector used to report one message, `validation.retailPaksMissing`, for two
 * different situations - pak0/pak1 present and retail-sized but pak2.pak missing (a narrow, fixable
 * "point release" gap), and the retail base paks themselves missing (a much bigger gap, closer to
 * the shareware demo). This suite pins the split: pak2-only-missing now gets its own
 * `validation.pointReleaseMissing` key, pak1-also-missing keeps `validation.retailPaksMissing`, and
 * both (plus the untouched `validation.pak0NotRetail`) now carry `fix: 'install-game-files'`. The
 * derived installation `status` must not move either way, since no severity changed - only messages
 * and the `fix` field did.
 */

const dirTemp = installTempDir('q2-launcher-inspector-')
let dir: string
let rootPath: string
let baseDir: string

beforeEach(async () => {
  dir = dirTemp()
  rootPath = join(dir, 'game')
  baseDir = join(rootPath, BASE_GAME_DIR)
  await mkdir(baseDir, { recursive: true })
  // A root-level executable so the `executable` check doesn't add noise to these `base-paks`
  // assertions. On non-Windows, `looksExecutable` (fs-utils.ts) checks the exec bit rather than
  // the `.exe` extension, so the fixture needs it set too (story 100 D3's established pattern,
  // see `installations.test.ts`'s `writePlayableRoot`).
  await writeFile(join(rootPath, 'q2pro.exe'), 'stand-in executable')
  if (process.platform !== 'win32') await chmod(join(rootPath, 'q2pro.exe'), 0o755)
})

afterEach(async () => {})

/** Writes a fixture pak of an exact byte length instantly, via a sparse file - see upgrade-job.test.ts. */
async function writePakOfSizeIn(dirPath: string, name: string, size: number): Promise<void> {
  const path = join(dirPath, name)
  await writeFile(path, '')
  await truncate(path, size)
}

async function writePakOfSize(name: string, size: number): Promise<void> {
  await writePakOfSizeIn(baseDir, name, size)
}

async function writeRetailPak0AndPak1(): Promise<void> {
  await writePakOfSize('pak0.pak', RETAIL_PAK_SIZES['pak0.pak'])
  await writePakOfSize('pak1.pak', RETAIL_PAK_SIZES['pak1.pak'])
}

function findCheck(checks: { id: string }[], id: string) {
  return checks.find((c) => c.id === id)
}

/**
 * Story 100 D4: Q2PRO and yquake2 gained Linux markers/executables alongside the existing Windows
 * ones (`.so` markers, extension-less binary names) in `src/shared/types/engine.ts`. These tests
 * prove `classifyEngine` (exercised indirectly through `inspectInstallation`) matches the new
 * Linux-shaped roots without disturbing the existing Windows-shaped ones, and that classification
 * never branches on the host platform - a folder already on disk classifies the same everywhere.
 */
describe('inspectInstallation engine classification', () => {
  // Deliberately not reusing the outer `beforeEach`/`rootPath`: that fixture always writes
  // `q2pro.exe` at the root to keep the base-paks assertions noise-free, which would contaminate
  // the classification these tests are pinning. Each test here gets its own bare root instead.
  const classifyDirTemp = installTempDir('q2-launcher-inspector-classify-')
  let classifyDir: string
  let classifyRoot: string

  beforeEach(async () => {
    classifyDir = classifyDirTemp()
    classifyRoot = join(classifyDir, 'game')
    await mkdir(classifyRoot, { recursive: true })
  })

  afterEach(async () => {})

  it('classifies a Linux q2pro root as q2pro', async () => {
    await writeFile(join(classifyRoot, 'q2pro'), 'stand-in linux executable')

    const result = await inspectInstallation(classifyRoot)

    expect(result.engineKind).toBe('q2pro')
  })

  it('classifies a Linux yquake2 root as yquake2', async () => {
    await writeFile(join(classifyRoot, 'ref_gl3.so'), 'stand-in renderer lib')

    const result = await inspectInstallation(classifyRoot)

    expect(result.engineKind).toBe('yquake2')
  })

  it('still classifies a Windows q2pro root as q2pro (regression)', async () => {
    await writeFile(join(classifyRoot, 'q2pro.exe'), 'stand-in windows executable')

    const result = await inspectInstallation(classifyRoot)

    expect(result.engineKind).toBe('q2pro')
  })

  it('still classifies a Windows yquake2 root as yquake2 (regression)', async () => {
    await writeFile(join(classifyRoot, 'ref_gl3.dll'), 'stand-in renderer lib')

    const result = await inspectInstallation(classifyRoot)

    expect(result.engineKind).toBe('yquake2')
  })

  it('an R1Q2 folder on disk still classifies on linux', async () => {
    // R1Q2 has no Linux binary (story 100's engine decision), but classification only cares what
    // is on disk, not what platform could have installed it - an existing R1Q2 folder must still
    // be recognised and labelled normally regardless of host platform.
    await writeFile(join(classifyRoot, 'r1q2.exe'), 'stand-in r1q2 executable')

    const result = await inspectInstallation(classifyRoot)

    expect(result.engineKind).toBe('r1q2')
  })
})

/**
 * Story 103 D2 (AC1). `rankExecutables` is kind-aware off Windows: a folder holding both a Windows
 * `quake2.exe` and a native `quake2` must offer the one the host can actually run first, where the
 * name ranking alone picks the `.exe` (it is vanilla's first preferred name). On `win32` the
 * function is byte-for-byte what it always was and no header is read at all (AC8) - which is what
 * the second test here pins, on either host.
 *
 * The Linux half needs a genuinely `+x` file, and Windows' `stat` never reports execute bits (see
 * `fs-utils.test.ts`'s `HOST_REPORTS_EXECUTE_BITS`, same reason and same skip), so it is skipped on
 * a Windows host and proven by the `ubuntu-latest` CI leg (story 100 D1).
 */
const HOST_REPORTS_EXECUTE_BITS = process.platform !== 'win32'

/** Just enough of a header for `readBinaryKind` to identify each file by its first bytes. */
const PE_HEADER = Buffer.from([0x4d, 0x5a, 0x90, 0x00])
const ELF_HEADER = Buffer.from([0x7f, 0x45, 0x4c, 0x46])
const MACHO_HEADER = Buffer.from([0xcf, 0xfa, 0xed, 0xfe])

describe('inspectInstallation executable ranking', () => {
  // Own bare root, like the classification suite above: the outer fixture's `q2pro.exe` would be a
  // third candidate and change the very ordering these tests exist to pin.
  const mixedDirTemp = installTempDir('q2-launcher-inspector-mixed-')
  let mixedDir: string
  let mixedRoot: string
  let restorePlatform: (() => void) | undefined

  beforeEach(async () => {
    mixedDir = mixedDirTemp()
    mixedRoot = join(mixedDir, 'game')
    await mkdir(join(mixedRoot, BASE_GAME_DIR), { recursive: true })
    await writeFile(join(mixedRoot, 'quake2.exe'), PE_HEADER)
    await writeFile(join(mixedRoot, 'quake2'), ELF_HEADER)
    if (HOST_REPORTS_EXECUTE_BITS) {
      await chmod(join(mixedRoot, 'quake2.exe'), 0o755)
      await chmod(join(mixedRoot, 'quake2'), 0o755)
    }
  })

  afterEach(async () => {
    restorePlatform?.()
    restorePlatform = undefined
  })

  it.skipIf(!HOST_REPORTS_EXECUTE_BITS)(
    'on linux a native binary outranks a windows one in the same folder',
    async () => {
      restorePlatform = stubPlatform('linux')

      const result = await inspectInstallation(mixedRoot)

      expect(result.executables).toEqual([join(mixedRoot, 'quake2'), join(mixedRoot, 'quake2.exe')])
      expect(result.executableKind).toBe('elf')
    },
  )

  it('on win32 the same folder still offers quake2.exe, and reads no header', async () => {
    restorePlatform = stubPlatform('win32')

    const result = await inspectInstallation(mixedRoot)

    expect(result.executables).toEqual([join(mixedRoot, 'quake2.exe')])
    expect(result.executableKind).toBeUndefined()
  })

  it.skipIf(!HOST_REPORTS_EXECUTE_BITS)(
    'on darwin a Mach-O binary outranks a Windows PE in the same folder and detects .dylib game dirs',
    async () => {
      await writeFile(join(mixedRoot, 'quake2'), MACHO_HEADER)
      await chmod(join(mixedRoot, 'quake2'), 0o755)
      await mkdir(join(mixedRoot, 'custommod'), { recursive: true })
      await writeFile(join(mixedRoot, 'custommod', 'game.dylib'), '')
      restorePlatform = stubPlatform('darwin')

      const result = await inspectInstallation(mixedRoot)

      expect(result.executables).toEqual([join(mixedRoot, 'quake2'), join(mixedRoot, 'quake2.exe')])
      expect(result.executableKind).toBe('macho')
      expect(result.gameDirs).toContain('custommod')
    },
  )
})

/**
 * Story 103 D3. Off Windows, a `.exe` the machine settled on because it was the only candidate is
 * never silently "playable" - `executable-runnable` flags it, with the file name so the message can
 * name the culprit, and `fix: 'choose-runner'`. On Windows the same folder inspects clean: the PE
 * *is* the thing to run there, no runner question exists.
 *
 * The severity is `warn`, and the last test here is why: `error` would make `statusFrom` report
 * `'invalid'`, which the renderer's `isPlayable` refuses, so Play would stay disabled forever - even
 * after the user picks a working runner in the Runner section (D7). The refusal AC7 wants lives in
 * `LaunchService.plan()` (`launch.error.noRunner`), not in the status.
 */
describe('inspectInstallation executable-runnable check', () => {
  const peDirTemp = installTempDir('q2-launcher-inspector-pe-')
  let peDir: string
  let peRoot: string
  let restorePlatform: (() => void) | undefined

  beforeEach(async () => {
    peDir = peDirTemp()
    peRoot = join(peDir, 'game')
    await mkdir(join(peRoot, BASE_GAME_DIR), { recursive: true })
    await writeFile(join(peRoot, 'quake2.exe'), PE_HEADER)
    if (HOST_REPORTS_EXECUTE_BITS) await chmod(join(peRoot, 'quake2.exe'), 0o755)
  })

  afterEach(async () => {
    restorePlatform?.()
    restorePlatform = undefined
  })

  it.skipIf(!HOST_REPORTS_EXECUTE_BITS)(
    'a windows executable raises executable-runnable with the file name',
    async () => {
      restorePlatform = stubPlatform('linux')

      const result = await inspectInstallation(peRoot)

      expect(findCheck(result.checks, 'executable-runnable')).toEqual(
        expect.objectContaining({
          severity: 'warn',
          messageKey: 'validation.executableRunnable',
          fix: 'choose-runner',
          params: { executable: 'quake2.exe' },
        }),
      )
    },
  )

  it.skipIf(!HOST_REPORTS_EXECUTE_BITS)(
    'an installation whose only fault is executable-runnable stays playable',
    async () => {
      // Retail paks so `base-paks` stays silent and this check is genuinely the only one left -
      // otherwise the status would be someone else's verdict and the assertion would prove nothing.
      const peBase = join(peRoot, BASE_GAME_DIR)
      await writePakOfSizeIn(peBase, 'pak0.pak', RETAIL_PAK_SIZES['pak0.pak'])
      await writePakOfSizeIn(peBase, 'pak1.pak', RETAIL_PAK_SIZES['pak1.pak'])
      await writePakOfSizeIn(peBase, 'pak2.pak', RETAIL_PAK_SIZES['pak2.pak'])
      restorePlatform = stubPlatform('linux')

      const result = await inspectInstallation(peRoot)

      expect(result.checks.map((c) => c.id)).toEqual(['executable-runnable'])
      // `warning`, never `invalid`: `isPlayable` (renderer `lib/status.ts`, pinned by its own test)
      // accepts `warning`, so Play stays pressable and the user can pick a runner and launch.
      expect(result.status).toBe('warning')
    },
  )

  it.skipIf(!HOST_REPORTS_EXECUTE_BITS)(
    'on darwin a windows executable raises executable-runnable with the macOS message key',
    async () => {
      restorePlatform = stubPlatform('darwin')

      const result = await inspectInstallation(peRoot)

      expect(findCheck(result.checks, 'executable-runnable')).toEqual(
        expect.objectContaining({
          severity: 'warn',
          messageKey: 'validation.executableRunnableMac',
          fix: 'choose-runner',
          params: { executable: 'quake2.exe' },
        }),
      )
    },
  )

  it('on win32 the same folder raises no executable-runnable check', async () => {
    restorePlatform = stubPlatform('win32')

    const result = await inspectInstallation(peRoot)

    expect(findCheck(result.checks, 'executable-runnable')).toBeUndefined()
  })
})

describe('inspectInstallation base-paks', () => {
  it('reports validation.pointReleaseMissing when only pak2.pak is missing', async () => {
    await writeRetailPak0AndPak1()

    const result = await inspectInstallation(rootPath)

    const basePaks = findCheck(result.checks, 'base-paks')
    expect(basePaks).toEqual(
      expect.objectContaining({
        severity: 'warn',
        messageKey: 'validation.pointReleaseMissing',
        fix: 'install-game-files',
      }),
    )
    expect(result.status).toBe('warning')
  })

  it('still reports validation.retailPaksMissing, now with a fix, when pak1.pak is also missing', async () => {
    await writePakOfSize('pak0.pak', RETAIL_PAK_SIZES['pak0.pak'])
    // pak1.pak intentionally absent - the base retail paks themselves are missing, not just pak2.

    const result = await inspectInstallation(rootPath)

    const basePaks = findCheck(result.checks, 'base-paks')
    expect(basePaks).toEqual(
      expect.objectContaining({
        severity: 'warn',
        messageKey: 'validation.retailPaksMissing',
        fix: 'install-game-files',
      }),
    )
    expect(result.status).toBe('warning')
  })

  it('still reports validation.pak0NotRetail at info severity, now with a fix, for a non-retail pak0.pak', async () => {
    await writePakOfSize('pak0.pak', RETAIL_PAK_SIZES['pak0.pak'] - 1)
    await writePakOfSize('pak1.pak', RETAIL_PAK_SIZES['pak1.pak'])
    await writePakOfSize('pak2.pak', RETAIL_PAK_SIZES['pak2.pak'])

    const result = await inspectInstallation(rootPath)

    const basePaks = findCheck(result.checks, 'base-paks')
    expect(basePaks).toEqual(
      expect.objectContaining({
        severity: 'info',
        messageKey: 'validation.pak0NotRetail',
        fix: 'install-game-files',
      }),
    )
    // Only an `info`-severity check is present, so the derived status is unchanged: still 'ok'.
    expect(result.status).toBe('ok')
  })

  it('reports no base-paks check at all when pak0/pak1/pak2 are all present and retail-sized', async () => {
    await writeRetailPak0AndPak1()
    await writePakOfSize('pak2.pak', RETAIL_PAK_SIZES['pak2.pak'])

    const result = await inspectInstallation(rootPath)

    expect(findCheck(result.checks, 'base-paks')).toBeUndefined()
    expect(result.status).toBe('ok')
  })
})

/**
 * Story 104 D2: the inspector wires `readSteamAppId` (`./steam`, story 104 D1) into
 * `ValidationResult.steamAppId`, mirroring the D1 fixture shape from `steam.test.ts`.
 */
describe('steam appid detection', () => {
  const steamTemp = installTempDir('q2-launcher-inspector-steam-')
  let steamDir: string

  beforeEach(() => {
    steamDir = steamTemp()
  })

  it('a folder inside a steam library records its steam appid', async () => {
    const steamappsDir = join(steamDir, 'steamapps')
    const commonDir = join(steamappsDir, 'common')
    const installRoot = join(commonDir, 'Quake 2')
    await mkdir(join(installRoot, BASE_GAME_DIR), { recursive: true })
    await writeFile(join(installRoot, 'q2pro.exe'), 'stand-in executable')
    if (process.platform !== 'win32') await chmod(join(installRoot, 'q2pro.exe'), 0o755)
    await writeFile(
      join(steamappsDir, 'appmanifest_2320.acf'),
      '"AppState"\n{\n\t"appid"\t\t"2320"\n\t"installdir"\t\t"Quake 2"\n}\n',
      'utf8',
    )

    const result = await inspectInstallation(installRoot)

    expect(result.steamAppId).toBe('2320')
  })
})

describe('looksLikeQuake2 is the one rule for what counts as a game folder', () => {
  it('looksLikeQuake2 accepts a base-game or known-engine folder and rejects a missing one', async () => {
    expect(looksLikeQuake2(await inspectInstallation(rootPath))).toBe(true)
    expect(looksLikeQuake2(await inspectInstallation(join(dir, 'nope')))).toBe(false)
  })

  it('looksLikeQuake2 decides each validation shape', () => {
    const validation = (
      status: ValidationResult['status'],
      baseDirSeverity: 'error' | 'ok' | undefined,
      engineKind: ValidationResult['engineKind'],
    ): ValidationResult => ({
      status,
      checks:
        baseDirSeverity === undefined
          ? []
          : [
              {
                id: 'base-game-dir',
                severity: baseDirSeverity,
                messageKey: 'validation.baseGameDir',
              },
            ],
      gameDirs: [],
      executables: [],
      engineKind,
      engines: [],
      checkedAt: '2026-01-01T00:00:00.000Z',
    })

    const table: [string, ValidationResult, boolean][] = [
      ['missing folder', validation('missing', undefined, 'q2pro'), false],
      ['no base game and unknown engine', validation('invalid', 'error', 'unknown'), false],
      ['no base game but a known engine', validation('invalid', 'error', 'q2pro'), true],
      ['base game present', validation('ok', undefined, 'unknown'), true],
    ]
    for (const [label, result, expected] of table) {
      expect(looksLikeQuake2(result), label).toBe(expected)
    }
  })

  it('looksLikeQuake2 is defined only in inspector.ts', async () => {
    const srcMain = join(__dirname, '..')
    const files = (await readdir(srcMain, { recursive: true })).filter(
      (f) => f.endsWith('.ts') && !/.test.ts$|.test-helpers.ts$/.test(f),
    )
    const definers: string[] = []
    const qualifiers: string[] = []
    for (const f of files) {
      const text = await readFile(join(srcMain, f), 'utf8')
      const rel = f.replaceAll('\\', '/')
      if (text.includes('function looksLikeQuake2(')) definers.push(rel)
      if (text.includes('function qualifies')) qualifiers.push(rel)
    }
    expect(definers).toEqual(['services/inspector.ts'])
    expect(qualifiers).toEqual([])
  })
})

describe('engine detection in the root', () => {
  const enginesDirTemp = installTempDir('q2-launcher-inspector-engines-')
  let enginesDir: string
  let enginesRoot: string

  beforeEach(async () => {
    enginesDir = enginesDirTemp()
    enginesRoot = join(enginesDir, 'game')
    await mkdir(join(enginesRoot, BASE_GAME_DIR), { recursive: true })
  })

  afterEach(async () => {})

  async function writeBinary(name: string): Promise<void> {
    await writeFile(join(enginesRoot, name), 'stand-in executable')
    if (process.platform !== 'win32') await chmod(join(enginesRoot, name), 0o755)
  }

  it('reports every known engine in the root', async () => {
    await writeBinary('r1q2.exe')
    await writeBinary('q2pro.exe')
    await writeBinary('kmquake2.exe')

    const result = await inspectInstallation(enginesRoot)

    expect(
      result.engines.map(({ kind, executablePath, supported }) => ({
        kind,
        executablePath,
        supported,
      })),
    ).toEqual([
      { kind: 'r1q2', executablePath: join(enginesRoot, 'r1q2.exe'), supported: true },
      { kind: 'q2pro', executablePath: join(enginesRoot, 'q2pro.exe'), supported: true },
      { kind: 'kmquake2', executablePath: join(enginesRoot, 'kmquake2.exe'), supported: false },
    ])
  })

  it('a folder with r1q2 and q2pro defaults to q2pro', async () => {
    await writeBinary('r1q2.exe')
    await writeBinary('q2pro.exe')

    const result = await inspectInstallation(enginesRoot)

    expect(result.engineKind).toBe('q2pro')
    expect(result.executables[0]).toBe(join(enginesRoot, 'q2pro.exe'))
  })

  it('a folder whose only client is q2pro64.exe is detected as Q2PRO', async () => {
    await writeBinary('q2pro64.exe')

    const result = await inspectInstallation(enginesRoot)

    expect(result.engineKind).toBe('q2pro')
    expect(result.engines.map((engine) => engine.kind)).toEqual(['q2pro'])
    expect(result.executables[0]).toBe(join(enginesRoot, 'q2pro64.exe'))
  })

  it('a folder with q2pro.exe and q2pro64.exe is one Q2PRO engine that prefers q2pro64.exe', async () => {
    await writeBinary('q2pro.exe')
    await writeBinary('q2pro64.exe')

    const result = await inspectInstallation(enginesRoot)

    expect(result.engineKind).toBe('q2pro')
    expect(result.engines).toEqual([
      {
        kind: 'q2pro',
        executablePath: join(enginesRoot, 'q2pro64.exe'),
        executablePaths: [join(enginesRoot, 'q2pro64.exe'), join(enginesRoot, 'q2pro.exe')],
        supported: true,
      },
    ])
    expect(result.executables[0]).toBe(join(enginesRoot, 'q2pro64.exe'))
  })

  it('a dedicated server binary is not an engine', async () => {
    await writeBinary('r1q2ded.exe')

    const result = await inspectInstallation(enginesRoot)

    expect(result.engines).toEqual([])
  })

  it('quake2.exe counts once', async () => {
    await writeBinary('quake2.exe')

    const result = await inspectInstallation(enginesRoot)

    expect(result.engines.map((e) => e.kind)).toEqual(['vanilla'])
  })

  it('a missing chosen executable with another engine offers choose-engine', async () => {
    await writeBinary('q2pro.exe')

    const result = await inspectInstallation(enginesRoot, {
      executablePath: join(enginesRoot, 'r1q2.exe'),
    })

    expect(findCheck(result.checks, 'executable')).toMatchObject({
      messageKey: 'validation.executableMissing',
      fix: 'choose-engine',
    })
  })
})

describe('macOS .app bundle unwrapping', () => {
  const bundleDir = installTempDir('q2-launcher-inspector-bundle-')
  let restorePlatform: (() => void) | undefined

  afterEach(() => {
    restorePlatform?.()
    restorePlatform = undefined
  })

  it('unwraps a .app bundle to Contents/MacOS on darwin and suggests the bundle name', async () => {
    const appPath = join(bundleDir(), 'Quake II Native.app')
    const macosDir = join(appPath, 'Contents', 'MacOS')
    await mkdir(macosDir, { recursive: true })
    restorePlatform = stubPlatform('darwin')

    expect(await resolveAppBundleRoot(appPath)).toBe(macosDir)
    expect(suggestName(macosDir)).toBe('Quake II Native')
    expect(suggestName(appPath)).toBe('Quake II Native')

    restorePlatform()
    restorePlatform = stubPlatform('linux')
    expect(await resolveAppBundleRoot(appPath)).toBe(appPath)
  })

  it.skipIf(!HOST_REPORTS_EXECUTE_BITS)(
    'pairs a split .app bundle without paks with its macOS companion data folder and classifies external q2pro',
    async () => {
      const fakeHome = join(bundleDir(), 'home')
      const appPath = join(bundleDir(), 'Quake II Native.app')
      const macosDir = join(appPath, 'Contents', 'MacOS')
      await mkdir(join(macosDir, BASE_GAME_DIR), { recursive: true })
      const exePath = join(macosDir, 'q2pro')
      await writeFile(exePath, MACHO_HEADER)
      await chmod(exePath, 0o755)

      const qomRoot = join(
        fakeHome,
        'Library',
        'Application Support',
        'Quakes on Mac',
        'games',
        'quake2-metal',
      )
      const dataDir = join(qomRoot, 'data', 'current')
      const qomHomeDir = join(qomRoot, 'home')
      await mkdir(join(dataDir, BASE_GAME_DIR), { recursive: true })
      await mkdir(join(qomHomeDir, BASE_GAME_DIR), { recursive: true })
      await writePakOfSizeIn(join(dataDir, BASE_GAME_DIR), 'pak0.pak', RETAIL_PAK_SIZES['pak0.pak'])
      await writePakOfSizeIn(join(dataDir, BASE_GAME_DIR), 'pak1.pak', RETAIL_PAK_SIZES['pak1.pak'])
      await writePakOfSizeIn(join(dataDir, BASE_GAME_DIR), 'pak2.pak', RETAIL_PAK_SIZES['pak2.pak'])

      restorePlatform = stubPlatform('darwin')
      const resolved = await resolveAppBundle(appPath, fakeHome)
      expect(resolved.executablePath).toBe(exePath)
      expect(resolved.writeDirPath).toBe(qomHomeDir)

      const result = await inspectInstallation(resolved.rootPath, {
        executablePath: resolved.executablePath,
        writeDirPath: resolved.writeDirPath,
      })
      expect(result.engineKind).toBe('q2pro')
      expect(result.status).toBe('ok')
      expect(result.checks).toEqual([])
    },
  )
})
