import { spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { makeTempDirSync } from '../src/test-support/temp-dir.ts'
import { findElapsedTime, isGateTestFile } from './lib/elapsed-time-scan.mjs'

const scriptsDir = dirname(fileURLToPath(import.meta.url))
const cli = join(scriptsDir, 'elapsed-time-scan.mjs')

const SEEDED = [
  'const e = performance.now() - t0',
  'expect(Date.now() - start).toBeLessThan(500)',
].join('\n')

const temps = []
function runCli(files) {
  const root = makeTempDirSync('elapsed-scan-')
  temps.push(root)
  for (const [rel, source] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true })
    writeFileSync(join(root, rel), source)
  }
  return spawnSync(process.execPath, [cli, '--root', root], { encoding: 'utf8' })
}

afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('elapsed-time scan', () => {
  it('flags an elapsed comparison in a gate test', () => {
    expect(findElapsedTime({ 'src/x.test.ts': SEEDED })).toEqual([
      { file: 'src/x.test.ts', line: 1 },
      { file: 'src/x.test.ts', line: 2 },
    ])
  })

  it('ignores the same code in a perf test', () => {
    expect(isGateTestFile('src/x.perf.test.ts')).toBe(false)
    expect(isGateTestFile('src/x.test.ts')).toBe(true)
    expect(isGateTestFile('scripts/x.test.mjs')).toBe(false)
    expect(findElapsedTime({ 'src/x.perf.test.ts': SEEDED })).toEqual([])
    expect(runCli({ 'src/x.perf.test.ts': SEEDED }).status).toBe(0)
  })

  it('ignores timestamp fixtures', () => {
    const source = [
      'const a = Date.now() - 8 * 24 * 60',
      'const b = Date.now() - 1000',
      'const c = Date.now() - DAY_MS',
      '// const d = Date.now() - start',
    ].join('\n')
    expect(findElapsedTime({ 'src/x.test.ts': source })).toEqual([])
  })

  it('the CLI fails on a seeded gate test', () => {
    const result = runCli({ 'src/a.test.ts': `\n${SEEDED}\n` })
    expect(result.status).toBe(1)
    expect(result.stdout).toContain('src/a.test.ts:2')
  })

  it('lint runs the elapsed-time scan', () => {
    const pkg = JSON.parse(readFileSync(join(scriptsDir, '..', 'package.json'), 'utf8'))
    expect(pkg.scripts.lint).toContain('node scripts/elapsed-time-scan.mjs')
  })

  it('no gate test in the repo measures elapsed time', () => {
    const result = spawnSync(process.execPath, [cli], { encoding: 'utf8' })
    expect(result.stdout).toBe('')
    expect(result.status).toBe(0)
  })
})
