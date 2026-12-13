// Content-addressed cache of built engines: the key hashes every input of the engine build, so an
// unchanged engine is restored instead of rebuilt. Entries hold the artefacts, their SOURCE.txt,
// the licence text and the upstream .git the source tarball is exported from. (story 351)
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  utimesSync,
} from 'node:fs'
import { homedir } from 'node:os'
import { join, relative, sep } from 'node:path'
import { ARTEFACTS, parseSourceInfo, sha256 } from './source-info.mjs'

export const ENGINE_INPUTS = [
  'engine/UPSTREAM',
  'engine/patches',
  'engine/docker',
  'engine/cross',
  'scripts/engine/build.mjs',
  'scripts/engine/lib.mjs',
  'scripts/engine/source-info.mjs',
  'scripts/engine/engine-cache.mjs',
]
const REQUIRED = ['engine/UPSTREAM', 'engine/docker/Dockerfile', 'engine/docker/build.sh']
const ENTRY_FILES = [...ARTEFACTS, 'SOURCE.txt', 'COPYING']
const TMP_GRACE_MS = 60 * 60 * 1000

function walk(path) {
  if (!statSync(path).isDirectory()) return [path]
  return readdirSync(path)
    .sort()
    .flatMap((name) => walk(join(path, name)))
}

export function engineInputKey(root, opt) {
  for (const rel of REQUIRED) {
    if (!existsSync(join(root, rel))) throw new Error(`engine input missing: ${rel}`)
  }
  const lines = ENGINE_INPUTS.map((rel) => join(root, rel))
    .filter((p) => existsSync(p))
    .flatMap(walk)
    .map((file) => {
      const rel = relative(root, file).split(sep).join('/')
      return `${rel} ${sha256(readFileSync(file))}`
    })
    .sort()
  lines.push(`opt:${opt}`)
  return sha256(lines.join('\n'))
}

export function defaultCacheDir(env = process.env, platform = process.platform) {
  if (env.Q2L_ENGINE_CACHE) return env.Q2L_ENGINE_CACHE
  if (platform === 'win32') return join(env.LOCALAPPDATA, 'q2-launcher/engine-cache')
  return join(env.XDG_CACHE_HOME || join(homedir(), '.cache'), 'q2-launcher/engine-cache')
}

export function storeEngine(cacheDir, key, { artefactDir, licenceFile, upstreamGitDir }) {
  const tmp = join(cacheDir, `${key}.tmp-${process.pid}`)
  rmSync(tmp, { recursive: true, force: true })
  mkdirSync(tmp, { recursive: true })
  for (const f of [...ARTEFACTS, 'SOURCE.txt']) cpSync(join(artefactDir, f), join(tmp, f))
  cpSync(licenceFile, join(tmp, 'COPYING'))
  cpSync(upstreamGitDir, join(tmp, 'src.git'), { recursive: true })
  const entry = join(cacheDir, key)
  rmSync(entry, { recursive: true, force: true })
  renameSync(tmp, entry)
  return entry
}

/** `touch: false` is a pure read: the entry's mtime orders pruning, so a probe must not renew it. */
export function lookupEngine(cacheDir, key, { touch = true } = {}) {
  const entry = join(cacheDir, key)
  if (!ENTRY_FILES.every((f) => existsSync(join(entry, f))) || !existsSync(join(entry, 'src.git')))
    return null
  const { artefacts } = parseSourceInfo(readFileSync(join(entry, 'SOURCE.txt'), 'utf8'))
  if (!ARTEFACTS.every((f) => artefacts[f] === sha256(readFileSync(join(entry, f))))) return null
  if (touch) {
    const now = new Date()
    utimesSync(entry, now, now)
  }
  return entry
}

export function restoreEngine(entry, root) {
  const engineDir = join(root, 'resources/engine')
  mkdirSync(engineDir, { recursive: true })
  for (const f of [...ARTEFACTS, 'SOURCE.txt']) cpSync(join(entry, f), join(engineDir, f))
  const licence = join(root, 'resources/licenses/q2pro/COPYING')
  mkdirSync(join(licence, '..'), { recursive: true })
  cpSync(join(entry, 'COPYING'), licence)
  const git = join(root, '.engine-build/src/.git')
  rmSync(git, { recursive: true, force: true })
  mkdirSync(join(git, '..'), { recursive: true })
  cpSync(join(entry, 'src.git'), git, { recursive: true })
}

export function pruneEngineCache(cacheDir, keep = 3, now = Date.now()) {
  if (!existsSync(cacheDir)) return
  const dirs = readdirSync(cacheDir, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => ({ name: e.name, path: join(cacheDir, e.name) }))
    .map((d) => ({ ...d, mtime: statSync(d.path).mtimeMs }))
  const tmpOwn = `.tmp-${process.pid}`
  const entries = []
  for (const d of dirs) {
    if (!d.name.includes('.tmp-')) entries.push(d)
    else if (d.name.endsWith(tmpOwn) || now - d.mtime > TMP_GRACE_MS)
      rmSync(d.path, { recursive: true, force: true })
  }
  entries
    .sort((a, b) => b.mtime - a.mtime)
    .slice(keep)
    .forEach((d) => rmSync(d.path, { recursive: true, force: true }))
}
