import { execFileSync } from 'node:child_process'
import {
  mkdir,
  open,
  realpath,
  rename,
  rm,
  stat,
  symlink,
  utimes,
  writeFile,
} from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { replaysIntegratedPrepareSchema, type DiscoveredDemo } from '@shared/modules/replays'
import type { Installation } from '@shared/types'
import { pakWith } from '../../../test-support/pak'
import { installTempDir } from '../../../test-support/temp-dir'
import { unwrapOk } from '../../../test-support/outcome'
import { resolveExtractorPath } from '../../lib/archive/7za-path'
import { demo, installation } from './demo-play.test-helpers'
import {
  createIntegratedSession,
  type IntegratedManifest,
  type IntegratedSession,
} from './integrated-session'

const realBinary = resolveExtractorPath({ isPackaged: false })
const tempDir = installTempDir('q2-launcher-integrated-')

const CTF_DEMO = demo({
  id: 'd1',
  fileName: 'match.dm2',
  gameDir: 'ctf',
  map: 'q2ctf1',
  source: { kind: 'installation', installationId: 'q2', installationName: 'Q2', gameDir: 'ctf' },
})

/** A demo of the test installation recorded in `gameDir` on `map`. */
const demoOn = (id: string, gameDir: string, map: string | null): DiscoveredDemo =>
  demo({
    id,
    fileName: 'match.dm2',
    gameDir,
    map,
    source: { kind: 'installation', installationId: 'q2', installationName: 'Q2', gameDir },
  })

async function put(path: string, content: string | Buffer = 'x'): Promise<string> {
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, content)
  return path
}

/** An installation with mixed-case folders and files, a `ctf` mod and one demo in it. */
async function fixture(): Promise<{ root: string; home: string; demoPath: string }> {
  const base = await realpath(tempDir())
  const root = join(base, 'Quake2')
  await put(join(root, 'BaseQ2', 'PAK0.PAK'), 'base-pak-0')
  await put(join(root, 'BaseQ2', 'pak1.pak'), 'base-pak-1')
  await put(join(root, 'BaseQ2', 'notes.txt'))
  await put(join(root, 'BaseQ2', 'Maps', 'base1.bsp'))
  await put(join(root, 'Ctf', 'PAK0.PAK'), 'ctf-pak')
  await put(join(root, 'Ctf', 'Extra.PKZ'), 'pkz')
  await put(join(root, 'Ctf', 'other.pak'))
  await put(join(root, 'Ctf', 'readme.txt'))
  await put(join(root, 'Ctf', 'Maps', 'Q2CTF1.BSP'), 'ctf-map')
  await put(join(root, 'Ctf', 'Maps', 'Sub', 'Deep.bsp'))
  await put(join(root, 'Ctf', 'textures', 'e1u1', 'WALL.wal'))
  await put(join(root, 'Ctf', 'Config', 'server.cfg'))
  // A real file outside the installation, for a faked link to point at.
  await put(join(base, 'elsewhere', 'WALL.wal'))
  await put(join(base, 'elsewhere', 'PAK0.PAK'))
  const demoPath = await put(join(root, 'Ctf', 'demos', 'match.dm2'), 'demo-bytes')
  return { root, home: join(base, 'home'), demoPath }
}

const CTF_VPATHS = [
  'baseq2/pak0.pak',
  'baseq2/pak1.pak',
  'ctf/extra.pkz',
  'ctf/maps/q2ctf1.bsp',
  'ctf/other.pak',
  'ctf/pak0.pak',
  'ctf/textures/e1u1/wall.wal',
]

/** An installation with only `baseq2`, whose pak0 is a real pak listing `pakEntries`; no mod folder. */
async function baseOnly(pakEntries: string[]): Promise<{ root: string; demoPath: string }> {
  const base = await realpath(tempDir())
  const root = join(base, 'Quake2')
  await put(join(root, 'BaseQ2', 'pak0.pak'), pakWith(pakEntries))
  const demoPath = await put(join(base, 'demos', 'match.dm2'), 'demo-bytes')
  return { root, demoPath }
}

const MISSING = (file: string) => ({
  ok: false,
  error: { key: 'replays.integrated.error.missingData', params: { file } },
})

interface SessionSetup {
  root: string
  engineKind?: Installation['engineKind']
  home?: string
  demos?: DiscoveredDemo[]
  files?: Record<string, { absolutePath: string; archiveEntry: DiscoveredDemo['archiveEntry'] }>
  platform?: NodeJS.Platform
  active?: string
  limitBytes?: number
  readDemos?: () => Promise<readonly DiscoveredDemo[]>
}

function session(setup: SessionSetup) {
  const fs = {
    realpath: vi.fn((p: string) => realpath(p)),
    stat: vi.fn((p: string) => stat(p, { bigint: true })),
    open: vi.fn((p: string) => open(p, 'r')),
  }
  let tokens = 0
  const demos = setup.demos ?? [CTF_DEMO]
  const files = setup.files ?? {
    d1: { absolutePath: join(setup.root, 'Ctf', 'demos', 'match.dm2'), archiveEntry: null },
  }
  const s = createIntegratedSession({
    readDemos: setup.readDemos ?? (async () => demos),
    resolveFile: (id) => files[id],
    installations: () => [
      installation({
        id: 'q2',
        rootPath: setup.root,
        ...(setup.engineKind ? { engineKind: setup.engineKind } : {}),
      }),
    ],
    activeInstallationId: () => setup.active ?? 'q2',
    discoveryContext: () => ({
      platform: setup.platform ?? 'win32',
      homeDir: setup.home ?? join(setup.root, '..', 'home'),
      zipDeps: { extractorPath: realBinary.path, extractorExists: realBinary.exists },
    }),
    fs,
    randomUUID: () => `tok-${++tokens}`,
    ...(setup.limitBytes !== undefined ? { limitBytes: setup.limitBytes } : {}),
  })
  return { s, fs }
}

/** Resolves an index and reads what it serves, so no opened handle outlives the test. */
async function served(s: IntegratedSession, token: string, index: number): Promise<string | null> {
  const resolved = await s.resolve(token, index)
  if (resolved === null) return null
  if (resolved.kind === 'bytes') return Buffer.from(resolved.bytes).toString()
  return new Response(resolved.file.stream()).text()
}

const OUTSIDE = (dir: string) => ({
  ok: false,
  error: { key: 'replays.integrated.error.gameDirOutside', params: { dir } },
})

function indexOf(manifest: IntegratedManifest, vpath: string): number {
  const entry = manifest.files.find((f) => f.vpath === vpath)
  if (!entry) throw new Error(`no ${vpath} in the manifest`)
  return entry.index
}

describe('preparing an integrated session', () => {
  it('prepare returns a token, the game dir and an indexed manifest for a demo of the active installation', async () => {
    const { root } = await fixture()
    const { s } = session({ root })
    const manifest = unwrapOk<IntegratedManifest>(await s.prepare('d1', 'q2'))
    expect(manifest.token).toBe('tok-1')
    expect(manifest.gameDir).toBe('ctf')
    expect(manifest.files.map((f) => f.index)).toEqual(CTF_VPATHS.map((_, i) => i))
    expect(manifest.files[indexOf(manifest, 'baseq2/pak0.pak')].size).toBe('base-pak-0'.length)
    expect(manifest.demo).toEqual({
      index: CTF_VPATHS.length,
      vpath: 'ctf/demos/_launcher/d1.dm2',
      size: 'demo-bytes'.length,
      stamp: expect.stringMatching(/^[0-9a-f]{40}$/),
    })
  })

  it('every vpath is a lower-case relative Quake path', async () => {
    const { root } = await fixture()
    const manifest = unwrapOk<IntegratedManifest>(await session({ root }).s.prepare('d1', 'q2'))
    for (const { vpath } of [...manifest.files, manifest.demo]) {
      expect(vpath).toBe(vpath.toLowerCase())
      expect(vpath).toMatch(/^[^/\\:]+(\/[^/\\:]+)+$/)
      expect(vpath.split('/')).not.toContain('..')
    }
  })

  it('the manifest holds the paks of baseq2 and the game dir and the loose files of its asset folders, whatever their case', async () => {
    const { root } = await fixture()
    const manifest = unwrapOk<IntegratedManifest>(await session({ root }).s.prepare('d1', 'q2'))
    expect(manifest.files.map((f) => f.vpath)).toEqual(CTF_VPATHS)
  })

  it('game data over the limit is refused with its size in MB', async () => {
    const { root } = await fixture()
    await put(join(root, 'Ctf', 'pak2.pak'), Buffer.alloc(2 * 2 ** 20 + 1))
    const { s } = session({ root, limitBytes: 2 ** 20 })
    expect(await s.prepare('d1', 'q2')).toEqual({
      ok: false,
      error: { key: 'replays.integrated.error.dataTooLarge', params: { sizeMb: 3 } },
    })
    expect(await served(s, 'tok-1', 0)).toBeNull()
  })

  it('a manifest without pak0.pak is refused as missing data and leaves no token', async () => {
    const { root } = await fixture()
    await rm(join(root, 'BaseQ2', 'PAK0.PAK'))
    const { s } = session({ root })
    expect(await s.prepare('d1', 'q2')).toEqual({
      ok: false,
      error: { key: 'replays.integrated.error.missingData', params: { file: 'pak0.pak' } },
    })
    expect(await served(s, 'tok-1', 0)).toBeNull()
  })

  it('a write dir file wins a vpath collision over the installation', async () => {
    const { root, home } = await fixture()
    await put(join(home, '.q2pro', 'ctf', 'maps', 'q2ctf1.bsp'), 'shadowing-map')
    const { s } = session({ root, home, platform: 'linux' })
    const manifest = unwrapOk<IntegratedManifest>(await s.prepare('d1', 'q2'))
    expect(manifest.files.map((f) => f.vpath)).toEqual(CTF_VPATHS)
    expect(await served(s, manifest.token, indexOf(manifest, 'ctf/maps/q2ctf1.bsp'))).toBe(
      'shadowing-map',
    )
  })

  it('a file whose realpath is outside its root refuses the prepare', async () => {
    const { root } = await fixture()
    const { s, fs } = session({ root })
    fs.realpath.mockImplementation(async (p: string) =>
      p.endsWith('WALL.wal') ? join(root, '..', 'elsewhere', 'WALL.wal') : realpath(p),
    )
    expect(await s.prepare('d1', 'q2')).toEqual(OUTSIDE('Ctf'))
  })

  it('a junctioned baseq2 is refused as outside the installation', async () => {
    const { root } = await fixture()
    const outsideBase = join(root, '..', 'outside-baseq2')
    await rename(join(root, 'BaseQ2'), outsideBase)
    await symlink(outsideBase, join(root, 'BaseQ2'), 'junction')
    expect(await session({ root }).s.prepare('d1', 'q2')).toEqual(OUTSIDE('BaseQ2'))
  })

  it('a junctioned mod folder is refused, not served empty', async () => {
    const { root, demoPath } = await fixture()
    const outsideMod = join(root, '..', 'outside-mod')
    await put(join(outsideMod, 'readme.txt'))
    await symlink(outsideMod, join(root, 'LinkedMod'), 'junction')
    await put(join(root, 'EmptyMod', 'readme.txt'))
    const modDemo = (gameDir: string) =>
      demo({
        id: 'd1',
        fileName: 'match.dm2',
        gameDir,
        source: { kind: 'installation', installationId: 'q2', installationName: 'Q2', gameDir },
      })
    const files = { d1: { absolutePath: demoPath, archiveEntry: null } }

    const linked = session({ root, demos: [modDemo('linkedmod')], files }).s
    expect(await linked.prepare('d1', 'q2')).toEqual(OUTSIDE('LinkedMod'))
    // A real mod folder with nothing collectible is a legitimate asset-less mod.
    const empty = session({ root, demos: [modDemo('emptymod')], files }).s
    expect((await empty.prepare('d1', 'q2')).ok).toBe(true)
  })

  it('a loose map in baseq2, an env sky and a pack not named pak are served; a missing mod folder does not refuse', async () => {
    const { root, demoPath } = await baseOnly(['pics/colormap.pcx'])
    await put(join(root, 'BaseQ2', 'Maps', 'Q2DM1.bsp'))
    await put(join(root, 'BaseQ2', 'env', 'unit1_bk.pcx'))
    await put(join(root, 'BaseQ2', 'MapPack.PKZ'))
    const { s } = session({
      root,
      demos: [demoOn('d1', 'ctf', 'q2dm1')],
      files: { d1: { absolutePath: demoPath, archiveEntry: null } },
    })
    const manifest = unwrapOk<IntegratedManifest>(await s.prepare('d1', 'q2'))
    expect(manifest.files.map((f) => f.vpath)).toEqual([
      'baseq2/env/unit1_bk.pcx',
      'baseq2/mappack.pkz',
      'baseq2/maps/q2dm1.bsp',
      'baseq2/pak0.pak',
    ])
    expect(manifest.gameDir).toBe('ctf')
    expect(manifest.demo.vpath).toBe('ctf/demos/_launcher/d1.dm2')
  })

  it("loose maps other than the demo's are not served", async () => {
    const { root, demoPath } = await fixture()
    const files = { d1: { absolutePath: demoPath, archiveEntry: null } }
    const maps = async (map: string | null) => {
      const { s } = session({ root, demos: [demoOn('d1', 'ctf', map)], files })
      const manifest = unwrapOk<IntegratedManifest>(await s.prepare('d1', 'q2'))
      return manifest.files.map((f) => f.vpath).filter((v) => v.endsWith('.bsp'))
    }
    expect(await maps('Q2CTF1')).toEqual(['ctf/maps/q2ctf1.bsp'])
    // A map name that is no safe file name filters nothing.
    const every = ['baseq2/maps/base1.bsp', 'ctf/maps/q2ctf1.bsp', 'ctf/maps/sub/deep.bsp']
    expect(await maps('../base1')).toEqual(every)
    expect(await maps(null)).toEqual(every)
  })

  it('a map in no loose folder and no readable pack is refused naming maps/<map>.bsp', async () => {
    const { root, demoPath } = await baseOnly(['maps/q2dm2.bsp'])
    await put(join(root, 'BaseQ2', 'pak1.pak'), pakWith(['pics/x.pcx']))
    await put(join(root, 'BaseQ2', 'maps', 'q2dm2.bsp'))
    await put(join(root, 'Ctf', 'maps', 'q2dm3.bsp'))
    const { s } = session({
      root,
      demos: [demoOn('d1', 'ctf', 'Q2DM1')],
      files: { d1: { absolutePath: demoPath, archiveEntry: null } },
    })
    expect(await s.prepare('d1', 'q2')).toEqual(MISSING('maps/q2dm1.bsp'))
    expect(await served(s, 'tok-1', 0)).toBeNull()
  })

  it('a loose map in the game dir plays when the readable pak0 lacks it, and is refused once the file is gone', async () => {
    const { root, demoPath } = await baseOnly(['pics/colormap.pcx'])
    const loose = await put(join(root, 'Ctf', 'Maps', 'Q2DM1.BSP'))
    const { s } = session({
      root,
      demos: [demoOn('d1', 'ctf', 'q2dm1')],
      files: { d1: { absolutePath: demoPath, archiveEntry: null } },
    })
    const manifest = unwrapOk<IntegratedManifest>(await s.prepare('d1', 'q2'))
    expect(manifest.files.map((f) => f.vpath)).toEqual(['baseq2/pak0.pak', 'ctf/maps/q2dm1.bsp'])

    await rm(loose)
    expect(await s.prepare('d1', 'q2')).toEqual(MISSING('maps/q2dm1.bsp'))
  })

  it.each([
    ['Ctf', 'maps/sub/q2dm1.bsp'],
    ['Ctf', 'textures/q2dm1.bsp'],
    ['BaseQ2', 'maps/sub/q2dm1.bsp'],
    ['BaseQ2', 'textures/q2dm1.bsp'],
  ])(
    'a q2dm1.bsp at %s/%s is not the map: the demo is refused naming maps/q2dm1.bsp',
    async (folder, rel) => {
      const { root, demoPath } = await baseOnly(['pics/colormap.pcx'])
      await put(join(root, folder, ...rel.split('/')))
      const { s } = session({
        root,
        demos: [demoOn('d1', 'ctf', 'q2dm1')],
        files: { d1: { absolutePath: demoPath, archiveEntry: null } },
      })
      expect(await s.prepare('d1', 'q2')).toEqual(MISSING('maps/q2dm1.bsp'))
    },
  )

  it('a missing pak0 is refused as pak0.pak even when the map is nowhere either', async () => {
    const { root, demoPath } = await baseOnly(['pics/colormap.pcx'])
    await rm(join(root, 'BaseQ2', 'pak0.pak'))
    await put(join(root, 'BaseQ2', 'pak1.pak'), pakWith(['pics/other.pcx']))
    const { s } = session({
      root,
      demos: [demoOn('d1', 'baseq2', 'q2dm1')],
      files: { d1: { absolutePath: demoPath, archiveEntry: null } },
    })
    expect(await s.prepare('d1', 'q2')).toEqual(MISSING('pak0.pak'))
  })

  it('a map that is nowhere is refused as missing data before the size limit is applied', async () => {
    const { root, demoPath } = await baseOnly(['maps/q2dm2.bsp'])
    const demos = [demoOn('d1', 'baseq2', 'q2dm1'), demoOn('d2', 'baseq2', 'q2dm2')]
    const file = { absolutePath: demoPath, archiveEntry: null }
    const { s } = session({ root, demos, files: { d1: file, d2: file }, limitBytes: 1 })
    // The cap is reached by the data of both demos: only the map tells them apart.
    expect(await s.prepare('d2', 'q2')).toMatchObject({
      ok: false,
      error: { key: 'replays.integrated.error.dataTooLarge' },
    })
    expect(await s.prepare('d1', 'q2')).toEqual(MISSING('maps/q2dm1.bsp'))
  })

  it('a map inside a served pak plays', async () => {
    const { root, demoPath } = await baseOnly(['maps/q2dm2.bsp'])
    await put(join(root, 'Ctf', 'mymaps.pak'), pakWith(['MAPS\\Q2DM1.BSP']))
    const { s } = session({
      root,
      demos: [demoOn('d1', 'ctf', 'q2dm1')],
      files: { d1: { absolutePath: demoPath, archiveEntry: null } },
    })
    const manifest = unwrapOk<IntegratedManifest>(await s.prepare('d1', 'q2'))
    expect(manifest.files.map((f) => f.vpath)).toEqual(['baseq2/pak0.pak', 'ctf/mymaps.pak'])
  })

  it('an unreadable pack makes the map check inconclusive and does not refuse', async () => {
    const { root, demoPath } = await baseOnly(['pics/colormap.pcx'])
    await put(join(root, 'BaseQ2', 'pak1.pak'), 'not a pak')
    const { s } = session({
      root,
      demos: [demoOn('d1', 'baseq2', 'q2dm1')],
      files: { d1: { absolutePath: demoPath, archiveEntry: null } },
    })
    const manifest = unwrapOk<IntegratedManifest>(await s.prepare('d1', 'q2'))
    expect(manifest.files.map((f) => f.vpath)).toEqual(['baseq2/pak0.pak', 'baseq2/pak1.pak'])
  })

  it('a baseq2 asset folder linked outside the installation is refused', async () => {
    const { root } = await fixture()
    const outsideEnv = join(root, '..', 'outside-env')
    await put(join(outsideEnv, 'unit1_bk.pcx'))
    await symlink(outsideEnv, join(root, 'BaseQ2', 'env'), 'junction')
    expect(await session({ root }).s.prepare('d1', 'q2')).toEqual(OUTSIDE('BaseQ2'))
  })

  it.each(['r1q2', 'q2pro'] as const)(
    'an r1q2 and a q2pro installation with the same data get the same manifest and the same refusal',
    async (engineKind) => {
      const { root, demoPath } = await baseOnly(['maps/q2dm1.bsp'])
      const file = { absolutePath: demoPath, archiveEntry: null }
      const { s } = session({
        root,
        engineKind,
        platform: 'linux',
        demos: [demoOn('d1', 'ctf', 'q2dm1'), demoOn('d2', 'ctf', 'q2dm9')],
        files: { d1: file, d2: file },
      })
      const manifest = unwrapOk<IntegratedManifest>(await s.prepare('d1', 'q2'))
      expect(manifest.files.map((f) => f.vpath)).toEqual(['baseq2/pak0.pak'])
      expect(await s.prepare('d2', 'q2')).toEqual(MISSING('maps/q2dm9.bsp'))
    },
  )

  it('an MVD2 demo is served to the integrated engine', async () => {
    const { root } = await fixture()
    const mvd = { ...CTF_DEMO, format: 'mvd2' as const }
    expect((await session({ root, demos: [mvd] }).s.prepare('d1', 'q2')).ok).toBe(true)
  })

  it('an installation that is not the active one is refused', async () => {
    const { root } = await fixture()
    expect(await session({ root, active: 'other' }).s.prepare('d1', 'q2')).toEqual({
      ok: false,
      error: { key: 'replays.play.unavailable.unsupportedEngine' },
    })
  })
})

describe('resolving a manifest index', () => {
  it.skipIf(!realBinary.exists)(
    'a zip-entry demo resolves to its unpacked bytes and a .gz demo to its own file',
    async () => {
      const { root } = await fixture()
      const zipSrc = join(root, '..', 'zip-src')
      await put(join(zipSrc, 'inner.dm2'), 'zipped-demo')
      const archive = join(root, '..', 'pack.zip')
      execFileSync(realBinary.path, ['a', '-tzip', '-y', '-spd', '--', archive, 'inner.dm2'], {
        cwd: zipSrc,
      })
      const gzPath = await put(join(root, 'Ctf', 'demos', 'g.dm2.gz'), 'gz-bytes')
      const zipped = { ...CTF_DEMO, id: 'z1', fileName: 'inner.dm2' }
      const gz = { ...CTF_DEMO, id: 'g1', fileName: 'g.dm2.gz', gzip: true }
      const { s } = session({
        root,
        demos: [zipped, gz],
        files: {
          z1: {
            absolutePath: archive,
            archiveEntry: { archivePath: archive, entryPath: 'inner.dm2' },
          },
          g1: { absolutePath: gzPath, archiveEntry: null },
        },
      })

      const z = unwrapOk<IntegratedManifest>(await s.prepare('z1', 'q2'))
      expect(z.demo.vpath).toBe('ctf/demos/_launcher/z1.dm2')
      const unpacked = await s.resolve(z.token, z.demo.index)
      if (unpacked?.kind !== 'bytes') throw new Error('the zip-entry demo did not resolve to bytes')
      expect(Buffer.from(unpacked.bytes).toString()).toBe('zipped-demo')
      expect(unpacked.size).toBe('zipped-demo'.length)

      const g = unwrapOk<IntegratedManifest>(await s.prepare('g1', 'q2'))
      expect(g.demo.vpath).toBe('ctf/demos/_launcher/g1.dm2.gz')
      expect(await served(s, g.token, g.demo.index)).toBe('gz-bytes')
      expect(g.demo.size).toBe('gz-bytes'.length)
    },
  )

  it('an unknown or stale token or an index outside the manifest resolves to nothing without touching the file system', async () => {
    const { root } = await fixture()
    const { s, fs } = session({ root })
    const manifest = unwrapOk<IntegratedManifest>(await s.prepare('d1', 'q2'))
    fs.realpath.mockClear()
    fs.stat.mockClear()
    fs.open.mockClear()

    expect(await s.resolve('unknown', 0)).toBeNull()
    expect(await s.resolve(manifest.token, -1)).toBeNull()
    expect(await s.resolve(manifest.token, manifest.demo.index + 1)).toBeNull()
    expect(await s.resolve(manifest.token, 0.5)).toBeNull()
    s.release(manifest.token)
    expect(await s.resolve(manifest.token, 0)).toBeNull()
    expect(fs.realpath).not.toHaveBeenCalled()
    expect(fs.stat).not.toHaveBeenCalled()
    expect(fs.open).not.toHaveBeenCalled()
  })

  it('a file whose parent folder was swapped after prepare is not served', async () => {
    const { root } = await fixture()
    const outside = join(root, '..', 'outside-maps')
    // Same name and size as the pinned map, in a folder outside the installation.
    await put(join(outside, 'Q2CTF1.BSP'), 'bad-map')
    const { s, fs } = session({ root })
    const manifest = unwrapOk<IntegratedManifest>(await s.prepare('d1', 'q2'))
    // The swap lands after anything checked by path and before the open: the maps folder moves
    // away and a junction to the outside folder takes its place, under the pinned realpath.
    fs.open.mockImplementationOnce(async (p: string) => {
      await rename(join(root, 'Ctf', 'Maps'), join(root, 'Ctf', 'Maps-moved'))
      await symlink(outside, join(root, 'Ctf', 'Maps'), 'junction')
      return open(p, 'r')
    })
    expect(await served(s, manifest.token, indexOf(manifest, 'ctf/maps/q2ctf1.bsp'))).toBeNull()
    expect(fs.open).toHaveBeenCalledTimes(1)
  })

  it('a swapped file of the same size is not served', async () => {
    const { root } = await fixture()
    const { s } = session({ root })
    const manifest = unwrapOk<IntegratedManifest>(await s.prepare('d1', 'q2'))
    const replacement = await put(join(root, 'Ctf', 'swap.tmp'), 'bad-pak')
    await rename(replacement, join(root, 'Ctf', 'PAK0.PAK'))
    expect(await served(s, manifest.token, indexOf(manifest, 'ctf/pak0.pak'))).toBeNull()
  })

  it('a swap after the handle was verified does not change the bytes served', async () => {
    const { root } = await fixture()
    const outside = join(root, '..', 'outside-maps')
    await put(join(outside, 'Q2CTF1.BSP'), 'bad-map')
    const { s } = session({ root })
    const manifest = unwrapOk<IntegratedManifest>(await s.prepare('d1', 'q2'))
    const resolved = await s.resolve(manifest.token, indexOf(manifest, 'ctf/maps/q2ctf1.bsp'))
    if (resolved?.kind !== 'file') throw new Error('the map did not resolve to a file')
    const maps = join(root, 'Ctf', 'Maps')
    try {
      // The swap lands between the identity check and the first read.
      try {
        await rename(maps, join(root, 'Ctf', 'Maps-moved'))
        await symlink(outside, maps, 'junction')
      } catch {
        // Windows refuses to move a folder holding an open file: swap the file itself instead.
        await rename(join(maps, 'Q2CTF1.BSP'), join(maps, 'moved.bsp'))
        await put(join(maps, 'Q2CTF1.BSP'), 'bad-map')
      }
      expect(await new Response(resolved.file.stream()).text()).toBe('ctf-map')
    } finally {
      await resolved.file.close().catch(() => undefined)
    }
  })

  it('resolve opens the realpath pinned at prepare, not the manifest path', async () => {
    const { root } = await fixture()
    const manifestPath = join(root, 'Ctf', 'PAK0.PAK')
    const target = await put(join(root, 'Ctf', 'linked-target.bin'), 'linked-target')
    const { s, fs } = session({ root })
    // The manifest path is a link to a different file inside the root, consistently.
    fs.realpath.mockImplementation(async (p: string) => (p === manifestPath ? target : realpath(p)))
    const manifest = unwrapOk<IntegratedManifest>(await s.prepare('d1', 'q2'))
    expect(await served(s, manifest.token, indexOf(manifest, 'ctf/pak0.pak'))).toBe('linked-target')
    expect(fs.open).toHaveBeenCalledWith(target)
    expect(fs.open).not.toHaveBeenCalledWith(manifestPath)
  })

  it('a release while resolve is checking the file resolves to nothing', async () => {
    const { root } = await fixture()
    const { s, fs } = session({ root })
    const manifest = unwrapOk<IntegratedManifest>(await s.prepare('d1', 'q2'))
    let openGate: () => void = () => undefined
    const gate = new Promise<void>((resolve) => {
      openGate = resolve
    })
    fs.open.mockImplementation(async (p: string) => {
      await gate
      return open(p, 'r')
    })
    const pending = s.resolve(manifest.token, indexOf(manifest, 'ctf/pak0.pak'))
    s.release(manifest.token)
    openGate()
    expect(await pending).toBeNull()
  })

  it('a file whose size changed after prepare resolves to nothing', async () => {
    const { root } = await fixture()
    const { s } = session({ root })
    const manifest = unwrapOk<IntegratedManifest>(await s.prepare('d1', 'q2'))
    await writeFile(join(root, 'Ctf', 'PAK0.PAK'), 'a longer pak than before')
    expect(await served(s, manifest.token, indexOf(manifest, 'ctf/pak0.pak'))).toBeNull()
  })
})

describe('the session token', () => {
  it('a release or a new prepare invalidates the previous token', async () => {
    const { root } = await fixture()
    const { s } = session({ root })
    const first = unwrapOk<IntegratedManifest>(await s.prepare('d1', 'q2'))
    expect(s.release('someone-else')).toEqual({ ok: true, value: undefined })
    expect(await served(s, first.token, 0)).not.toBeNull()
    s.release(first.token)
    expect(await served(s, first.token, 0)).toBeNull()

    const second = unwrapOk<IntegratedManifest>(await s.prepare('d1', 'q2'))
    const third = unwrapOk<IntegratedManifest>(await s.prepare('d1', 'q2'))
    expect(await served(s, second.token, 0)).toBeNull()
    expect(await served(s, third.token, 0)).not.toBeNull()
  })

  it('a prepare that finishes after a later one never installs its token', async () => {
    const { root } = await fixture()
    let openGate: () => void = () => undefined
    const gate = new Promise<void>((resolve) => {
      openGate = resolve
    })
    const readDemos = vi
      .fn<() => Promise<readonly DiscoveredDemo[]>>()
      .mockImplementationOnce(async () => {
        await gate
        return [CTF_DEMO]
      })
      .mockImplementation(async () => [CTF_DEMO])
    const { s } = session({ root, readDemos })

    const slow = s.prepare('d1', 'q2')
    const fast = unwrapOk<IntegratedManifest>(await s.prepare('d1', 'q2'))
    openGate()
    const late = await slow
    expect(late.ok).toBe(false)
    expect(await served(s, fast.token, 0)).not.toBeNull()
  })

  it('a refused prepare leaves no token behind', async () => {
    const { root } = await fixture()
    const { s } = session({ root })
    const first = unwrapOk<IntegratedManifest>(await s.prepare('d1', 'q2'))
    expect((await s.prepare('missing', 'q2')).ok).toBe(false)
    expect(await served(s, first.token, 0)).toBeNull()
  })
})

describe('the manifest stamps and config', () => {
  const stampOf = (m: IntegratedManifest, vpath: string): string =>
    m.files.find((f) => f.vpath === vpath)!.stamp

  it('a pack added between prepares is in the next manifest', async () => {
    const { root } = await fixture()
    const { s } = session({ root })
    const first = unwrapOk<IntegratedManifest>(await s.prepare('d1', 'q2'))
    await put(join(root, 'Ctf', 'pak9.pak'), 'new-pack')
    const next = unwrapOk<IntegratedManifest>(await s.prepare('d1', 'q2'))
    expect(first.files.map((f) => f.vpath)).not.toContain('ctf/pak9.pak')
    expect(next.files.map((f) => f.vpath)).toContain('ctf/pak9.pak')
  })

  it('a file keeps its stamp until its size or mtime changes', async () => {
    const { root } = await fixture()
    const pak = join(root, 'BaseQ2', 'pak1.pak')
    const { s } = session({ root })
    const first = unwrapOk<IntegratedManifest>(await s.prepare('d1', 'q2'))
    const again = unwrapOk<IntegratedManifest>(await s.prepare('d1', 'q2'))
    expect(stampOf(again, 'baseq2/pak1.pak')).toBe(stampOf(first, 'baseq2/pak1.pak'))
    await utimes(pak, new Date(1_000_000), new Date(2_000_000))
    const touched = unwrapOk<IntegratedManifest>(await s.prepare('d1', 'q2'))
    expect(stampOf(touched, 'baseq2/pak1.pak')).not.toBe(stampOf(first, 'baseq2/pak1.pak'))
    await writeFile(pak, 'a longer pack body')
    await utimes(pak, new Date(1_000_000), new Date(2_000_000))
    const grown = unwrapOk<IntegratedManifest>(await s.prepare('d1', 'q2'))
    expect(stampOf(grown, 'baseq2/pak1.pak')).not.toBe(stampOf(touched, 'baseq2/pak1.pak'))
  })

  it('the prepare result carries the cvars of the installation cfg files', async () => {
    const { root } = await fixture()
    await put(join(root, 'BaseQ2', 'config.cfg'), 'set name "Zed"\n')
    await put(join(root, 'Ctf', 'autoexec.cfg'), 'set name "Zoe"\n')
    const manifest = unwrapOk<IntegratedManifest>(await session({ root }).s.prepare('d1', 'q2'))
    expect(manifest.config).toEqual([{ name: 'name', value: 'Zoe' }])
  })
})

describe('integrated prepare payload', () => {
  it('the prepare payload takes no path', () => {
    const valid = { demoId: 'd1', installationId: 'q2' }
    expect(replaysIntegratedPrepareSchema.safeParse(valid).success).toBe(true)
    expect(replaysIntegratedPrepareSchema.safeParse({ ...valid, path: 'C:/x' }).success).toBe(false)
  })
})
