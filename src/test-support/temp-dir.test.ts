import { existsSync, mkdtempSync, realpathSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { installTempDir, makeTempDir, makeTempDirSync, removeTempDir } from './temp-dir'

describe('installTempDir gives each test a fresh dir and removes it afterwards', () => {
  const dir = installTempDir('q2-launcher-temp-dir-test-')
  const seen: string[] = []

  afterAll(() => {
    expect(seen).toHaveLength(2)
    for (const path of seen) expect(existsSync(path)).toBe(false)
  })

  it('first test sees an existing dir', () => {
    expect(existsSync(dir())).toBe(true)
    seen.push(dir())
  })

  it('second test sees a different existing dir', () => {
    expect(existsSync(dir())).toBe(true)
    expect(seen).not.toContain(dir())
    seen.push(dir())
  })
})

describe('temp dirs when TEMP is a junction', () => {
  const vars = ['TEMP', 'TMP', 'TMPDIR'] as const
  const saved: Record<string, string | undefined> = {}
  let real = ''
  let link = ''

  beforeAll(() => {
    real = realpathSync.native(mkdtempSync(join(tmpdir(), 'q2-launcher-junction-real-')))
    link = join(real, '..', `${real.split(/[\\/]/).pop()}-link`)
    symlinkSync(real, link, 'junction')
    for (const name of vars) {
      saved[name] = process.env[name]
      process.env[name] = link
    }
  })

  afterAll(() => {
    for (const name of vars) {
      if (saved[name] === undefined) delete process.env[name]
      else process.env[name] = saved[name]
    }
    rmSync(link, { force: true })
    rmSync(real, { recursive: true, force: true })
  })

  const viaInstall = installTempDir('q2-launcher-junction-install-')

  it('every dir the kit makes is its own realpath when TEMP is a junction', async () => {
    const made = await makeTempDir('q2-launcher-junction-async-')
    const madeSync = makeTempDirSync('q2-launcher-junction-sync-')
    try {
      for (const dir of [viaInstall(), made, madeSync]) {
        expect(dir).toBe(realpathSync.native(dir))
        expect(dir.startsWith(link)).toBe(false)
      }
    } finally {
      await removeTempDir(made)
      await removeTempDir(madeSync)
    }
  })
})
