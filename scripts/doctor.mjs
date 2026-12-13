// `npm run doctor` - names every host prerequisite and changes nothing: no download, no cache
// touch, no write. (story 388)
import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defaultCacheDir, engineInputKey, lookupEngine } from './engine/engine-cache.mjs'
import {
  DEFAULT_LOCK,
  REPO_ROOT,
  engineDataCached,
  readLock,
  resolveCacheDir,
} from './engine/data.mjs'
import { parseArgs } from './engine/lib.mjs'
import { diagnose } from './lib/doctor.mjs'
import { nodeParity, readPinnedNode } from './lib/node-parity.mjs'

const DOCKER_TIMEOUT_MS = 15000

export function probeNode(root = REPO_ROOT) {
  const pinned = readPinnedNode(root)
  const actual = process.versions.node
  const { ok } = nodeParity(pinned, actual, { exact: true, electron: process.versions.electron })
  return { ok, pinned, detail: `running ${actual}, pinned ${pinned}` }
}

export function probeDocker(spawn = spawnSync) {
  const result = spawn('docker', ['info'], { timeout: DOCKER_TIMEOUT_MS, stdio: 'ignore' })
  const ok = !result.error && result.status === 0
  return { ok, detail: ok ? 'reachable' : 'unreachable' }
}

export function probeData() {
  const cacheDir = resolveCacheDir()
  try {
    const lockPath = process.env.Q2L_ENGINE_DATA_LOCK
      ? resolve(REPO_ROOT, process.env.Q2L_ENGINE_DATA_LOCK)
      : DEFAULT_LOCK
    return { ok: engineDataCached(readLock(lockPath), cacheDir), detail: cacheDir }
  } catch {
    return { ok: false, detail: cacheDir }
  }
}

export function probeEngine() {
  const key = engineInputKey(REPO_ROOT, parseArgs([]).opt)
  const ok = lookupEngine(defaultCacheDir(), key, { touch: false }) !== null
  return { ok, detail: `key ${key.slice(0, 12)}` }
}

export function runDoctor({ probes = {} } = {}) {
  const run = {
    node: probeNode,
    docker: probeDocker,
    data: probeData,
    engine: probeEngine,
    ...probes,
  }
  return diagnose({
    node: run.node(),
    docker: run.docker(),
    data: run.data(),
    engine: run.engine(),
  })
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { lines, exitCode } = runDoctor()
  for (const text of lines) console.log(text)
  process.exitCode = exitCode
}
