import { rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { lstat, mkdir, readdir, readFile, rm, stat, symlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { RETAIL_PAK_SIZES } from '@shared/constants'
import { ENGINE_DEFINITIONS } from '@shared/types'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { stubPlatform } from '../../../../test-support/platform'
import { makeTempDir, makeTempDirSync, removeTempDir } from '../../../../test-support/temp-dir'
import { isWindows } from '../../../lib/platform'
import {
  assembleInstallation,
  buildAssemblePlan,
  type BuildAssemblePlanInput,
  type AssembleInstallationInput,
  type AssembleInstallationResult,
  type AssembleSource,
} from './assemble'

/**
 * Story 089 review F3: whether this sandbox can create file symlinks at all. Windows refuses
 * `symlink()` with `EPERM` unless the process is elevated or Developer Mode is on (confirmed in
 * this very dev environment), so the F3 regression test below is gated on this rather than
 * failing everywhere the fix itself was written - mirrors `extractor.test.ts`'s `realBinary.exists`
 * gate for a capability the sandbox may not have.
 */
const canSymlink = (() => {
  const dir = makeTempDirSync('q2-launcher-symlink-probe-')
  try {
    const real = join(dir, 'real.txt')
    writeFileSync(real, 'probe')
    symlinkSync(real, join(dir, 'link.txt'), 'file')
    return true
  } catch {
    return false
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})()

/**
 * Story 074 D3. AC8 is a hard negative requirement: the 3.20 point-release package's extraction
 * also contains a `ctf/` payload that must never land in the assembled `baseq2` installation,
 * alongside `xatrix/`/`rogue/` from other real-world Q2 archives. The mechanism is an allowlist,
 * not a filter, so this suite's job is to prove the *absence* of everything not on the list, not
 * merely the presence of what is - a filter-shaped bug (e.g. an accidental recursive copy) would
 * still pass a presence-only assertion.
 *
 * Story 076 D1 extends this suite: the allowlist's `from` is now an ordered candidate list (not a
 * single path), entries carry `role`/`required`, and the layouts below mirror the *real* pinned
 * archives rather than the earlier guess (demo pak0 under `Install/Data/baseq2/`, engine binary
 * named `q2pro64.exe` at the zip root, `baseq2/pak1.pak` and `baseq2/q2pro.menu` added, players
 * sourced from `baseq2/players`).
 */

// Pinned, not read from the engine table: that table's order is the detection preference, and
// the bootstrap's output name must not follow it.
const Q2PRO_ENGINE_TARGET = 'q2pro.exe'

// Read before any stub: only the real host can show whether a copy kept its execute bit.
const hostIsWindows = isWindows()

let sourceRoot: string
let targetRoot: string
let restorePlatform: () => void

beforeEach(async () => {
  // The fixtures here are the Windows packages' layouts, and the engine block follows the host
  // unless `windowsLayout` says otherwise - so the suite pins Windows to pass on any host.
  restorePlatform = stubPlatform('win32')
  sourceRoot = await makeTempDir('q2-launcher-assemble-src-')
  targetRoot = await makeTempDir('q2-launcher-assemble-dst-')
})

afterEach(async () => {
  restorePlatform()
  await removeTempDir(sourceRoot)
  await removeTempDir(targetRoot)
})

async function writeFixtureFile(relativePath: string, content = 'data'): Promise<void> {
  const path = join(sourceRoot, relativePath)
  await mkdir(join(path, '..'), { recursive: true })
  await writeFile(path, content)
}

/** Builds the fixture extraction tree: allowlisted files, plus the never-copy payloads. */
async function seedExtractionTree(): Promise<void> {
  await writeFixtureFile(join('baseq2', 'pak0.pak'))
  await writeFixtureFile(join('baseq2', 'pak1.pak'))
  await writeFixtureFile(join('baseq2', 'pak2.pak'))
  await writeFixtureFile('q2pro.exe')
  await writeFixtureFile(join('baseq2', 'gamex86_64.dll'))
  await writeFixtureFile(join('baseq2', 'q2pro.menu'))

  // Never on the allowlist - AC8's negative proof.
  await writeFixtureFile(join('ctf', 'pak0.pak'))
  await writeFixtureFile(join('ctf', 'ctf1.bsp'))
  await writeFixtureFile(join('xatrix', 'pak0.pak'))
  await writeFixtureFile(join('rogue', 'pak0.pak'))
}

async function seedVideoAndPlayers(): Promise<void> {
  await writeFixtureFile(join('baseq2', 'video', 'idlog.cin'))
  await writeFixtureFile(join('baseq2', 'video', 'end.cin'))
  await writeFixtureFile(join('baseq2', 'players', 'male', 'skin.pcx'), 'skin')
}

async function namesUnder(dir: string): Promise<string[]> {
  try {
    return (await readdir(dir)).sort()
  } catch {
    return []
  }
}

/**
 * Story 080 D2: `findSource` now restricts its search to sources whose `role` matches the plan
 * entry's own role. Most of this suite's fixtures put every role's files in the same physical
 * directory (they predate the per-role split), so this hands back one `AssembleSource` per role,
 * all pointing at the same `dir` - preserving "everything in this one tree is findable" while
 * still exercising the new role filter honestly (a q2pro-only test never needs the 'r1q2' role).
 */
function allRoleSources(dir: string, packageId = 'core'): AssembleSource[] {
  return [
    { packageId, dir, role: 'engine' },
    { packageId, dir, role: 'demo' },
    { packageId, dir, role: 'point-release' },
  ]
}

/** Core pass, then the extras pass - what a bootstrap run with the video/players toggle on does. */
async function assembleWithExtras(
  input: Omit<AssembleInstallationInput, 'scope'>,
): Promise<AssembleInstallationResult> {
  const core = await assembleInstallation({ ...input, scope: 'core' })
  const extras = await assembleInstallation({ ...input, scope: 'extras' })
  return {
    copiedFiles: [...core.copiedFiles, ...extras.copiedFiles],
    missingRequired: [...core.missingRequired, ...extras.missingRequired],
    entries: [...core.entries, ...extras.entries],
  }
}

describe('buildAssemblePlan (pure)', () => {
  it('the core plan is the fixed allowlist and the extras plan is only the glob dirs', () => {
    const off = buildAssemblePlan({ engine: 'q2pro', scope: 'core' })
    const extras = buildAssemblePlan({ engine: 'q2pro', scope: 'extras' })

    expect(extras.map((entry) => entry.to)).toEqual(['baseq2/players', 'baseq2/video'])
    expect(off.map((e) => e.to).sort()).toEqual(
      [
        'baseq2/gamex86_64.dll',
        'baseq2/pak0.pak',
        'baseq2/pak1.pak',
        'baseq2/pak2.pak',
        'baseq2/q2pro.menu',
        Q2PRO_ENGINE_TARGET,
      ].sort(),
    )
  })

  it('never plans a ctf/xatrix/rogue candidate, whatever the toggle', () => {
    for (const scope of ['core', 'extras'] as const) {
      const plan = buildAssemblePlan({ engine: 'q2pro', scope })
      for (const entry of plan) {
        for (const candidate of entry.from) {
          expect(candidate.startsWith('ctf')).toBe(false)
          expect(candidate.startsWith('xatrix')).toBe(false)
          expect(candidate.startsWith('rogue')).toBe(false)
        }
      }
    }
  })

  it('tags every entry with its role and required-ness per the story mapping', () => {
    const plan = buildAssemblePlan({ engine: 'q2pro', scope: 'core' })
    const byTo = new Map(plan.map((entry) => [entry.to, entry]))

    expect(byTo.get('baseq2/pak0.pak')).toMatchObject({ role: 'demo', required: true })
    expect(byTo.get('baseq2/pak1.pak')).toMatchObject({ role: 'point-release', required: true })
    expect(byTo.get('baseq2/pak2.pak')).toMatchObject({ role: 'point-release', required: true })
    expect(byTo.get(Q2PRO_ENGINE_TARGET)).toMatchObject({ role: 'engine', required: true })
    expect(byTo.get('baseq2/gamex86_64.dll')).toMatchObject({ role: 'engine', required: true })
    expect(byTo.get('baseq2/q2pro.menu')).toMatchObject({ role: 'engine', required: false })
  })
})

describe('the Q2PRO engine layout follows the platform', () => {
  async function seedLinuxEngine(): Promise<void> {
    await writeFixtureFile('q2pro')
    await writeFixtureFile(join('baseq2', 'gamex86_64.so'))
  }

  it('a Linux Q2PRO package installs q2pro and its .so as an executable engine', async () => {
    // The Windows binaries sit in the same tree: none of them may leak into a Linux install.
    await seedExtractionTree()
    await seedLinuxEngine()

    const result = await assembleInstallation({
      sources: allRoleSources(sourceRoot),
      targetRoot,
      engine: 'q2pro',
      scope: 'core',
      windowsLayout: false,
    })

    expect(result.missingRequired).toEqual([])
    expect(await namesUnder(targetRoot)).toEqual(['baseq2', 'q2pro'])
    expect(await namesUnder(join(targetRoot, 'baseq2'))).toEqual(
      ['gamex86_64.so', 'pak0.pak', 'pak1.pak', 'pak2.pak', 'q2pro.menu'].sort(),
    )
    // Windows has no execute bit for `stat` to report; elsewhere it is what makes `q2pro` launchable.
    if (!hostIsWindows) {
      expect((await stat(join(targetRoot, 'q2pro'))).mode & 0o111).not.toBe(0)
    }
  })

  it('a Linux Q2PRO package without its .so game module is not installable', async () => {
    await seedExtractionTree()
    await writeFixtureFile('q2pro')

    const result = await assembleInstallation({
      sources: allRoleSources(sourceRoot),
      targetRoot,
      engine: 'q2pro',
      scope: 'core',
      windowsLayout: false,
    })

    expect(result.missingRequired).toEqual([{ role: 'engine', from: ['baseq2/gamex86_64.so'] }])
  })

  it('the Windows Q2PRO layout is unchanged', async () => {
    const plan = buildAssemblePlan({ engine: 'q2pro', scope: 'core', windowsLayout: true })
    expect(plan.filter((entry) => entry.role === 'engine')).toStrictEqual([
      {
        from: ['q2pro.exe', 'q2pro64.exe'],
        to: Q2PRO_ENGINE_TARGET,
        role: 'engine',
        required: true,
      },
      {
        from: ['baseq2/gamex86_64.dll'],
        to: 'baseq2/gamex86_64.dll',
        role: 'engine',
        required: true,
      },
      { from: ['baseq2/q2pro.menu'], to: 'baseq2/q2pro.menu', role: 'engine', required: false },
    ])

    await seedExtractionTree()
    await seedLinuxEngine()
    const result = await assembleInstallation({
      sources: allRoleSources(sourceRoot),
      targetRoot,
      engine: 'q2pro',
      scope: 'core',
      windowsLayout: true,
    })

    expect(result.missingRequired).toEqual([])
    expect(await namesUnder(targetRoot)).toEqual(['baseq2', Q2PRO_ENGINE_TARGET].sort())
    expect(await namesUnder(join(targetRoot, 'baseq2'))).not.toContain('gamex86_64.so')
  })
})

describe('core and extras plans are disjoint', () => {
  const combos: Omit<BuildAssemblePlanInput, 'scope'>[] = [
    { engine: 'q2pro' },
    { engine: 'r1q2' },
    { engine: 'q2pro', dataSource: 'free-download' },
    { engine: 'q2pro', dataSource: 'store-copy' },
    { dataSource: 'store-copy' },
    { engine: 'r1q2', dataSource: 'existing-folder', folderPakNames: ['pak0.pak', 'pak1.pak'] },
  ]

  it.each(combos)(
    '%o: no extras target equals or prefixes a core target, or vice versa',
    (combo) => {
      const input = combo
      const core = buildAssemblePlan({ ...input, scope: 'core' }).map((entry) => entry.to)
      const extras = buildAssemblePlan({ ...input, scope: 'extras' }).map((entry) => entry.to)
      expect(core.length).toBeGreaterThan(0)
      expect(extras.length).toBeGreaterThan(0)

      const nests = (a: string, b: string): boolean => a === b || b.startsWith(`${a}/`)
      for (const c of core) {
        for (const e of extras) {
          expect(nests(c, e) || nests(e, c), `${c} vs ${e}`).toBe(false)
        }
      }
    },
  )
})

describe('assembleInstallation', () => {
  it('toggle off: copies exactly the allowlisted files, ctf/xatrix/rogue/video/players absent', async () => {
    await seedExtractionTree()
    await seedVideoAndPlayers()

    const result = await assembleInstallation({
      sources: allRoleSources(sourceRoot),
      targetRoot,
      engine: 'q2pro',
      scope: 'core',
    })

    expect(result.copiedFiles.sort()).toEqual(
      [
        'baseq2/gamex86_64.dll',
        'baseq2/pak0.pak',
        'baseq2/pak1.pak',
        'baseq2/pak2.pak',
        'baseq2/q2pro.menu',
        Q2PRO_ENGINE_TARGET,
      ].sort(),
    )

    // Positive: the allowlisted files landed, including the engine's own game module DLL.
    expect(await namesUnder(join(targetRoot, 'baseq2'))).toEqual(
      ['gamex86_64.dll', 'pak0.pak', 'pak1.pak', 'pak2.pak', 'q2pro.menu'].sort(),
    )
    expect(await namesUnder(targetRoot)).toEqual(['baseq2', Q2PRO_ENGINE_TARGET].sort())

    // Negative (AC8's actual proof): nothing else exists under the target root at all.
    expect(await namesUnder(join(targetRoot, 'ctf'))).toEqual([])
    expect(await namesUnder(join(targetRoot, 'xatrix'))).toEqual([])
    expect(await namesUnder(join(targetRoot, 'rogue'))).toEqual([])
    expect(await namesUnder(join(targetRoot, 'baseq2', 'video'))).toEqual([])
    expect(await namesUnder(join(targetRoot, 'baseq2', 'players'))).toEqual([])
    const topLevel = await namesUnder(targetRoot)
    expect(topLevel).not.toContain('ctf')
    expect(topLevel).not.toContain('xatrix')
    expect(topLevel).not.toContain('rogue')
    expect(topLevel).not.toContain('video')
    expect(topLevel).not.toContain('players')
  })

  it('toggle on: brings video/players in, still with no ctf/xatrix/rogue', async () => {
    await seedExtractionTree()
    await seedVideoAndPlayers()

    const result = await assembleWithExtras({
      sources: allRoleSources(sourceRoot),
      targetRoot,
      engine: 'q2pro',
    })

    expect(result.copiedFiles.sort()).toEqual(
      [
        'baseq2/gamex86_64.dll',
        'baseq2/pak0.pak',
        'baseq2/pak1.pak',
        'baseq2/pak2.pak',
        'baseq2/q2pro.menu',
        Q2PRO_ENGINE_TARGET,
        join('baseq2', 'video', 'idlog.cin'),
        join('baseq2', 'video', 'end.cin'),
        join('baseq2', 'players', 'male'),
      ].sort(),
    )

    // Positive: the engine's own game module DLL landed alongside the paks, video/players did too.
    expect(await namesUnder(join(targetRoot, 'baseq2'))).toContain('gamex86_64.dll')
    expect(await namesUnder(join(targetRoot, 'baseq2', 'video'))).toEqual(['end.cin', 'idlog.cin'])
    expect(await namesUnder(join(targetRoot, 'baseq2', 'players'))).toEqual(['male'])
    expect(await namesUnder(join(targetRoot, 'baseq2', 'players', 'male'))).toEqual(['skin.pcx'])

    // Negative: the never-allowlisted payloads are still absent even with the toggle on.
    const topLevel = await namesUnder(targetRoot)
    expect(topLevel).not.toContain('ctf')
    expect(topLevel).not.toContain('xatrix')
    expect(topLevel).not.toContain('rogue')
    expect(await namesUnder(join(targetRoot, 'ctf'))).toEqual([])
    expect(await namesUnder(join(targetRoot, 'xatrix'))).toEqual([])
    expect(await namesUnder(join(targetRoot, 'rogue'))).toEqual([])
  })

  it.skipIf(!canSymlink)(
    'review F3: a symlinked source file is copied as a real, independent file - never left as a symlink',
    async () => {
      await seedExtractionTree()
      // `pak0.pak` itself is a symlink into a second tree outside `sourceRoot`, standing in for the
      // "picked folder holds a symlink" case AC3's "copied (never linked)" wording rules out -
      // reachable now that story 089 lets the whole source folder be renderer/user-picked.
      const realDir = await makeTempDir('q2-launcher-assemble-real-')
      const realPak = join(realDir, 'pak0.pak')
      await writeFile(realPak, 'the real pak0 bytes')
      await rm(join(sourceRoot, 'baseq2', 'pak0.pak'), { force: true })
      await symlink(realPak, join(sourceRoot, 'baseq2', 'pak0.pak'), 'file')

      try {
        await assembleInstallation({
          sources: allRoleSources(sourceRoot),
          targetRoot,
          engine: 'q2pro',
          scope: 'core',
        })

        const targetPak = join(targetRoot, 'baseq2', 'pak0.pak')
        expect((await lstat(targetPak)).isSymbolicLink()).toBe(false)
        expect(await readFile(targetPak, 'utf8')).toBe('the real pak0 bytes')

        // Independent of the source afterwards: replacing the real file's content must not be
        // visible through the copy - a symlink left in place would still show it.
        await writeFile(realPak, 'the real pak0 bytes, replaced')
        expect(await readFile(targetPak, 'utf8')).toBe('the real pak0 bytes')
      } finally {
        await removeTempDir(realDir)
      }
    },
  )

  it('resolves each entry against multiple source dirs, first match wins', async () => {
    const otherSourceRoot = await makeTempDir('q2-launcher-assemble-src2-')
    try {
      await mkdir(join(otherSourceRoot, 'baseq2'), { recursive: true })
      await writeFile(join(otherSourceRoot, 'baseq2', 'pak0.pak'), 'from-other')
      await writeFixtureFile(join('baseq2', 'pak1.pak'))
      await writeFixtureFile(join('baseq2', 'pak2.pak'))
      await writeFixtureFile('q2pro.exe')

      const result = await assembleInstallation({
        sources: [
          { packageId: 'core', dir: sourceRoot, role: 'point-release' },
          { packageId: 'core', dir: sourceRoot, role: 'engine' },
          { packageId: 'other', dir: otherSourceRoot, role: 'demo' },
        ],
        targetRoot,
        engine: 'q2pro',
        scope: 'core',
      })

      expect(result.copiedFiles.sort()).toEqual(
        ['baseq2/pak0.pak', 'baseq2/pak1.pak', 'baseq2/pak2.pak', Q2PRO_ENGINE_TARGET].sort(),
      )
      expect(await namesUnder(join(targetRoot, 'baseq2'))).toEqual(
        ['pak0.pak', 'pak1.pak', 'pak2.pak'].sort(),
      )
    } finally {
      await removeTempDir(otherSourceRoot)
    }
  })

  it('does not throw when an allowlisted file is missing, and reports only what was copied', async () => {
    // Only q2pro.exe present - the paks are missing entirely.
    await writeFixtureFile('q2pro.exe')

    const result = await assembleInstallation({
      sources: allRoleSources(sourceRoot),
      targetRoot,
      engine: 'q2pro',
      scope: 'core',
    })

    expect(result.copiedFiles).toEqual([Q2PRO_ENGINE_TARGET])
    expect(await namesUnder(join(targetRoot, 'baseq2'))).toEqual([])
  })

  it('the allowlist covers the real source layouts and copies nothing else', async () => {
    // Laid out exactly like the real archives: demo pak0 nested under Install/Data/, engine
    // binary named q2pro64.exe (not q2pro.exe) at the zip root, plus everything else the real
    // packages ship alongside them. ctf/xatrix/rogue payload dirs are present to prove they're
    // never copied, mirroring AC8.
    await writeFixtureFile(join('Install', 'Data', 'baseq2', 'pak0.pak'))
    await writeFixtureFile('q2pro64.exe')
    await writeFixtureFile(join('baseq2', 'gamex86_64.dll'))
    await writeFixtureFile(join('baseq2', 'q2pro.menu'))
    await writeFixtureFile(join('baseq2', 'pak1.pak'))
    await writeFixtureFile(join('baseq2', 'pak2.pak'))
    await writeFixtureFile(join('baseq2', 'players', 'somefile'))
    await writeFixtureFile(join('ctf', 'pak0.pak'))
    await writeFixtureFile(join('ctf', 'ctf1.bsp'))
    await writeFixtureFile(join('xatrix', 'pak0.pak'))
    await writeFixtureFile(join('rogue', 'pak0.pak'))

    const result = await assembleWithExtras({
      sources: allRoleSources(sourceRoot),
      targetRoot,
      engine: 'q2pro',
    })

    expect(result.copiedFiles.sort()).toEqual(
      [
        'baseq2/pak0.pak',
        'baseq2/pak1.pak',
        'baseq2/pak2.pak',
        'baseq2/gamex86_64.dll',
        'baseq2/q2pro.menu',
        Q2PRO_ENGINE_TARGET,
        join('baseq2', 'players', 'somefile'),
      ].sort(),
    )

    const topLevel = await namesUnder(targetRoot)
    expect(topLevel).not.toContain('ctf')
    expect(topLevel).not.toContain('xatrix')
    expect(topLevel).not.toContain('rogue')
    expect(await namesUnder(join(targetRoot, 'ctf'))).toEqual([])
    expect(await namesUnder(join(targetRoot, 'xatrix'))).toEqual([])
    expect(await namesUnder(join(targetRoot, 'rogue'))).toEqual([])
  })

  it('the engine binary lands as q2pro.exe whatever the zip calls it', async () => {
    // Source dir has q2pro64.exe at its root (not q2pro.exe) - exactly the real engine zip's layout.
    await writeFixtureFile('q2pro64.exe')

    const result = await assembleInstallation({
      sources: allRoleSources(sourceRoot),
      targetRoot,
      engine: 'q2pro',
      scope: 'core',
    })

    expect(result.copiedFiles).toContain(Q2PRO_ENGINE_TARGET)
    expect(await namesUnder(targetRoot)).toContain(Q2PRO_ENGINE_TARGET)
  })

  it('an engine executable that is not a client of the engine falls back to the default target', async () => {
    await writeFixtureFile('q2pro.exe')

    for (const engineExecutable of ['r1q2.exe', '../evil.exe', 'sub/q2pro64.exe']) {
      const result = await assembleInstallation({
        sources: allRoleSources(sourceRoot),
        targetRoot,
        engine: 'q2pro',
        scope: 'core',
        engineExecutable,
      })
      expect(result.copiedFiles).toContain(Q2PRO_ENGINE_TARGET)
    }
    expect(await namesUnder(targetRoot)).toEqual(['q2pro.exe'])
  })

  it('a source set without pak0 reports the demo role as missing required', async () => {
    // Same "real layout" fixture as above, minus pak0.pak entirely - neither the
    // baseq2/pak0.pak nor the Install/Data/baseq2/pak0.pak candidate exists anywhere.
    await writeFixtureFile('q2pro64.exe')
    await writeFixtureFile(join('baseq2', 'gamex86_64.dll'))
    await writeFixtureFile(join('baseq2', 'pak1.pak'))
    await writeFixtureFile(join('baseq2', 'pak2.pak'))

    const result = await assembleInstallation({
      sources: allRoleSources(sourceRoot),
      targetRoot,
      engine: 'q2pro',
      scope: 'core',
    })

    const plan = buildAssemblePlan({ engine: 'q2pro', scope: 'core' })
    const pak0Entry = plan.find((entry) => entry.to === 'baseq2/pak0.pak')
    if (!pak0Entry) throw new Error('expected the plan to contain a baseq2/pak0.pak entry')

    expect(result.missingRequired).toEqual([{ role: 'demo', from: pak0Entry.from }])
    expect(pak0Entry.from).toEqual(['baseq2/pak0.pak', 'Install/Data/baseq2/pak0.pak'])

    // Every other required file still copied, and none of them show up as missing.
    expect(result.copiedFiles.sort()).toEqual(
      ['baseq2/gamex86_64.dll', 'baseq2/pak1.pak', 'baseq2/pak2.pak', Q2PRO_ENGINE_TARGET].sort(),
    )
    expect(result.copiedFiles).not.toContain('baseq2/pak0.pak')
  })

  it('players comes from baseq2/players and a missing video/ is a normal outcome', async () => {
    await writeFixtureFile(join('baseq2', 'players', 'x.dm2'))
    // Deliberately no video/ anywhere in the source tree.

    const result = await assembleWithExtras({
      sources: allRoleSources(sourceRoot),
      targetRoot,
      engine: 'q2pro',
    })

    expect(result.copiedFiles).toContain(join('baseq2', 'players', 'x.dm2'))
    expect(await namesUnder(join(targetRoot, 'baseq2', 'players'))).toEqual(['x.dm2'])
    // Normal success - no video/ anywhere is not an error, and there's nothing to assert failed:
    // the promise above already resolved without throwing.
    expect(await namesUnder(join(targetRoot, 'baseq2', 'video'))).toEqual([])
  })

  it('every allowlist entry is reported as found or not found, with the source that served it', async () => {
    await seedExtractionTree()
    await seedVideoAndPlayers()

    const result = await assembleWithExtras({
      sources: allRoleSources(sourceRoot),
      targetRoot,
      engine: 'q2pro',
    })

    // One record per allowlist entry (plan order), plus one per glob dir - never one per file
    // inside a glob dir, even though seedVideoAndPlayers() writes multiple files into each.
    expect(result.entries).toEqual([
      { from: 'baseq2/pak0.pak', to: 'baseq2/pak0.pak', found: true, sourcePackageId: 'core' },
      { from: 'baseq2/pak1.pak', to: 'baseq2/pak1.pak', found: true, sourcePackageId: 'core' },
      { from: 'baseq2/pak2.pak', to: 'baseq2/pak2.pak', found: true, sourcePackageId: 'core' },
      { from: 'q2pro.exe', to: Q2PRO_ENGINE_TARGET, found: true, sourcePackageId: 'core' },
      {
        from: 'baseq2/gamex86_64.dll',
        to: 'baseq2/gamex86_64.dll',
        found: true,
        sourcePackageId: 'core',
      },
      {
        from: 'baseq2/q2pro.menu',
        to: 'baseq2/q2pro.menu',
        found: true,
        sourcePackageId: 'core',
      },
      { from: 'baseq2/players', to: 'baseq2/players', found: true, sourcePackageId: 'core' },
      { from: 'baseq2/video', to: 'baseq2/video', found: true, sourcePackageId: 'core' },
    ])
  })

  it('a run that finds nothing reports every entry as missing', async () => {
    // sourceRoot exists but is empty - no fixture files were written into it.
    const result = await assembleWithExtras({
      sources: allRoleSources(sourceRoot),
      targetRoot,
      engine: 'q2pro',
    })

    expect(result.entries).toEqual([
      // Story 078 review finding M3: a not-found entry with more than one candidate records every
      // candidate that was tried (joined by ` | `), not just the first - so this table can tell
      // "the archive's real layout doesn't match any candidate" from "only one path was ever tried".
      {
        from: 'baseq2/pak0.pak | Install/Data/baseq2/pak0.pak',
        to: 'baseq2/pak0.pak',
        found: false,
      },
      { from: 'baseq2/pak1.pak', to: 'baseq2/pak1.pak', found: false },
      { from: 'baseq2/pak2.pak', to: 'baseq2/pak2.pak', found: false },
      { from: 'q2pro.exe | q2pro64.exe', to: Q2PRO_ENGINE_TARGET, found: false },
      { from: 'baseq2/gamex86_64.dll', to: 'baseq2/gamex86_64.dll', found: false },
      { from: 'baseq2/q2pro.menu', to: 'baseq2/q2pro.menu', found: false },
      { from: 'baseq2/players', to: 'baseq2/players', found: false },
      { from: 'baseq2/video', to: 'baseq2/video', found: false },
    ])
    expect(result.copiedFiles).toEqual([])
  })
})

/**
 * Story 080 D2 (AC1/AC3/AC5/AC7): R1Q2 is a second, engine-specific block, and `findSource` now
 * refuses to satisfy an `engine`-role entry from a non-`engine` source - even one that happens to
 * contain a file at the very same relative path.
 */
describe('buildAssemblePlan (r1q2)', () => {
  const R1Q2_ENGINE_TARGET =
    ENGINE_DEFINITIONS.find((engine) => engine.kind === 'r1q2')?.executables[0] ?? 'r1q2.exe'

  it('produces exactly the three required r1q2 entries and none of the q2pro ones', () => {
    const plan = buildAssemblePlan({ engine: 'r1q2', scope: 'core' })
    const engineEntries = plan.filter((entry) => entry.role === 'engine')

    expect(engineEntries).toEqual([
      { from: ['r1q2.exe'], to: R1Q2_ENGINE_TARGET, role: 'engine', required: true },
      { from: ['ref_r1gl.dll'], to: 'ref_r1gl.dll', role: 'engine', required: true },
      { from: ['baseq2/gamex86.dll'], to: 'baseq2/gamex86.dll', role: 'engine', required: true },
    ])
    // The game-data entries (demo, point-release) are still there - engine-independent.
    expect(plan.map((entry) => entry.to).sort()).toEqual(
      [
        'baseq2/pak0.pak',
        'baseq2/pak1.pak',
        'baseq2/pak2.pak',
        'r1q2.exe',
        'ref_r1gl.dll',
        'baseq2/gamex86.dll',
      ].sort(),
    )
    // Never any q2pro-only path.
    for (const entry of plan) {
      for (const candidate of entry.from) {
        expect(candidate).not.toBe('q2pro.exe')
        expect(candidate).not.toBe('q2pro64.exe')
      }
      expect(entry.to).not.toBe('baseq2/gamex86_64.dll')
      expect(entry.to).not.toBe('baseq2/q2pro.menu')
    }
  })

  it("AC5: a same-path file in the point-release source cannot satisfy the engine's required DLL", async () => {
    // The point-release source really does contain a file at `baseq2/gamex86.dll` - engine-role's
    // exact required path - but it comes from the wrong package. No `role: 'engine'` source exists
    // at all, so the entry must be reported missing rather than silently satisfied by the
    // point-release extraction.
    await writeFixtureFile('r1q2.exe')
    await writeFixtureFile('ref_r1gl.dll')

    const otherSourceRoot = await makeTempDir('q2-launcher-assemble-pr-')
    try {
      await mkdir(join(otherSourceRoot, 'baseq2'), { recursive: true })
      await writeFile(join(otherSourceRoot, 'baseq2', 'gamex86.dll'), 'wrong-package')
      await writeFile(join(otherSourceRoot, 'baseq2', 'pak1.pak'), 'data')
      await writeFile(join(otherSourceRoot, 'baseq2', 'pak2.pak'), 'data')

      const result = await assembleInstallation({
        sources: [
          { packageId: 'engine-partial', dir: sourceRoot, role: 'engine' },
          { packageId: 'point-release', dir: otherSourceRoot, role: 'point-release' },
        ],
        targetRoot,
        engine: 'r1q2',
        scope: 'core',
      })

      expect(result.missingRequired).toContainEqual({
        role: 'engine',
        from: ['baseq2/gamex86.dll'],
      })
      expect(result.copiedFiles).not.toContain('baseq2/gamex86.dll')
      // Confirms the point-release file really was there and really was refused, not merely absent.
      expect(await namesUnder(join(targetRoot, 'baseq2'))).not.toContain('gamex86.dll')
    } finally {
      await removeTempDir(otherSourceRoot)
    }
  })
})

/**
 * Story 088 D3 (AC4/AC7): the `'store-copy'` data source's game-data block. Named per the story's
 * "Acceptance Tests" table: "a store-copy plan copies baseq2 only, never ctf, xatrix or rogue".
 * `writeFixtureFileOfSize` (unlike `writeFixtureFile` above) writes an exact byte count, since the
 * pak2.pak gate is size-based, not content-based.
 */
async function writeFixtureFileOfSize(relativePath: string, size: number): Promise<void> {
  const path = join(sourceRoot, relativePath)
  await mkdir(join(path, '..'), { recursive: true })
  await writeFile(path, Buffer.alloc(size))
}

/** A fixture "store installation" tree: the retail block plus everything AC7 forbids. */
async function seedRetailSourceTree(pak2SizeBytes = RETAIL_PAK_SIZES['pak2.pak']): Promise<void> {
  await writeFixtureFileOfSize(join('baseq2', 'pak0.pak'), RETAIL_PAK_SIZES['pak0.pak'])
  await writeFixtureFileOfSize(join('baseq2', 'pak1.pak'), RETAIL_PAK_SIZES['pak1.pak'])
  await writeFixtureFileOfSize(join('baseq2', 'pak2.pak'), pak2SizeBytes)
  await writeFixtureFile(join('baseq2', 'pak3.pak'))
  await writeFixtureFile('loose-file.txt')

  // Never on the allowlist - AC7's negative proof, same shape as the demo/point-release suite above.
  await writeFixtureFile(join('ctf', 'pak0.pak'))
  await writeFixtureFile(join('xatrix', 'pak0.pak'))
  await writeFixtureFile(join('rogue', 'pak0.pak'))
}

function retailSource(dir: string, packageId = 'retail-source'): AssembleSource[] {
  return [{ packageId, dir, role: 'retail' }]
}

describe('buildAssemblePlan (store-copy)', () => {
  it('contains only the three retail entries, no demo or point-release entry', () => {
    const plan = buildAssemblePlan({ scope: 'core', dataSource: 'store-copy' })

    expect(plan.map((entry) => entry.to).sort()).toEqual(
      ['baseq2/pak0.pak', 'baseq2/pak1.pak', 'baseq2/pak2.pak'].sort(),
    )
    for (const entry of plan) {
      expect(entry.role).toBe('retail')
    }
    const byTo = new Map(plan.map((entry) => [entry.to, entry]))
    expect(byTo.get('baseq2/pak0.pak')).toMatchObject({ required: true })
    expect(byTo.get('baseq2/pak1.pak')).toMatchObject({ required: true })
    expect(byTo.get('baseq2/pak2.pak')).toMatchObject({
      required: false,
      expectedSizeBytes: RETAIL_PAK_SIZES['pak2.pak'],
    })
  })

  it('omits engine-role entries entirely when no engine is given', () => {
    const plan = buildAssemblePlan({ scope: 'core', dataSource: 'store-copy' })
    expect(plan.some((entry) => entry.role === 'engine')).toBe(false)
  })

  it('the pre-existing free-download plan is unchanged by this story', () => {
    const withDefault = buildAssemblePlan({ engine: 'q2pro', scope: 'core' })
    const withExplicitDataSource = buildAssemblePlan({
      engine: 'q2pro',
      scope: 'core',
      dataSource: 'free-download',
    })

    expect(withDefault).toEqual(withExplicitDataSource)
    expect(withDefault.map((e) => e.to).sort()).toEqual(
      [
        'baseq2/gamex86_64.dll',
        'baseq2/pak0.pak',
        'baseq2/pak1.pak',
        'baseq2/pak2.pak',
        'baseq2/q2pro.menu',
        Q2PRO_ENGINE_TARGET,
      ].sort(),
    )
    expect(withDefault.every((entry) => entry.role !== 'retail')).toBe(true)
  })
})

describe('assembleInstallation (store-copy)', () => {
  it('a store-copy plan copies baseq2 only, never ctf, xatrix or rogue', async () => {
    await seedRetailSourceTree()

    const result = await assembleInstallation({
      sources: retailSource(sourceRoot),
      targetRoot,
      scope: 'core',
      dataSource: 'store-copy',
    })

    expect(result.copiedFiles.sort()).toEqual(
      ['baseq2/pak0.pak', 'baseq2/pak1.pak', 'baseq2/pak2.pak'].sort(),
    )
    expect(await namesUnder(join(targetRoot, 'baseq2'))).toEqual(
      ['pak0.pak', 'pak1.pak', 'pak2.pak'].sort(),
    )
    expect(await namesUnder(targetRoot)).toEqual(['baseq2'])

    // Negative: nothing else ever lands at the target, including pak3/loose files that were
    // never on the allowlist to begin with.
    const topLevel = await namesUnder(targetRoot)
    expect(topLevel).not.toContain('ctf')
    expect(topLevel).not.toContain('xatrix')
    expect(topLevel).not.toContain('rogue')
    expect(topLevel).not.toContain('loose-file.txt')
    expect(await namesUnder(join(targetRoot, 'baseq2'))).not.toContain('pak3.pak')
  })

  it('a wrong-size pak2.pak is skipped while pak0/pak1 still copy', async () => {
    await seedRetailSourceTree(RETAIL_PAK_SIZES['pak2.pak'] - 1)

    const result = await assembleInstallation({
      sources: retailSource(sourceRoot),
      targetRoot,
      scope: 'core',
      dataSource: 'store-copy',
    })

    expect(result.copiedFiles.sort()).toEqual(['baseq2/pak0.pak', 'baseq2/pak1.pak'].sort())
    expect(await namesUnder(join(targetRoot, 'baseq2'))).toEqual(['pak0.pak', 'pak1.pak'].sort())
    expect(result.missingRequired).toEqual([])

    const pak2Entry = result.entries.find((entry) => entry.to === 'baseq2/pak2.pak')
    expect(pak2Entry?.found).toBe(false)
  })

  it('a missing pak2.pak is a normal, non-required outcome', async () => {
    await writeFixtureFileOfSize(join('baseq2', 'pak0.pak'), RETAIL_PAK_SIZES['pak0.pak'])
    await writeFixtureFileOfSize(join('baseq2', 'pak1.pak'), RETAIL_PAK_SIZES['pak1.pak'])

    const result = await assembleInstallation({
      sources: retailSource(sourceRoot),
      targetRoot,
      scope: 'core',
      dataSource: 'store-copy',
    })

    expect(result.copiedFiles.sort()).toEqual(['baseq2/pak0.pak', 'baseq2/pak1.pak'].sort())
    expect(result.missingRequired).toEqual([])
  })

  it('the video/players toggle: off leaves them out, on brings them in', async () => {
    await seedRetailSourceTree()
    await writeFixtureFile(join('baseq2', 'video', 'idlog.cin'))
    await writeFixtureFile(join('baseq2', 'players', 'male', 'skin.pcx'), 'skin')

    const off = await assembleInstallation({
      sources: retailSource(sourceRoot),
      targetRoot,
      scope: 'core',
      dataSource: 'store-copy',
    })
    expect(off.copiedFiles).not.toContain(join('baseq2', 'video', 'idlog.cin'))
    expect(await namesUnder(join(targetRoot, 'baseq2', 'video'))).toEqual([])
    expect(await namesUnder(join(targetRoot, 'baseq2', 'players'))).toEqual([])

    const otherTargetRoot = await makeTempDir('q2-launcher-assemble-dst2-')
    try {
      const on = await assembleWithExtras({
        sources: retailSource(sourceRoot),
        targetRoot: otherTargetRoot,
        dataSource: 'store-copy',
      })
      expect(on.copiedFiles).toContain(join('baseq2', 'video', 'idlog.cin'))
      expect(await namesUnder(join(otherTargetRoot, 'baseq2', 'video'))).toEqual(['idlog.cin'])
      expect(await namesUnder(join(otherTargetRoot, 'baseq2', 'players'))).toEqual(['male'])
    } finally {
      await removeTempDir(otherTargetRoot)
    }
  })

  it('a required entry missing from a store-copy source is reported, role retail', async () => {
    await writeFixtureFileOfSize(join('baseq2', 'pak1.pak'), RETAIL_PAK_SIZES['pak1.pak'])
    // pak0.pak deliberately absent.

    const result = await assembleInstallation({
      sources: retailSource(sourceRoot),
      targetRoot,
      scope: 'core',
      dataSource: 'store-copy',
    })

    expect(result.missingRequired).toEqual([{ role: 'retail', from: ['baseq2/pak0.pak'] }])
  })

  it('resolves a retail source case-insensitively, matching inspectRetailSource (review F2)', async () => {
    // Traditional Quake II folders are spelled `Baseq2/PAK0.PAK` - `inspectRetailSource`
    // (`retail-source.ts`) already resolves that case-insensitively, so a source that verified
    // during inspection and `verifyCopySource`'s re-check must copy the exact same way. Before the
    // fix, `findSource` resolved `role: 'retail'` candidates with a case-sensitive `join` + `stat`,
    // which would find nothing on a case-sensitive filesystem (Linux/macOS runners) even though the
    // path was already confirmed to exist under a different case.
    await mkdir(join(sourceRoot, 'Baseq2'), { recursive: true })
    await writeFile(join(sourceRoot, 'Baseq2', 'PAK0.PAK'), 'pak0')
    await writeFile(join(sourceRoot, 'Baseq2', 'PAK1.PAK'), 'pak1')

    const result = await assembleInstallation({
      sources: retailSource(sourceRoot),
      targetRoot,
      scope: 'core',
      dataSource: 'store-copy',
    })

    expect(result.missingRequired).toEqual([])
    expect(result.copiedFiles.sort()).toEqual(['baseq2/pak0.pak', 'baseq2/pak1.pak'].sort())
    expect(await namesUnder(join(targetRoot, 'baseq2'))).toEqual(['pak0.pak', 'pak1.pak'].sort())
  })
})

/**
 * Story 093 D3: `restrictTo` narrows which already-allowlisted plan entries a call actually
 * copies - it never adds a new role or target to the allowlist itself, only excludes entries
 * from a given call. Omitting it entirely must keep every test above passing unchanged.
 */
describe('assembleInstallation (restrictTo)', () => {
  it('restrictTo.roles copies only entries of that role', async () => {
    await seedExtractionTree()

    const result = await assembleInstallation({
      sources: allRoleSources(sourceRoot),
      targetRoot,
      engine: 'q2pro',
      scope: 'core',
      restrictTo: { roles: ['engine'] },
    })

    // Only the engine-role entries: the client binary, the game module DLL, the menu asset.
    expect(result.copiedFiles.sort()).toEqual(
      ['baseq2/gamex86_64.dll', 'baseq2/q2pro.menu', Q2PRO_ENGINE_TARGET].sort(),
    )
    expect(await namesUnder(join(targetRoot, 'baseq2'))).toEqual(
      ['gamex86_64.dll', 'q2pro.menu'].sort(),
    )
    // No demo/point-release pak landed under this restricted call.
    expect(await namesUnder(join(targetRoot, 'baseq2'))).not.toContain('pak0.pak')
    expect(await namesUnder(join(targetRoot, 'baseq2'))).not.toContain('pak1.pak')
    expect(await namesUnder(join(targetRoot, 'baseq2'))).not.toContain('pak2.pak')
  })

  it('restrictTo.targets copies exactly the named target and nothing else', async () => {
    await seedExtractionTree()

    const result = await assembleInstallation({
      sources: allRoleSources(sourceRoot),
      targetRoot,
      engine: 'q2pro',
      scope: 'core',
      restrictTo: { targets: ['baseq2/pak2.pak'] },
    })

    expect(result.copiedFiles).toEqual(['baseq2/pak2.pak'])
    expect(await namesUnder(join(targetRoot, 'baseq2'))).toEqual(['pak2.pak'])
  })

  it('missingRequired under restrictTo is computed over the filtered plan only', async () => {
    // pak0.pak (role 'demo', required) is missing from the source entirely, but this call
    // restricts to the 'engine' role - pak0.pak is outside that scope and must not block the
    // call or appear in missingRequired, even though it is a required entry in the full plan.
    await writeFixtureFile('q2pro.exe')
    await writeFixtureFile(join('baseq2', 'gamex86_64.dll'))
    // pak0.pak, pak1.pak, pak2.pak deliberately absent.

    const result = await assembleInstallation({
      sources: allRoleSources(sourceRoot),
      targetRoot,
      engine: 'q2pro',
      scope: 'core',
      restrictTo: { roles: ['engine'] },
    })

    expect(result.missingRequired).toEqual([])
    expect(result.copiedFiles.sort()).toEqual(['baseq2/gamex86_64.dll', Q2PRO_ENGINE_TARGET].sort())
  })

  it('omitting restrictTo copies the full plan, unchanged from pre-093 behaviour', async () => {
    await seedExtractionTree()

    const result = await assembleInstallation({
      sources: allRoleSources(sourceRoot),
      targetRoot,
      engine: 'q2pro',
      scope: 'core',
    })

    expect(result.copiedFiles.sort()).toEqual(
      [
        'baseq2/gamex86_64.dll',
        'baseq2/pak0.pak',
        'baseq2/pak1.pak',
        'baseq2/pak2.pak',
        'baseq2/q2pro.menu',
        Q2PRO_ENGINE_TARGET,
      ].sort(),
    )
  })
})
