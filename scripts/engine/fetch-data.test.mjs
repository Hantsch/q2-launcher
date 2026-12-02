import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, test } from 'vitest'
import { REPO_ROOT } from './data.mjs'

let work
beforeEach(() => {
  work = mkdtempSync(join(tmpdir(), 'engine-fetch-data-'))
})
afterEach(() => rmSync(work, { recursive: true, force: true }))

describe('engine:data fetch script', () => {
  test('a failing fetch exits 1 and leaves no .tmp behind', () => {
    const cacheDir = join(work, 'cache')
    const lockPath = join(work, 'lock.json')
    writeFileSync(
      lockPath,
      JSON.stringify({
        archive: {
          url: 'http://127.0.0.1:1/archive',
          mirrors: [],
          sizeBytes: 1,
          sha256: '0'.repeat(64),
          fileName: 'fixture.7z',
        },
        pak0: { path: 'baseq2/pak0.pak', sha256: '1'.repeat(64) },
      }),
    )
    const result = spawnSync(
      process.execPath,
      [join(REPO_ROOT, 'scripts', 'engine', 'fetch-data.mjs')],
      {
        cwd: REPO_ROOT,
        encoding: 'utf8',
        env: { ...process.env, Q2L_ENGINE_DATA: cacheDir, Q2L_ENGINE_DATA_LOCK: lockPath },
      },
    )
    expect(result.status).toBe(1)
    expect(existsSync(join(cacheDir, '.tmp'))).toBe(false)
  })
})
