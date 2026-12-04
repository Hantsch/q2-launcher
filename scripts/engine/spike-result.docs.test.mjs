import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, test } from 'vitest'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const normalise = (text) => text.replace(/\r\n/g, '\n')
const result = normalise(readFileSync(join(ROOT, 'spikes/281-engine-build/RESULT.md'), 'utf-8'))

const patchLines = () => {
  const dir = join(ROOT, 'engine/patches')
  return readdirSync(dir)
    .filter((name) => name.endsWith('.patch'))
    .map((name) => normalise(readFileSync(join(dir, name), 'utf-8')))
    .join('')
    .split('\n')
    .filter((_, i, all) => i < all.length - 1 || all[i] !== '').length
}

describe('the engine build spike result', () => {
  test('the spike result states the -O2 verdict', () => {
    expect(result).toMatch(/-O2 verdict:\*\*\s*(builds and validates|does not validate)/)
  })

  test("the spike result's patch size matches the series and covers every level", () => {
    expect(result).toContain(`**MashedD patch series:** ${patchLines()} lines`)
    for (const level of ['O0', 'O1', 'O2']) {
      expect(result).toMatch(new RegExp(String.raw`\|\s*${level}\s*\|\s*\d+\s*\|\s*\d+\s*\|`))
    }
  })
})

describe('the MVD2 spike result', () => {
  const dir = join(ROOT, 'spikes/311-mvd2-wasm')
  const mvd = normalise(readFileSync(join(dir, 'RESULT.md'), 'utf-8'))
  const section = (title) => mvd.split(`## ${title}`)[1]?.split(/\n## /)[0] ?? ''

  test('every answer of the MVD2 spike cites a measurement that exists', () => {
    const cited = [...mvd.matchAll(/`(results\/[\w.-]+)`/g)].map((m) => m[1])
    expect(cited.length).toBeGreaterThan(0)
    for (const path of cited) expect(existsSync(join(dir, path)), path).toBe(true)
    for (const title of ['Seek', 'Pause', 'POV']) expect(section(title)).toMatch(/`results\//)
    expect(section('Determinism')).toContain('`results/report.json`')
  })

  test('the MVD2 determinism verdict matches its two hash lists', () => {
    const report = JSON.parse(readFileSync(join(dir, 'results/report.json'), 'utf-8'))
    const [a, b] = report.runs
    const same = a.length === b.length && a.every((hash, i) => hash === b[i])
    expect(report.equal).toBe(same)
    expect(mvd).toMatch(new RegExp(`^Determinism verdict: ${same ? 'equal' : 'not equal'}$`, 'm'))
  })

  test('the MVD2 spike result names its patches, state changes and estimate', () => {
    const patches = readdirSync(join(dir, 'patches')).filter((name) => name.endsWith('.patch'))
    expect(patches.length).toBeGreaterThan(0)
    for (const name of patches) expect(mvd, name).toMatch(new RegExp(`${name}\\W[^\\n]*\\d+ lines`))
    expect(mvd).toContain('q2l_state_t')
    expect(mvd).toMatch(/\d+ story points/)
  })

  test('the MVD2 spike result ends in Go or No-Go', () => {
    expect(mvd).toMatch(/^(Go|No-Go)\b.{20,}/m)
  })
})

describe('the engine build documentation', () => {
  test("the concept names the build's default optimisation level", async () => {
    const { parseArgs } = await import('./lib.mjs')
    const concept = normalise(
      readFileSync(join(ROOT, 'docs/concepts/integrated-demo-player.md'), 'utf-8'),
    )
    const section = concept.split('### 8.1')[1]?.split(/\n###? /)[0] ?? ''
    expect(section).toContain(`-${parseArgs([]).opt}`)
  })

  test('every engine budget names its origin', () => {
    const budgets = JSON.parse(readFileSync(join(ROOT, 'engine/budgets.json'), 'utf-8'))
    const leaves = [
      ...Object.entries(budgets.size),
      ...Object.entries(budgets.time),
      ['reference', budgets.reference],
    ]
    expect(leaves.length).toBeGreaterThan(1)
    for (const [name, leaf] of leaves) {
      expect(typeof leaf.origin, name).toBe('string')
      expect(leaf.origin.trim(), name).not.toBe('')
    }
    for (const key of ['cpu', 'gpu', 'step1080pMs']) expect(budgets.reference).toHaveProperty(key)
  })
})
