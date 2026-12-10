// A machine-wide lock that lets only one long run (full flows, release verification) use the
// machine at a time; a second run waits for it instead of fighting it for the GPU, ports and app
// data (story 350).
import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { hostname, tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { Worker } from 'node:worker_threads'

const OWNER_FILE = 'owner.json'
const WAIT_LOG_EVERY_MS = 60_000
const OWNER_GRACE_MS = 2_000
const RM_OPTIONS = { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }

// Slot 0 is the stop flag, slot 1 is set while the worker is between reading and writing
// owner.json - release waits for it to clear, so no beat can land after the lock dir is removed.
// The worker blocks in Atomics.wait instead of a timer, so it beats on its own thread however long
// the main thread is stuck in spawnSync.
const HEARTBEAT_SOURCE = `
const { workerData } = require('node:worker_threads')
const { readFileSync, renameSync, writeFileSync } = require('node:fs')
const { file, token, heartbeatMs, state } = workerData
const flags = new Int32Array(state)
let ours = true
while (ours && Atomics.wait(flags, 0, 0, heartbeatMs) === 'timed-out') {
  Atomics.store(flags, 1, 1)
  if (Atomics.load(flags, 0) === 0) {
    let owner = null
    try {
      owner = JSON.parse(readFileSync(file, 'utf8'))
    } catch {}
    if (owner && owner.token !== token) ours = false
    else if (owner) {
      try {
        const tmp = file + '.' + token + '.tmp'
        writeFileSync(tmp, JSON.stringify({ ...owner, heartbeatAt: Date.now() }))
        renameSync(tmp, file)
      } catch {}
    }
  }
  Atomics.store(flags, 1, 0)
  Atomics.notify(flags, 1)
}
`

function msFrom(value, fallback) {
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback
}

// Rename-into-place so a reader never sees a half-written owner.json.
function writeOwner(dir, owner) {
  const file = join(dir, OWNER_FILE)
  const tmp = `${file}.${owner.token}.tmp`
  writeFileSync(tmp, JSON.stringify(owner))
  renameSync(tmp, file)
}

/**
 * The lock's owner; `{ heartbeatAt }` from the dir's mtime when owner.json is unreadable, `null`
 * when there is no lock.
 */
function readOwner(dir) {
  let stat
  try {
    stat = statSync(dir)
  } catch {
    return null
  }
  try {
    const owner = JSON.parse(readFileSync(join(dir, OWNER_FILE), 'utf8'))
    if (typeof owner?.heartbeatAt === 'number') return owner
  } catch {
    // Not written yet, or its holder died before writing it: the dir's age stands in.
  }
  return { heartbeatAt: stat.mtimeMs, unreadable: true }
}

function isStale(owner, staleMs) {
  return Date.now() - owner.heartbeatAt > staleMs
}

function tryClaim(dir) {
  try {
    mkdirSync(dir)
    return true
  } catch (error) {
    if (error.code === 'EEXIST') return false
    // Windows refuses a mkdir while the previous holder's rmdir is still pending.
    if (process.platform === 'win32' && error.code === 'EPERM') return false
    throw error
  }
}

/**
 * Takes a stale lock out of the way. Only one rename of `dir` succeeds, but a waiter that read the
 * same stale owner may rename `dir` after another waiter already re-created it; the renamed dir is
 * therefore checked to still be the stale owner it judged, and put back when it is not.
 */
function clearStale(dir, observed, staleMs, aside) {
  try {
    renameSync(dir, aside)
  } catch {
    return
  }
  const moved = readOwner(aside)
  if (moved && moved.token === observed.token && isStale(moved, staleMs)) {
    rmSync(aside, RM_OPTIONS)
    return
  }
  try {
    renameSync(aside, dir)
  } catch {
    rmSync(aside, RM_OPTIONS)
  }
}

function clock(ms) {
  return typeof ms === 'number' ? new Date(ms).toTimeString().slice(0, 8) : 'unknown'
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * Waits until this machine's run lock is free, takes it and keeps it alive with a heartbeat.
 * A lock whose heartbeat is older than `staleMs` is taken over - never judged by its pid, which a
 * blocked holder keeps alive and a reused pid fakes. Inside a holder (`Q2L_RUN_LOCK_HELD=1`) it is
 * a no-op, so nested runs do not wait for their own parent.
 */
export async function acquireRunLock({
  command,
  env = process.env,
  dir = env.Q2L_RUN_LOCK_DIR ?? join(tmpdir(), 'q2-launcher-run.lock'),
  heartbeatMs = msFrom(env.Q2L_RUN_LOCK_HEARTBEAT_MS, 5_000),
  staleMs = msFrom(env.Q2L_RUN_LOCK_STALE_MS, 60_000),
  pollMs = 1_000,
  log = console.log,
}) {
  if (env.Q2L_RUN_LOCK_HELD === '1') return { release() {} }

  const token = randomUUID()
  const waitStart = Date.now()
  let lastWaitLog = null
  let asideCount = 0
  let unreadableSince = null
  mkdirSync(dirname(dir), { recursive: true })

  while (!tryClaim(dir)) {
    const owner = readOwner(dir)
    if (owner === null) {
      unreadableSince = null
      await sleep(Math.min(pollMs, 50))
      continue
    }
    if (!owner.unreadable) unreadableSince = null
    else unreadableSince ??= Date.now()
    if (isStale(owner, staleMs)) {
      clearStale(dir, owner, staleMs, `${dir}.stale-${token}-${asideCount++}`)
      continue
    }
    // A claim is two steps (mkdir, then owner.json): an unreadable owner is a winner mid-claim.
    if (owner.unreadable && Date.now() - unreadableSince < OWNER_GRACE_MS) {
      await sleep(Math.min(pollMs, 50))
      continue
    }
    if (lastWaitLog === null || Date.now() - lastWaitLog >= WAIT_LOG_EVERY_MS) {
      log(
        `run lock: waiting for ${owner.command ?? 'unknown'} (pid ${owner.pid ?? 'unknown'}, ` +
          `started ${clock(owner.startedAt)}) - ${dir}`,
      )
      lastWaitLog = Date.now()
    }
    await sleep(pollMs)
  }

  const now = Date.now()
  try {
    writeOwner(dir, {
      token,
      command,
      pid: process.pid,
      host: hostname(),
      startedAt: now,
      heartbeatAt: now,
    })
  } catch (error) {
    rmSync(dir, RM_OPTIONS)
    throw error
  }
  if (lastWaitLog !== null) log(`run lock: acquired after ${Math.round((now - waitStart) / 1000)}s`)

  const state = new SharedArrayBuffer(8)
  const flags = new Int32Array(state)
  const worker = new Worker(HEARTBEAT_SOURCE, {
    eval: true,
    // An inherited `--input-type=module` would evaluate the CommonJS source as ESM.
    execArgv: [],
    workerData: { file: join(dir, OWNER_FILE), token, heartbeatMs, state },
  })
  worker.unref()

  const heldBefore = process.env.Q2L_RUN_LOCK_HELD
  process.env.Q2L_RUN_LOCK_HELD = '1'

  let released = false
  function release() {
    if (released) return
    released = true
    process.off('exit', release)
    Atomics.store(flags, 0, 1)
    Atomics.notify(flags, 0)
    while (Atomics.load(flags, 1) === 1) Atomics.wait(flags, 1, 1, 50)
    if (readOwner(dir)?.token === token) rmSync(dir, RM_OPTIONS)
    if (heldBefore === undefined) delete process.env.Q2L_RUN_LOCK_HELD
    else process.env.Q2L_RUN_LOCK_HELD = heldBefore
  }
  process.on('exit', release)
  return { release }
}
