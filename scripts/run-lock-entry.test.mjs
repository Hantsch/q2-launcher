import { spawn } from 'node:child_process'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { describe, expect, it } from 'vitest'
import { makeTempDirSync, removeTempDir } from '../src/test-support/temp-dir.ts'
import { acquireRunLock } from './lib/run-lock.mjs'
import { REPO_ROOT } from './lib/paths.mjs'

const WAITING = 'run lock: waiting for'

// Resolves with the first output line that says the run is queued behind the held lock, then kills
// it; it is still only waiting, so it has spawned nothing.
async function waitsForLock(args, lockDir) {
  const env = { ...process.env, Q2L_RUN_LOCK_DIR: lockDir }
  delete env.Q2L_RUN_LOCK_HELD
  const child = spawn(process.execPath, args, { cwd: REPO_ROOT, env })
  const seen = []
  const line = new Promise((resolve, reject) => {
    for (const stream of [child.stdout, child.stderr]) {
      createInterface({ input: stream }).on('line', (text) => {
        seen.push(text)
        if (text.startsWith(WAITING)) resolve(text)
      })
    }
    child.once('exit', () =>
      reject(new Error(`${args.join(' ')} exited early:\n${seen.join('\n')}`)),
    )
  })
  const exited = new Promise((resolve) => child.once('exit', resolve))
  try {
    return await line
  } finally {
    child.kill('SIGKILL')
    await exited
  }
}

describe('heavy run entry points', () => {
  it('each heavy run waits for the machine-wide lock', async () => {
    const root = makeTempDirSync('q2l-run-lock-entry-')
    const dir = join(root, 'run.lock')
    const env = { ...process.env }
    delete env.Q2L_RUN_LOCK_HELD
    const holder = await acquireRunLock({ command: 'holder', dir, env, log: () => {} })
    try {
      const runs = [
        ['scripts/flows-all.mjs', 'about-release-notes'],
        ['scripts/verify-release.mjs'],
        ['scripts/verify-linux.mjs'],
      ]
      for (const args of runs) {
        expect(await waitsForLock(args, dir)).toContain(`${WAITING} holder `)
      }
    } finally {
      holder.release()
      await removeTempDir(root)
    }
  }, 60_000)
})
