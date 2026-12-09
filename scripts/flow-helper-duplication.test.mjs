import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  comparePollLoops,
  findDuplicatedHelpers,
  findPollLoops,
} from './lib/flow-helper-duplication.mjs'

const scriptsDir = dirname(fileURLToPath(import.meta.url))
const flowsDir = join(scriptsDir, 'flows')
const pollAllowlist = JSON.parse(readFileSync(join(scriptsDir, 'flow-poll-allowlist.json'), 'utf8'))

const readFlows = () =>
  Object.fromEntries(
    readdirSync(flowsDir)
      .filter((f) => f.endsWith('.mjs'))
      .map((f) => [f, readFileSync(join(flowsDir, f), 'utf8')]),
  )

describe('flow helper duplication', () => {
  it('no helper is declared in more than three flow files', () => {
    expect(findDuplicatedHelpers(readFlows())).toEqual([])
  })

  it('the guard catches a fourth copy', () => {
    const src =
      'export default async () => {}\nasync function pause(ms) {\n  await new Promise((r) => setTimeout(r, ms))\n}\n'
    const four = Object.fromEntries(['a', 'b', 'c', 'd'].map((n) => [`${n}.mjs`, src]))
    expect(findDuplicatedHelpers(four).length).toBeGreaterThan(0)
    delete four['d.mjs']
    expect(findDuplicatedHelpers(four)).toEqual([])
  })

  it('the guard catches four identical bodies under different names', () => {
    const fn = Object.fromEntries(
      [0, 1, 2, 3].map((i) => [
        `f${i}.mjs`,
        `export default async () => {}
async function p${i}(ms) {
  await new Promise((r) => setTimeout(r, ms))
}
`,
      ]),
    )
    expect(findDuplicatedHelpers(fn).length).toBeGreaterThan(0)
    const arrow = Object.fromEntries(
      [0, 1, 2, 3].map((i) => [
        `g${i}.mjs`,
        `const q${i} = async (ms) => {
  await ms
}
`,
      ]),
    )
    expect(findDuplicatedHelpers(arrow).length).toBeGreaterThan(0)
  })

  it('no flow adds a hand-rolled poll loop beyond the allowlist', () => {
    expect(comparePollLoops(findPollLoops(readFlows()), pollAllowlist)).toEqual([])
  })

  it('the guard flags a renamed while poll loop', () => {
    const src = `export default async () => {}
async function waitForSeqs(done) {
  const deadline = Date.now() + TIMEOUT_MS
  while (!(await done())) {
    if (Date.now() >= deadline) throw new Error('x')
    await sleep(50)
  }
}
`
    const loops = findPollLoops({ 'new-flow.mjs': src })
    expect(loops).toEqual([{ file: 'new-flow.mjs', line: 4 }])
    const problems = comparePollLoops(loops, {})
    expect(problems).toHaveLength(1)
    expect(problems[0]).toContain('new-flow.mjs:4')
    expect(problems[0]).toContain('pollUntil')
  })

  it('the guard flags a for (;;) and an inline poll loop', () => {
    const src = `const settle = async (read) => {
  const deadline = Date.now() + TIMEOUT_MS
  for (;;) {
    if (await read()) return
    if (Date.now() >= deadline) throw new Error('x')
    await sleep(50)
  }
}
export default async ({ page }) => {
  const by = Date.now() + TIMEOUT_MS
  while (
    !(await page.isVisible('#x')) &&
    by > Date.now()
  ) {
    await sleep(50)
  }
  do {
    await sleep(50)
  } while (!(await page.isVisible('#y')) && Date.now() < by)
  for (const x of xs) {
    if (Date.now() > by) throw new Error(x)
    await sleep(50)
  }
}
`
    expect(findPollLoops({ 'seeded.mjs': src })).toEqual([
      { file: 'seeded.mjs', line: 3 },
      { file: 'seeded.mjs', line: 11 },
      { file: 'seeded.mjs', line: 17 },
    ])
  })

  it('the guard flags a for loop whose init clause calls a function', () => {
    const src = `export default async () => {
  for (const end = Date.now() + TIMEOUT_MS; Date.now() < end; ) {
    await sleep(50)
  }
  for (const x of items(a)) {
    if (Date.now() > by) throw new Error(x)
  }
}
`
    expect(findPollLoops({ 'seeded.mjs': src })).toEqual([{ file: 'seeded.mjs', line: 2 }])
  })

  it('a file that drops a poll loop must lower its entry', () => {
    const file = 'seeded.mjs'
    const n = 3
    const loops = Array.from({ length: n - 1 }, (_, i) => ({ file, line: i + 1 }))
    expect(comparePollLoops(loops, { [file]: n })).toEqual([
      `${file} allows ${n} hand-rolled poll loop(s) but has ${n - 1}: lower its entry in scripts/flow-poll-allowlist.json`,
    ])
  })
})
