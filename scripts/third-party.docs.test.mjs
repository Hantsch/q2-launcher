import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, test } from 'vitest'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (rel) => readFileSync(join(ROOT, rel), 'utf-8')

describe('third-party dependencies in the system docs', () => {
  test("the export's pinned dependency is listed with its version and licence in the replays system doc", () => {
    const pkg = JSON.parse(read('package.json'))
    const version = pkg.dependencies?.mediabunny ?? pkg.devDependencies?.mediabunny
    // A range would let the documented version drift from the installed one.
    expect(version).toMatch(/^\d+\.\d+\.\d+$/)

    const doc = read('docs/systems/replays-module.md')
    const line = doc.split('\n').find((l) => l.startsWith('- Third-party: `mediabunny`'))
    expect(line).toBeDefined()
    expect(line).toContain(`\`mediabunny\` ${version} `)
    expect(line).toContain('MPL-2.0')
  })
})
