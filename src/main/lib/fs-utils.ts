import { createHash } from 'node:crypto'
import { constants as FS, createReadStream } from 'node:fs'
import {
  access,
  cp,
  mkdir,
  open,
  readdir,
  realpath,
  rename,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises'
import { basename, dirname, isAbsolute, join, posix, resolve, sep, win32 } from 'node:path'
import { pipeline } from 'node:stream/promises'
import type { BinaryKind } from '@shared/types'
import { foldPathCase, isWindows } from './platform'

export async function pathExists(target: string): Promise<boolean> {
  try {
    await access(target, FS.F_OK)
    return true
  } catch {
    // ENOENT/EACCES: an inaccessible path does not exist for our purposes
    return false
  }
}

export async function isDirectory(target: string): Promise<boolean> {
  try {
    return (await stat(target)).isDirectory()
  } catch {
    // ENOENT/EACCES: a path that cannot be stat-ed is not a directory
    return false
  }
}

export async function isFile(target: string): Promise<boolean> {
  try {
    return (await stat(target)).isFile()
  } catch {
    // ENOENT/EACCES: a path that cannot be stat-ed is not a file
    return false
  }
}

export async function isWritableDir(target: string): Promise<boolean> {
  try {
    await access(target, FS.W_OK)
    return true
  } catch {
    // EACCES/ENOENT: no write access means not writable
    return false
  }
}

export async function fileSize(target: string): Promise<number | null> {
  try {
    return (await stat(target)).size
  } catch {
    // ENOENT/EACCES: a path that cannot be stat-ed has no size
    return null
  }
}

/**
 * Writes `content` to `filePath` atomically: the bytes go to `<filePath>.tmp`
 * first and are then renamed over the target, so a crash mid-write can never
 * leave a truncated file behind - the same tmp+rename pattern `JsonStore.flush()`
 * uses, minus the `.bak` copy (keeping a previous version is the caller's
 * decision here, not this helper's). The parent directory is created if it does
 * not exist yet.
 */
export async function writeFileAtomic(
  filePath: string,
  content: string,
  encoding: BufferEncoding,
): Promise<void> {
  const tmpPath = `${filePath}.tmp`
  await mkdir(dirname(filePath), { recursive: true })
  await writeFile(tmpPath, content, encoding)
  await renameWithRetry(tmpPath, filePath)
}

/** Windows refuses a rename over a file something else holds open for a moment (a virus scanner or
 * indexer that just saw the previous write); the hold is released within milliseconds. */
const TRANSIENT_RENAME_CODES = new Set(['EPERM', 'EBUSY', 'EACCES'])
const RENAME_RETRY_DELAYS_MS = [10, 25, 50, 100, 200]

async function renameWithRetry(from: string, to: string): Promise<void> {
  for (const delay of RENAME_RETRY_DELAYS_MS) {
    try {
      await rename(from, to)
      return
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code
      if (!isWindows() || code === undefined || !TRANSIENT_RENAME_CODES.has(code)) throw error
      await new Promise<void>((resolve) => setTimeout(resolve, delay))
    }
  }
  await rename(from, to)
}

/**
 * Resolves junctions, symlinks and `..` so that two installations pointing at
 * the same folder are recognised as duplicates. Falls back to a plain resolve
 * for paths that do not exist (yet).
 */
export async function canonicalizePath(target: string): Promise<string> {
  const absolute = isAbsolute(target) ? target : resolve(target)
  try {
    return await realpath(absolute)
  } catch {
    // ENOENT: a path that does not exist (yet) has no real path to resolve
    return resolve(absolute)
  }
}

/**
 * Comparison key for "is this the same folder?". Windows and macOS default to
 * case-insensitive filesystems, so the key is lowercased there. Trailing
 * separators are stripped so `C:\Quake2` and `C:\Quake2\` collapse.
 */
export function pathKey(target: string): string {
  let normalized = resolve(target)
  while (normalized.length > 3 && normalized.endsWith(sep)) {
    normalized = normalized.slice(0, -1)
  }
  return foldPathCase(normalized)
}

/**
 * True when `target` is `root` itself or lies beneath it, under the same case rule as `pathKey`.
 *
 * Lexical only: both paths are `resolve`d (so `..` segments and trailing separators are
 * collapsed), never `realpath`ed - a symlink or junction under `root` that points elsewhere still
 * counts as inside. Callers that need symlink safety realpath both paths first.
 *
 * The path flavour is picked per call from `process.platform`, not bound at module load, so the
 * Windows and POSIX rules can both be exercised on one host. Case is folded before `relative`
 * because `posix.relative` compares byte-for-byte, which would put a case-differing child of a
 * macOS root outside it.
 */
export function isInside(root: string, target: string): boolean {
  const p = isWindows() ? win32 : posix
  const rel = p.relative(foldPathCase(p.resolve(root)), foldPathCase(p.resolve(target)))
  if (rel === '') return true
  // Only a whole `..` segment escapes; a child literally named `..foo` is inside. An absolute
  // result is win32's answer for a target on another drive or UNC share.
  return rel !== '..' && !rel.startsWith(`..${p.sep}`) && !p.isAbsolute(rel)
}

export interface DirListing {
  /** Entry names as they appear on disk. */
  names: string[]
  dirs: string[]
  files: string[]
  /** lowercased name -> actual name, for case-insensitive lookups. */
  byLowerName: Map<string, string>
}

export const EMPTY_LISTING: DirListing = {
  names: [],
  dirs: [],
  files: [],
  byLowerName: new Map(),
}

/**
 * Reads a directory once and returns everything the callers need. Quake II
 * folders are traditionally UPPERCASE (`BASEQ2`, `PAK0.PAK`) while modern
 * installs are lowercase, so every lookup in this codebase goes through
 * `byLowerName`.
 */
export async function listDir(dir: string): Promise<DirListing> {
  let entries
  try {
    entries = await readdir(dir, { withFileTypes: true })
  } catch {
    // ENOENT/ENOTDIR/EACCES: an unreadable directory lists as empty
    return EMPTY_LISTING
  }

  const listing: DirListing = { names: [], dirs: [], files: [], byLowerName: new Map() }
  for (const entry of entries) {
    listing.names.push(entry.name)
    listing.byLowerName.set(entry.name.toLowerCase(), entry.name)
    // Junctions and symlinks report as neither file nor directory here, so ask
    // the filesystem rather than trusting the dirent for those.
    if (entry.isDirectory()) listing.dirs.push(entry.name)
    else if (entry.isFile()) listing.files.push(entry.name)
    else if (entry.isSymbolicLink()) {
      if (await isDirectory(join(dir, entry.name))) listing.dirs.push(entry.name)
      else listing.files.push(entry.name)
    }
  }
  return listing
}

/**
 * Classifies a failed directory read's error code into one of the reasons `discoverDemos` (story
 * 151) reports per source: `ENOENT` -> missing, `ENOTDIR` -> notAFolder (a file sits where a
 * folder was expected), `EACCES`/`EPERM` -> permissionDenied, anything else -> unreadable.
 */
export function dirReadFailureReason(
  code: string | undefined,
): 'missing' | 'notAFolder' | 'permissionDenied' | 'unreadable' {
  if (code === 'ENOENT') return 'missing'
  if (code === 'ENOTDIR') return 'notAFolder'
  if (code === 'EACCES' || code === 'EPERM') return 'permissionDenied'
  return 'unreadable'
}

/**
 * Same entry loop as `listDir`, but reports *why* a read failed instead of silently returning an
 * empty listing - story 151 needs this to tell "there is nothing here" (not an error) apart
 * from "there is something here and it could not be read" (reported per source). `listDir` itself
 * is untouched: it has many callers that only ever want the forgiving empty-listing behaviour.
 */
export async function listDirOrReason(
  dir: string,
): Promise<
  { ok: true; listing: DirListing } | { ok: false; reason: ReturnType<typeof dirReadFailureReason> }
> {
  let entries
  try {
    entries = await readdir(dir, { withFileTypes: true })
  } catch (err) {
    return { ok: false, reason: dirReadFailureReason((err as NodeJS.ErrnoException).code) }
  }

  const listing: DirListing = { names: [], dirs: [], files: [], byLowerName: new Map() }
  for (const entry of entries) {
    listing.names.push(entry.name)
    listing.byLowerName.set(entry.name.toLowerCase(), entry.name)
    if (entry.isDirectory()) listing.dirs.push(entry.name)
    else if (entry.isFile()) listing.files.push(entry.name)
    else if (entry.isSymbolicLink()) {
      if (await isDirectory(join(dir, entry.name))) listing.dirs.push(entry.name)
      else listing.files.push(entry.name)
    }
  }
  return { ok: true, listing }
}

/** Case-insensitive child lookup; returns the real path or null. */
export async function findChild(dir: string, name: string): Promise<string | null> {
  const listing = await listDir(dir)
  const actual = listing.byLowerName.get(name.toLowerCase())
  return actual ? join(dir, actual) : null
}

/**
 * Resolves a `a/b/c` marker path case-insensitively, one segment at a time.
 * Returns the real path or null.
 */
export async function resolveRelaxed(root: string, relativePath: string): Promise<string | null> {
  const segments = relativePath.split(/[\\/]+/).filter(Boolean)
  let current = root
  for (const segment of segments) {
    const child = await findChild(current, segment)
    if (!child) return null
    current = child
  }
  return current
}

/**
 * True when the platform considers `dir/name` an executable.
 *
 * On Windows that is still a name question - the `.exe` extension is what makes a file
 * runnable - so nothing is read from disk. Everywhere else the name says nothing at all
 * (`README` and `q2pro` are equally extension-less): the file has to be a regular file
 * carrying an execute bit, which is why this is async - it stats (story 100).
 */
export async function looksExecutable(dir: string, name: string): Promise<boolean> {
  if (isWindows()) return name.toLowerCase().endsWith('.exe')

  try {
    const stats = await stat(join(dir, name))
    return stats.isFile() && (stats.mode & 0o111) !== 0
  } catch {
    // ENOENT/EACCES: a file that cannot be stat-ed is not executable
    return false
  }
}

export function fileName(target: string): string {
  return basename(target)
}

const MACHO_THIN_LE_32 = 0xcefaedfe
const MACHO_THIN_BE_32 = 0xfeedface
const MACHO_THIN_LE_64 = 0xcffaedfe
const MACHO_THIN_BE_64 = 0xfeedfacf
const MACHO_FAT_BE_32 = 0xcafebabe
const MACHO_FAT_LE_32 = 0xbebafeca
const MACHO_FAT_BE_64 = 0xcafebabf
const MACHO_FAT_LE_64 = 0xbfbafeca

/** Max slices in a Mach-O universal binary; distinguishes fat headers from Java .class files (`0xcafebabe`, whose bytes 4..7 hold minor/major version >= 45). */
const MAX_MACHO_FAT_ARCHES = 32

function isThinMachoMagic(magic: number): boolean {
  return (
    magic === MACHO_THIN_LE_32 ||
    magic === MACHO_THIN_BE_32 ||
    magic === MACHO_THIN_LE_64 ||
    magic === MACHO_THIN_BE_64
  )
}

function isFatMachoHeader(header: Buffer, bytesRead: number): boolean {
  if (bytesRead < 8) return false
  const magic = header.readUInt32BE(0)
  if (magic === MACHO_FAT_BE_32 || magic === MACHO_FAT_BE_64) {
    const nfat = header.readUInt32BE(4)
    return nfat >= 1 && nfat <= MAX_MACHO_FAT_ARCHES
  }
  if (magic === MACHO_FAT_LE_32 || magic === MACHO_FAT_LE_64) {
    const nfat = header.readUInt32LE(4)
    return nfat >= 1 && nfat <= MAX_MACHO_FAT_ARCHES
  }
  return false
}

function machoCpuTypeToArch(cpuType: number): BinaryArch {
  if (cpuType === 0x0100000c) return 'arm64'
  if (cpuType === 0x01000007) return 'x86_64'
  if (cpuType === 0x00000007) return 'x86'
  return 'unknown'
}

/**
 * Identifies a file by its magic bytes rather than its extension or execute bit: `MZ` (PE),
 * `\x7fELF`, Mach-O (thin or universal/fat), or `#!` (a shebang script). Reads only the header
 * and never throws - a missing, unreadable or too-short file is `'unknown'`.
 */
export async function readBinaryKind(path: string): Promise<BinaryKind> {
  let handle
  try {
    handle = await open(path, 'r')
  } catch {
    // ENOENT/EACCES/EBUSY: a file that cannot be opened has an unknown kind
    return 'unknown'
  }

  try {
    const header = Buffer.alloc(8)
    const { bytesRead } = await handle.read(header, 0, 8, 0)
    if (
      bytesRead >= 4 &&
      header[0] === 0x7f &&
      header[1] === 0x45 &&
      header[2] === 0x4c &&
      header[3] === 0x46
    ) {
      return 'elf'
    }
    if (
      (bytesRead >= 4 && isThinMachoMagic(header.readUInt32BE(0))) ||
      isFatMachoHeader(header, bytesRead)
    ) {
      return 'macho'
    }
    if (bytesRead >= 2 && header[0] === 0x4d && header[1] === 0x5a) return 'pe'
    if (bytesRead >= 2 && header[0] === 0x23 && header[1] === 0x21) return 'script'
    return 'unknown'
  } catch {
    // a read failure or short file leaves the kind unknown
    return 'unknown'
  } finally {
    await handle.close()
  }
}

export type BinaryArch = 'x86' | 'x86_64' | 'arm64' | 'unknown'

/**
 * Reads the CPU architecture out of a PE (`Machine`, via `e_lfanew`), ELF (`e_machine`), or
 * Mach-O (`cputype`, thin or universal/fat) header. Never throws - a missing, truncated,
 * unrecognised or other-architecture file is `'unknown'`.
 */
export async function readBinaryArch(path: string): Promise<BinaryArch> {
  let handle
  try {
    handle = await open(path, 'r')
  } catch {
    // ENOENT/EACCES/EBUSY: a file that cannot be opened has an unknown architecture
    return 'unknown'
  }

  try {
    const head = Buffer.alloc(64)
    const { bytesRead } = await handle.read(head, 0, 64, 0)
    if (
      bytesRead >= 20 &&
      head[0] === 0x7f &&
      head[1] === 0x45 &&
      head[2] === 0x4c &&
      head[3] === 0x46
    ) {
      const littleEndian = head[5] !== 2
      const machine = littleEndian ? head.readUInt16LE(18) : head.readUInt16BE(18)
      if (machine === 3) return 'x86'
      if (machine === 62) return 'x86_64'
      if (machine === 183) return 'arm64'
      return 'unknown'
    }
    if (bytesRead >= 8) {
      const magic = head.readUInt32BE(0)
      if (magic === MACHO_THIN_LE_32 || magic === MACHO_THIN_LE_64) {
        return machoCpuTypeToArch(head.readUInt32LE(4))
      }
      if (magic === MACHO_THIN_BE_32 || magic === MACHO_THIN_BE_64) {
        return machoCpuTypeToArch(head.readUInt32BE(4))
      }
      if (isFatMachoHeader(head, bytesRead)) {
        const is64 = magic === MACHO_FAT_BE_64 || magic === MACHO_FAT_LE_64
        const bigEndian = magic === MACHO_FAT_BE_32 || magic === MACHO_FAT_BE_64
        const nfat = bigEndian ? head.readUInt32BE(4) : head.readUInt32LE(4)
        const entrySize = is64 ? 32 : 20
        const table = Buffer.alloc(nfat * entrySize)
        const tableRead = await handle.read(table, 0, table.length, 8)
        const slices: BinaryArch[] = []
        for (let i = 0; i < nfat && (i + 1) * entrySize <= tableRead.bytesRead; i++) {
          const offset = i * entrySize
          const cpuType = bigEndian ? table.readUInt32BE(offset) : table.readUInt32LE(offset)
          const arch = machoCpuTypeToArch(cpuType)
          if (arch !== 'unknown') slices.push(arch)
        }
        const preferred: BinaryArch = process.arch === 'arm64' ? 'arm64' : 'x86_64'
        if (slices.includes(preferred)) return preferred
        return slices[0] ?? 'unknown'
      }
    }
    if (bytesRead >= 64 && head[0] === 0x4d && head[1] === 0x5a) {
      const peOffset = head.readUInt32LE(0x3c)
      const pe = Buffer.alloc(6)
      const read = await handle.read(pe, 0, 6, peOffset)
      if (read.bytesRead < 6 || pe.toString('latin1', 0, 4) !== 'PE\0\0') return 'unknown'
      const machine = pe.readUInt16LE(4)
      if (machine === 0x14c) return 'x86'
      if (machine === 0x8664) return 'x86_64'
    }
    return 'unknown'
  } catch {
    // a read failure or truncated header leaves the architecture unknown
    return 'unknown'
  } finally {
    await handle.close()
  }
}

/**
 * Where a new engine file goes when the installation has none at that path yet: under the *existing*
 * spelling of its parent directory where there is one (a traditional `BASEQ2` install must not gain
 * a second, lowercase `baseq2` the inspector never looks at), under the canonical one otherwise.
 */
export async function plannedDestination(root: string, relative: string): Promise<string> {
  const segments = relative.split(/[\\/]+/).filter(Boolean)
  const name = segments.pop()
  if (name === undefined) return root
  if (segments.length === 0) return join(root, name)
  const parent = await resolveRelaxed(root, segments.join('/'))
  return parent ? join(parent, name) : join(root, ...segments, name)
}

/**
 * `rename`, with a copy+delete fallback for the one case `rename` cannot serve: a `baseq2` that is a
 * junction or symlink onto another volume (legal, and something a user with a small SSD does on
 * purpose) makes the move into `<root>/.q2launcher-engine-backup/` a cross-device one, which
 * `rename` refuses with `EXDEV`. The fallback keeps the same before/after states - the file is at
 * the destination and gone from the source - at the cost of not being atomic.
 */
export async function moveFile(from: string, to: string): Promise<void> {
  try {
    await rename(from, to)
  } catch (error) {
    if ((error as NodeJS.ErrnoException | null)?.code !== 'EXDEV') throw error
    await cp(from, to, { dereference: true })
    await rm(from, { force: true, maxRetries: 3, retryDelay: 50 })
  }
}

/** Best-effort: a directory that cannot be removed must not also fail (or un-fail) the caller. */
export async function removeDir(dir: string, log?: { warn(message: string): void }): Promise<void> {
  try {
    await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })
  } catch (error) {
    log?.warn(`the directory ${dir} could not be removed: ${String(error)}`)
  }
}

/** Streams `path` once; the size is the bytes actually hashed, not a separate stat. */
export async function hashFile(path: string): Promise<{ sha256: string; sizeBytes: number }> {
  const hash = createHash('sha256')
  let sizeBytes = 0
  await pipeline(createReadStream(path), async (source) => {
    for await (const chunk of source as AsyncIterable<Buffer>) {
      sizeBytes += chunk.length
      hash.update(chunk)
    }
  })
  return { sha256: hash.digest('hex'), sizeBytes }
}

/**
 * Every non-directory entry under `dir`, depth-first, with `rel` always forward-slashed. `isFile`
 * is false for symlinks and special files so a caller can refuse them. Read errors propagate; a
 * caller that tolerates a missing directory catches them itself.
 */
export async function listFilesRecursive(
  dir: string,
  prefix = '',
): Promise<{ rel: string; abs: string; isFile: boolean }[]> {
  const out: { rel: string; abs: string; isFile: boolean }[] = []
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const abs = join(dir, entry.name)
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name
    if (entry.isDirectory()) out.push(...(await listFilesRecursive(abs, rel)))
    else out.push({ rel, abs, isFile: entry.isFile() })
  }
  return out
}
