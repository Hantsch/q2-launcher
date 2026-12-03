import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { installTempDir } from '../../src/test-support/temp-dir.ts'
import MarginReporter from './margin-reporter.mjs'

const testCase = (fullName, duration) => ({ fullName, diagnostic: () => ({ duration }) })
const testModule = (root, name, cases) => ({
  moduleId: join(root, name),
  children: { allTests: () => cases },
})

const tempDir = installTempDir('q2l-margin-')

describe('margin reporter', () => {
  it('a run writes every test over 20 s to the margin list and fails nothing', async () => {
    const root = tempDir()
    const file = join(root, '.test-margin', 'unit.txt')
    const reporter = new MarginReporter({ file })
    reporter.onInit({ config: { root } })
    const modules = [
      testModule(root, 'a.test.ts', [testCase('a fast', 19_999), testCase('a slow', 20_001)]),
      testModule(root, 'b.test.ts', [
        testCase('b slower', 30_000),
        { fullName: 'x', diagnostic: () => undefined },
      ]),
    ]
    await expect(
      Promise.resolve(reporter.onTestRunEnd(modules, [], 'passed')),
    ).resolves.toBeUndefined()
    const [header, ...lines] = readFileSync(file, 'utf8').trim().split('\n')
    expect(header).toMatch(/^\d{4}-\d\d-\d\dT.*  2 tests over 20000 ms  2 files$/)
    expect(lines).toEqual(['30000 ms  b.test.ts › b slower', '20001 ms  a.test.ts › a slow'])
  })

  it('writes an empty list and does not throw when the path is unwritable', () => {
    const root = tempDir()
    const file = join(root, 'unit.txt')
    new MarginReporter({ file }).onTestRunEnd([], [], 'passed')
    expect(readFileSync(file, 'utf8')).toMatch(/ 0 tests over 20000 ms {2}0 files\n$/)
    writeFileSync(join(root, 'blocker'), '')
    const bad = new MarginReporter({ file: join(root, 'blocker', 'sub', 'unit.txt') })
    expect(() => bad.onTestRunEnd([], [], 'passed')).not.toThrow()
  })
})
