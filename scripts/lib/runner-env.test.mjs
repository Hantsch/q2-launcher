import { spawnSync } from 'node:child_process'
import { realpathSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, describe, expect, test } from 'vitest'
import { makeTempDirSync, removeTempDir } from '../../src/test-support/temp-dir.ts'
import { runnerEnv } from './runner-env.mjs'

const PROBE = join(dirname(fileURLToPath(import.meta.url)), 'temp-probe.mjs')
const scratch = makeTempDirSync('runner-env-')
afterAll(() => removeTempDir(scratch))

const probe = (env) =>
  JSON.parse(
    spawnSync(process.execPath, [PROBE], { env: { ...process.env, ...env }, encoding: 'utf-8' })
      .stdout,
  ).canonical

describe('runnerEnv', () => {
  // On Linux the runner's TEMP is canonical, so runnerEnv sets none.
  test.skipIf(process.platform !== 'win32')(
    'a step under runnerEnv sees a TEMP that is not its own realpath',
    () => {
      const env = runnerEnv(scratch)
      expect(probe(env)).toBe(false)
      const real = realpathSync.native(env.TEMP)
      expect(probe({ TEMP: real, TMP: real })).toBe(true)
    },
  )

  test.skipIf(process.platform === 'win32')('sets only the CI flags and TZ off Windows', () => {
    expect(runnerEnv(scratch)).toEqual({ CI: 'true', GITHUB_ACTIONS: 'true', TZ: 'UTC' })
  })
})
