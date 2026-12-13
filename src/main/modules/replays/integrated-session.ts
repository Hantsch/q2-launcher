import { createHash, randomUUID as nodeRandomUUID } from 'node:crypto'
import type { BigIntStats, Dirent } from 'node:fs'
import {
  open as nodeOpen,
  readdir,
  realpath as nodeRealpath,
  stat as nodeStat,
  type FileHandle,
} from 'node:fs/promises'
import { basename, join } from 'node:path'
import { Readable } from 'node:stream'
import { isSafeGameName } from '@shared/mods/server-local-content'
import type { DiscoveredDemo } from '@shared/modules/replays'
import { DEMO_BASE_GAME_DIR, demoGameDir } from '@shared/replays/demo-play'
import { fail, ok, type Installation, type Outcome } from '@shared/types'
import { isInside, listDir } from '../../lib/fs-utils'
import { asciiLower } from '../../lib/game-dir-fs'
import { packHoldsEntry } from '../../lib/pack-entry'
import type { EngineDataEntry, EngineDataFile } from '../../lib/renderer-source'
import type { ZipDeps } from '../../lib/zip-entries'
import { SAFE_FILE_NAME, WRONG_INSTALLATION } from './demo-play'
import { readIntegratedConfig, type IntegratedConfigDir } from './integrated-config'
import { LAUNCHER_DIR_NAME, readDemoEntry, stagedFileName } from './demo-staging'
import { effectiveWriteDirs, type DiscoverContext } from './discovery'

/**
 * The integrated player's session: main decides which files of the active installation
 * the in-app engine may read, pins each one's realpath and file identity, and hands the renderer
 * only an opaque token plus `{ index, vpath, size }` rows. Every later read names a token and an
 * index - never a path - and is served from a handle whose identity matches what was pinned here.
 * (story 289)
 */

export const INTEGRATED_DATA_LIMIT_BYTES = 1024 ** 3

const NOT_FOUND = 'replays.play.error.notFound'
const FILE_MISSING = 'replays.play.error.fileMissing'
const GAME_DIR_MISSING = 'replays.play.error.gameDirMissing'
const UNSAFE_NAME = 'replays.play.unavailable.unsafeName'
const MISSING_DATA = 'replays.integrated.error.missingData'
const DATA_TOO_LARGE = 'replays.integrated.error.dataTooLarge'
const GAME_DIR_OUTSIDE = 'replays.integrated.error.gameDirOutside'
/** A later prepare started while this one ran; only the latest may hold the session. */
const SUPERSEDED = 'replays.integrated.error.superseded'

const ASSET_FOLDERS = new Set([
  'maps',
  'textures',
  'models',
  'sprites',
  'sound',
  'pics',
  'players',
  'env',
])
const PACK_FILE = /\.(pak|pkz)$/i
/** A pack the engine mounts: directly in `baseq2` or the game dir, never inside an asset folder. */
const PACK_VPATH = /^[^/]+\/[^/]+\.(pak|pkz)$/

/** The slice of `node:fs/promises` the session reads through - a seam for tests. */
export interface IntegratedSessionFs {
  realpath: (path: string) => Promise<string>
  /** A bigint stat: `dev` and `ino` beyond 2^53 must compare exactly. */
  stat: (path: string) => Promise<BigIntStats>
  open: (path: string) => Promise<FileHandle>
}

export interface IntegratedSessionDeps {
  /** Main's current index rows (`ReplaysScanService.read`). */
  readDemos: () => Promise<readonly DiscoveredDemo[]>
  /** Mirrors `ReplaysScanService.resolveFile`. */
  resolveFile: (
    id: string,
  ) => { absolutePath: string; archiveEntry: DiscoveredDemo['archiveEntry'] } | undefined
  installations: () => readonly Installation[]
  activeInstallationId: () => string | null
  discoveryContext: () => DiscoverContext
  fs?: IntegratedSessionFs
  randomUUID?: () => string
  limitBytes?: number
}

export interface IntegratedManifestEntry {
  index: number
  /** Lower-case Quake path, `/`-separated, relative to the engine's base dir. */
  vpath: string
  size: number
  /** Changes whenever the file's content may have: the renderer's cache key. */
  stamp: string
}

export interface IntegratedManifest {
  token: string
  /** Lower-case, as every vpath under it. */
  gameDir: string
  files: IntegratedManifestEntry[]
  /** Always the last index: `files.length`. */
  demo: IntegratedManifestEntry
  /** Cvars of the user's own cfg files, ready to apply. */
  config: { name: string; value: string }[]
}

export type IntegratedResolved = EngineDataEntry

export interface IntegratedSession {
  prepare: (demoId: string, installationId: string) => Promise<Outcome<IntegratedManifest>>
  release: (token: string) => Outcome<void>
  resolve: (token: string, index: number) => Promise<IntegratedResolved | null>
}

/** What a pinned file must still be when it is opened to be served. */
interface FileIdentity {
  dev: bigint
  ino: bigint
}

/** Main-only: what one manifest index is served from. */
type PinnedSource =
  | { kind: 'file'; realPath: string; identity: FileIdentity; size: number; mtimeNs: bigint }
  | { kind: 'bytes'; bytes: Uint8Array; size: number }

type PinnedFile = Extract<PinnedSource, { kind: 'file' }>

interface LocatedRoot {
  realRoot: string
  baseDir: string | null
  gameDir: string | null
  /** Name of a game dir here whose realpath leaves `realRoot`, if any. */
  linkedOut: string | null
}

function pinFile(realPath: string, info: BigIntStats): PinnedFile {
  return {
    kind: 'file',
    realPath,
    identity: { dev: info.dev, ino: info.ino },
    size: Number(info.size),
    mtimeNs: info.mtimeNs,
  }
}

const sha1 = (data: string | Uint8Array): string => createHash('sha1').update(data).digest('hex')

function stampOf(source: PinnedSource): string {
  if (source.kind === 'bytes') return sha1(source.bytes)
  const { dev, ino } = source.identity
  return sha1(`${dev}:${ino}:${source.size}:${source.mtimeNs}`)
}

function isPinnedFile(pinned: PinnedFile, now: BigIntStats): boolean {
  return (
    now.isFile() &&
    now.dev === pinned.identity.dev &&
    now.ino === pinned.identity.ino &&
    Number(now.size) === pinned.size
  )
}

function streamFrom(handle: FileHandle): EngineDataFile {
  return {
    // autoClose: the handle closes when the stream ends, errors or is cancelled.
    stream: () => Readable.toWeb(handle.createReadStream()) as ReadableStream<Uint8Array>,
    close: () => handle.close(),
  }
}

const byName = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)

/**
 * Whether the served data holds `target` (`maps/<map>.bsp`): loose under `baseq2` or the game dir,
 * else in a pack - every `.pak` before any `.pkz`, as listing a `.pkz` spawns 7-Zip. `null` means
 * no pack held it and at least one could not be read; that is not "absent", or a demo the engine
 * can play would be refused. (story 363)
 */
async function servedDataHolds(
  files: readonly { vpath: string; source: PinnedFile }[],
  target: string,
  gameKey: string,
  zipDeps: ZipDeps,
): Promise<boolean | null> {
  const loose = [`${DEMO_BASE_GAME_DIR}/${target}`, `${gameKey}/${target}`]
  if (files.some((f) => loose.includes(f.vpath))) return true
  const packs = files.filter((f) => PACK_VPATH.test(f.vpath))
  const ordered = [
    ...packs.filter((f) => f.vpath.endsWith('.pak')),
    ...packs.filter((f) => f.vpath.endsWith('.pkz')),
  ]
  let unreadable = false
  for (const { source } of ordered) {
    const held = await packHoldsEntry(source.realPath, target, zipDeps)
    if (held === true) return true
    if (held === null) unreadable = true
  }
  return unreadable ? null : false
}

/** Regular files under `dir`, depth-first in name order; a symlinked or junctioned dir is not entered. */
async function walk(dir: string, rel: string[]): Promise<{ path: string; rel: string[] }[]> {
  let entries: Dirent[]
  try {
    entries = await readdir(dir, { withFileTypes: true })
  } catch {
    // ENOENT/EACCES: an unreadable folder contributes nothing
    return []
  }
  entries.sort((a, b) => byName(a.name, b.name))
  const out: { path: string; rel: string[] }[] = []
  for (const entry of entries) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...(await walk(path, [...rel, entry.name])))
    // A symlinked entry is a candidate only if it stats as a file inside the root.
    else if (entry.isFile() || entry.isSymbolicLink()) out.push({ path, rel: [...rel, entry.name] })
  }
  return out
}

export function createIntegratedSession(deps: IntegratedSessionDeps): IntegratedSession {
  const fs: IntegratedSessionFs = deps.fs ?? {
    realpath: nodeRealpath,
    stat: (path) => nodeStat(path, { bigint: true }),
    open: (path) => nodeOpen(path, 'r'),
  }
  const randomUUID = deps.randomUUID ?? nodeRandomUUID
  const limitBytes = deps.limitBytes ?? INTEGRATED_DATA_LIMIT_BYTES

  let active: { token: string; sources: PinnedSource[] } | null = null
  let latestPrepare = 0

  async function locate(root: string, gameKey: string): Promise<LocatedRoot | null> {
    let realRoot: string
    try {
      realRoot = await fs.realpath(root)
    } catch {
      // a write dir the engine has not created yet holds nothing
      return null
    }
    const listing = await listDir(root)
    // Looked up through the listing, so a header-supplied game dir with separators or `..` never
    // matches anything.
    const child = (key: string): string | null => {
      const name = listing.byLowerName.get(key)
      return name !== undefined && listing.dirs.includes(name) ? join(root, name) : null
    }
    const baseDir = child(DEMO_BASE_GAME_DIR)
    const gameDir = child(gameKey)
    let linkedOut: string | null = null
    for (const dir of [baseDir, gameDir]) {
      if (dir === null || linkedOut !== null) continue
      try {
        if (!isInside(realRoot, await fs.realpath(dir))) linkedOut = basename(dir)
      } catch {
        // vanished since the listing - it contributes nothing either way
      }
    }
    return { realRoot, baseDir, gameDir, linkedOut }
  }

  /**
   * Pins the game data of one root into `found`; returns the name of a game dir holding a file
   * that links outside the root. Such a file refuses the prepare rather than being left out:
   * playing on without it would be a silently incomplete game. (story 329)
   * `mapFile`, when known, is the only loose `.bsp` served, as native Q2PRO loads no other.
   */
  async function collect(
    root: LocatedRoot,
    gameKey: string,
    mapFile: string | null,
    found: Map<string, PinnedFile>,
  ): Promise<string | null> {
    let linkedOut: string | null = null
    const add = async (dir: string, vpath: string, path: string): Promise<void> => {
      if (found.has(vpath) || linkedOut !== null) return
      let realPath: string
      let info: BigIntStats
      try {
        realPath = await fs.realpath(path)
        if (!isInside(root.realRoot, realPath)) {
          linkedOut = basename(dir)
          return
        }
        info = await fs.stat(realPath)
      } catch {
        // gone or unreadable since the listing - not served
        return
      }
      if (info.isFile()) found.set(vpath, pinFile(realPath, info))
    }

    const dataDirs: [string, string][] = []
    if (root.baseDir !== null) dataDirs.push([root.baseDir, DEMO_BASE_GAME_DIR])
    if (root.gameDir !== null && gameKey !== DEMO_BASE_GAME_DIR) {
      dataDirs.push([root.gameDir, gameKey])
    }
    for (const [dir, prefix] of dataDirs) {
      const names = (await listDir(dir)).files.filter((name) => PACK_FILE.test(name)).sort(byName)
      for (const name of names) await add(dir, `${prefix}/${name.toLowerCase()}`, join(dir, name))
    }

    for (const [dir, prefix] of dataDirs) {
      let entries: Dirent[]
      try {
        entries = await readdir(dir, { withFileTypes: true })
      } catch {
        // the folder vanished since it was located
        continue
      }
      entries.sort((a, b) => byName(a.name, b.name))
      for (const entry of entries) {
        if (!ASSET_FOLDERS.has(entry.name.toLowerCase())) continue
        const folder = join(dir, entry.name)
        if (entry.isSymbolicLink()) {
          // A linked asset folder is never entered, but one leading out of the root would silently
          // drop its data, so it refuses like a linked file. (story 363)
          try {
            if (!isInside(root.realRoot, await fs.realpath(folder))) return basename(dir)
          } catch {
            // a dangling link holds nothing
          }
          continue
        }
        if (!entry.isDirectory()) continue
        for (const file of await walk(folder, [entry.name])) {
          const name = asciiLower(file.rel[file.rel.length - 1])
          if (mapFile !== null && name.endsWith('.bsp') && name !== mapFile) continue
          await add(dir, `${prefix}/${file.rel.join('/').toLowerCase()}`, file.path)
        }
      }
    }
    return linkedOut
  }

  async function pinDemo(
    file: NonNullable<ReturnType<IntegratedSessionDeps['resolveFile']>>,
    context: DiscoverContext,
  ): Promise<Outcome<PinnedSource>> {
    if (file.archiveEntry) {
      try {
        if (!(await fs.stat(file.absolutePath)).isFile()) return fail(FILE_MISSING)
      } catch {
        // ENOENT: the archive is gone
        return fail(FILE_MISSING)
      }
      const read = await readDemoEntry(
        file.absolutePath,
        file.archiveEntry.entryPath,
        context.zipDeps,
      )
      if (!read.ok) return read
      return ok({ kind: 'bytes', bytes: read.value, size: read.value.byteLength })
    }
    try {
      const realPath = await fs.realpath(file.absolutePath)
      const info = await fs.stat(realPath)
      if (!info.isFile()) return fail(FILE_MISSING)
      return ok(pinFile(realPath, info))
    } catch {
      // ENOENT: the demo file is gone
      return fail(FILE_MISSING)
    }
  }

  async function build(
    demoId: string,
    installationId: string,
  ): Promise<
    Outcome<{
      gameDir: string
      files: { vpath: string; source: PinnedSource }[]
      demo: { vpath: string; source: PinnedSource }
      config: { name: string; value: string }[]
    }>
  > {
    const demo = (await deps.readDemos()).find((row) => row.id === demoId)
    const file = deps.resolveFile(demoId)
    if (!demo || !file) return fail(NOT_FOUND)

    const installation = deps.installations().find((i) => i.id === installationId)
    if (!installation || installation.id !== deps.activeInstallationId()) {
      return fail(WRONG_INSTALLATION)
    }
    const demoName = stagedFileName({ ...demo, archiveEntry: file.archiveEntry })
    if (!SAFE_FILE_NAME.test(demoName)) return fail(UNSAFE_NAME)

    const gameDir = demoGameDir(demo)
    const gameKey = gameDir.toLowerCase()
    const context = deps.discoveryContext()
    // Priority order: a write dir's file shadows the installation's, as in the engine's search path.
    const rootPaths = [...effectiveWriteDirs(installation, context), installation.rootPath]
    const roots: LocatedRoot[] = []
    for (const rootPath of rootPaths) {
      const located = await locate(rootPath, gameKey)
      if (located) roots.push(located)
    }
    if (!roots.some((r) => r.baseDir !== null)) {
      return fail(GAME_DIR_MISSING, { mod: DEMO_BASE_GAME_DIR })
    }
    // A linked-out game dir is refused even when it would hold nothing: served empty, it would
    // look like a working mod with no data. (story 329)
    const linked = roots.find((r) => r.linkedOut !== null)?.linkedOut
    if (linked) return fail(GAME_DIR_OUTSIDE, { dir: linked })

    const demoSource = await pinDemo(file, context)
    if (!demoSource.ok) return demoSource

    // The header's map name is only compared with names, never joined into a path.
    const mapFile =
      demo.map !== null && isSafeGameName(demo.map) ? `${asciiLower(demo.map)}.bsp` : null
    const found = new Map<string, PinnedFile>()
    for (const root of roots) {
      const linkedOut = await collect(root, gameKey, mapFile, found)
      if (linkedOut !== null) return fail(GAME_DIR_OUTSIDE, { dir: linkedOut })
    }
    const files = [...found.entries()]
      .sort(([a], [b]) => byName(a, b))
      .map(([vpath, source]) => ({ vpath, source }))

    if (!found.has('baseq2/pak0.pak')) return fail(MISSING_DATA, { file: 'pak0.pak' })
    if (mapFile !== null) {
      const target = `maps/${mapFile}`
      // Inconclusive (`null`) plays on: the engine's own missingData stays the fallback.
      if ((await servedDataHolds(files, target, gameKey, context.zipDeps)) === false) {
        return fail(MISSING_DATA, { file: target })
      }
    }

    const total = files.reduce((sum, f) => sum + f.source.size, demoSource.value.size)
    if (total > limitBytes) return fail(DATA_TOO_LARGE, { sizeMb: Math.ceil(total / 2 ** 20) })

    // Lowest priority first, as the engine's search path layers them; `roots` is highest first.
    const configDirs: IntegratedConfigDir[] = []
    for (const root of [...roots].reverse()) {
      for (const dir of [root.baseDir, gameKey === DEMO_BASE_GAME_DIR ? null : root.gameDir]) {
        if (dir !== null) configDirs.push({ dir, realRoot: root.realRoot })
      }
    }
    const config = await readIntegratedConfig(configDirs, fs)

    return ok({
      gameDir: gameKey,
      config,
      files,
      demo: {
        vpath: `${gameKey}/demos/${LAUNCHER_DIR_NAME}/${demoName}`,
        source: demoSource.value,
      },
    })
  }

  return {
    async prepare(demoId, installationId) {
      active = null
      const generation = ++latestPrepare
      const built = await build(demoId, installationId)
      if (!built.ok) return built
      // Prepares overlap across awaits: an earlier one finishing late must not revive a session the
      // renderer has already replaced.
      if (generation !== latestPrepare) return fail(SUPERSEDED)
      const { gameDir, files, demo, config } = built.value
      const token = randomUUID()
      active = { token, sources: [...files.map((f) => f.source), demo.source] }
      return ok({
        token,
        gameDir,
        files: files.map((f, index) => ({
          index,
          vpath: f.vpath,
          size: f.source.size,
          stamp: stampOf(f.source),
        })),
        demo: {
          index: files.length,
          vpath: demo.vpath,
          size: demo.source.size,
          stamp: stampOf(demo.source),
        },
        config,
      })
    },

    release(token) {
      if (active?.token === token) active = null
      return ok(undefined)
    },

    async resolve(token, index) {
      const session = active
      if (session === null || session.token !== token) return null
      if (!Number.isInteger(index) || index < 0 || index >= session.sources.length) return null
      const source = session.sources[index]
      if (source.kind === 'bytes') return { kind: 'bytes', bytes: source.bytes, size: source.size }
      // Open, then check the identity of what was opened, then serve from that same handle. A check
      // by path leaves a window before the open in which a file or a parent folder can be swapped -
      // a swapped parent makes the pinned realpath itself lead elsewhere. (story 329)
      let handle: FileHandle
      try {
        handle = await fs.open(source.realPath)
      } catch {
        // gone since prepare
        return null
      }
      let verified = false
      try {
        verified = isPinnedFile(source, await handle.stat({ bigint: true }))
      } catch {
        // an unreadable handle is not served
      }
      // Released or replaced while the checks ran.
      if (!verified || active !== session) {
        await handle.close().catch(() => undefined)
        return null
      }
      return { kind: 'file', file: streamFrom(handle), size: source.size }
    },
  }
}
