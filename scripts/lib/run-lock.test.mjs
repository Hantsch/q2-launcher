import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { makeTempDirSync, removeTempDir } from '../../src/test-support/temp-dir.ts'
import { acquireRunLock } from './run-lock.mjs'

const HEARTBEAT_MS = 100
const STALE_MS = 1_000
const POLL_MS = 50
const MODULE_URL = new URL('./run-lock.mjs', import.meta.url).href

// A run holding the lock. TEST_MODE: `hold` until killed, `stdin` until a line arrives, `block`
// its main thread for TEST_BLOCK_MS. TEST_RELEASED_MARKER is written just before it releases;
// the `acquired` line reports whether TEST_SEEN_MARKER existed when it got the lock.
const CHILD = `
import { existsSync, writeFileSync } from 'node:fs'
const { acquireRunLock } = await import(${JSON.stringify(MODULE_URL)})
const env = process.env
const lock = await acquireRunLock({ command: env.TEST_COMMAND, pollMs: Number(env.TEST_POLL_MS) })
console.log('acquired seen=' + (env.TEST_SEEN_MARKER ? existsSync(env.TEST_SEEN_MARKER) : false))
const finish = () => {
  if (env.TEST_RELEASED_MARKER) writeFileSync(env.TEST_RELEASED_MARKER, '')
  lock.release()
  console.log('released')
}
if (env.TEST_MODE === 'block') {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, Number(env.TEST_BLOCK_MS))
  finish()
} else if (env.TEST_MODE === 'stdin') {
  process.stdin.once('data', () => {
    finish()
    process.stdin.destroy()
  })
} else {
  setInterval(() => {}, 1_000)
}
`

let root
let dir
let children

beforeEach(() => {
  root = makeTempDirSync('q2l-run-lock-')
  dir = join(root, 'run.lock')
  children = []
})

afterEach(async () => {
  for (const { child, exited } of children) {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL')
    await exited
  }
  await removeTempDir(root)
})

function startChild(command, extraEnv = {}) {
  const env = {
    ...process.env,
    Q2L_RUN_LOCK_DIR: dir,
    Q2L_RUN_LOCK_HEARTBEAT_MS: String(HEARTBEAT_MS),
    Q2L_RUN_LOCK_STALE_MS: String(STALE_MS),
    TEST_COMMAND: command,
    TEST_POLL_MS: String(POLL_MS),
    ...extraEnv,
  }
  // verify:release runs this suite while holding the lock; the children must compete for real.
  delete env.Q2L_RUN_LOCK_HELD
  const child = spawn(process.execPath, ['--input-type=module', '-e', CHILD], { env })
  const lines = []
  const waiters = []
  let stderr = ''
  child.stderr.on('data', (chunk) => (stderr += chunk))
  createInterface({ input: child.stdout }).on('line', (line) => {
    lines.push(line)
    for (const waiter of [...waiters]) {
      if (waiter.match(line)) {
        waiters.splice(waiters.indexOf(waiter), 1)
        waiter.resolve(line)
      }
    }
  })
  const exited = new Promise((resolve) => child.once('exit', resolve))
  void exited.then(() => {
    for (const waiter of waiters.splice(0)) {
      waiter.reject(new Error(`${command} exited before the expected line:\n${stderr}`))
    }
  })
  const waitFor = (match) => {
    const seen = lines.find(match)
    if (seen !== undefined) return Promise.resolve(seen)
    return new Promise((resolve, reject) => waiters.push({ match, resolve, reject }))
  }
  const run = { child, lines, exited, waitFor }
  children.push(run)
  return run
}

function seedOwner(owner) {
  mkdirSync(dir)
  writeFileSync(join(dir, 'owner.json'), JSON.stringify(owner))
}

function readOwnerFile() {
  return JSON.parse(readFileSync(join(dir, 'owner.json'), 'utf8'))
}

const quiet = () => {}
const inTest = {
  env: {},
  heartbeatMs: HEARTBEAT_MS,
  staleMs: STALE_MS,
  pollMs: POLL_MS,
  log: quiet,
}

describe('acquireRunLock', () => {
  it('a lock whose heartbeat stopped is taken even though its pid is alive', async () => {
    const long = Date.now() - 10 * STALE_MS
    seedOwner({
      token: 'stopped',
      command: 'old',
      pid: process.pid,
      startedAt: long,
      heartbeatAt: long,
    })

    const lock = await acquireRunLock({ ...inTest, command: 'test', dir })

    expect(readOwnerFile()).toMatchObject({ command: 'test', pid: process.pid })
    expect(readOwnerFile().token).not.toBe('stopped')
    lock.release()
    expect(existsSync(dir)).toBe(false)
  })

  it('a holder killed mid-run frees the lock by itself', async () => {
    const holder = startChild('killed', { TEST_MODE: 'hold' })
    await holder.waitFor((line) => line.startsWith('acquired'))
    holder.child.kill('SIGKILL')
    await holder.exited
    expect(existsSync(dir)).toBe(true)

    const lock = await acquireRunLock({ ...inTest, command: 'next', dir })

    expect(readOwnerFile()).toMatchObject({ command: 'next', pid: process.pid })
    lock.release()
  })

  it('two waiters on one stale lock end with exactly one holder', async () => {
    const long = Date.now() - 10 * STALE_MS
    seedOwner({ token: 'stale', command: 'old', pid: 1, startedAt: long, heartbeatAt: long })
    const isFirstEvent = (line) =>
      line.startsWith('acquired') || line.startsWith('run lock: waiting for')

    const a = startChild('waiter-a', { TEST_MODE: 'stdin' })
    const b = startChild('waiter-b', { TEST_MODE: 'stdin' })
    const firsts = await Promise.all([a.waitFor(isFirstEvent), b.waitFor(isFirstEvent)])

    expect(firsts.filter((line) => line.startsWith('acquired'))).toHaveLength(1)
    const holder = firsts[0].startsWith('acquired') ? 'waiter-a' : 'waiter-b'
    expect(firsts.find((line) => line.startsWith('run lock: waiting for'))).toContain(
      `waiting for ${holder} `,
    )
    expect(readOwnerFile().command).toBe(holder)
  })

  it('a holder blocked in a synchronous call keeps its lock', async () => {
    const released = join(root, 'released')
    const holder = startChild('blocked', {
      TEST_MODE: 'block',
      TEST_BLOCK_MS: String(3 * STALE_MS),
      TEST_RELEASED_MARKER: released,
    })
    await holder.waitFor((line) => line.startsWith('acquired'))

    const lock = await acquireRunLock({ ...inTest, command: 'second', dir })

    expect(existsSync(released)).toBe(true)
    lock.release()
  })

  it('two overlapping runs serialise and the second says it waits', async () => {
    const released = join(root, 'a-released')
    const a = startChild('run-a', { TEST_MODE: 'stdin', TEST_RELEASED_MARKER: released })
    await a.waitFor((line) => line.startsWith('acquired'))
    const b = startChild('run-b', { TEST_MODE: 'stdin', TEST_SEEN_MARKER: released })

    await b.waitFor((line) => line.startsWith('run lock: waiting for run-a '))
    a.child.stdin.write('release\n')
    const acquired = await b.waitFor((line) => line.startsWith('acquired'))

    expect(acquired).toBe('acquired seen=true')
    const waiting = b.lines.findIndex((line) => line.startsWith('run lock: waiting for run-a '))
    const after = b.lines.findIndex((line) => /^run lock: acquired after \d+s$/.test(line))
    expect(waiting).toBeGreaterThanOrEqual(0)
    expect(after).toBeGreaterThan(waiting)
    expect(b.lines.indexOf(acquired)).toBeGreaterThan(after)
    b.child.stdin.write('release\n')
    await Promise.all([a.exited, b.exited])
    expect(existsSync(dir)).toBe(false)
  })

  it('a run inside a lock holder does not take the lock again', async () => {
    const now = Date.now()
    seedOwner({ token: 'parent', command: 'parent', pid: 1, startedAt: now, heartbeatAt: now })

    const lock = await acquireRunLock({
      command: 'nested',
      env: { Q2L_RUN_LOCK_HELD: '1', Q2L_RUN_LOCK_DIR: dir },
      log: quiet,
    })
    lock.release()

    expect(readOwnerFile().token).toBe('parent')
  })
})
