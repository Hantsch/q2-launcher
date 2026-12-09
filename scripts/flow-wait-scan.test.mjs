import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { FLOW_WAIT_BUDGET_MS } from './lib/flow-wait-budget.mjs'
import { compareToAllowlist, findWaitViolations } from './lib/flow-wait-scan.mjs'

const scriptsDir = dirname(fileURLToPath(import.meta.url))
const allowlist = JSON.parse(readFileSync(join(scriptsDir, 'flow-wait-allowlist.json'), 'utf8'))

/** Every flow and flow library, keyed by its path relative to scripts/ with forward slashes. */
function readFlowSources() {
  const files = {}
  for (const dir of ['flows', 'lib']) {
    for (const entry of readdirSync(join(scriptsDir, dir), { recursive: true })) {
      const rel = `${dir}/${entry.replaceAll('\\', '/')}`
      if (rel.endsWith('.mjs') && !rel.endsWith('.test.mjs')) {
        files[rel] = readFileSync(join(scriptsDir, rel), 'utf8')
      }
    }
  }
  return files
}

const scan = (source) => findWaitViolations({ 'flows/seeded.mjs': source }, FLOW_WAIT_BUDGET_MS)
const kinds = (source) => scan(source).map((v) => `${v.kind}:${v.line}`)

const POLL_SLEEP = [
  'while (Date.now() < deadline) {',
  '  if (await ready()) break',
  '  await sleep(100)',
  '  }',
].join('\n')
const NOT_WAITS = [
  POLL_SLEEP,
  'const fixture = { timeoutMs: 500 }',
  'await row.waitFor({ timeout: 15_000 })',
].join('\n')

describe('flow wait scan', () => {
  it('flows and flow libraries match the wait allowlist', () => {
    const violations = findWaitViolations(readFlowSources(), FLOW_WAIT_BUDGET_MS)
    expect(compareToAllowlist(violations, allowlist)).toEqual([])
  })

  it('a flow wait above the allowlist turns the scan red', () => {
    const violations = [
      { file: 'flows/a.mjs', kind: 'sleep', line: 4 },
      { file: 'flows/a.mjs', kind: 'sleep', line: 9 },
      { file: 'flows/b.mjs', kind: 'elapsed', line: 2 },
    ]
    const problems = compareToAllowlist(violations, { 'flows/a.mjs': { sleep: 1 } })
    expect(problems).toHaveLength(2)
    expect(problems[0]).toContain('flows/a.mjs:4, flows/a.mjs:9')
    expect(problems[1]).toContain('flows/b.mjs:2')
  })

  it('an allowlist entry above the actual count must be lowered', () => {
    const violations = [{ file: 'flows/a.mjs', kind: 'literal', line: 3 }]
    const problems = compareToAllowlist(violations, {
      'flows/a.mjs': { literal: 2 },
      'flows/gone.mjs': { sleep: 1 },
    })
    expect(problems).toHaveLength(2)
    expect(problems.join('\n')).toMatch(/flows\/a\.mjs allows 2 literal/)
    expect(problems.join('\n')).toMatch(/flows\/gone\.mjs allows 1 sleep/)
    expect(compareToAllowlist(violations, { 'flows/a.mjs': { literal: 1 } })).toEqual([])
  })

  it('a seeded wait literal below the budget is reported', () => {
    expect(kinds('await row.waitFor({ timeout: 8_000 })')).toEqual(['literal:1'])
    expect(kinds('const CLICK_TIMEOUT_MS = 8000')).toEqual(['literal:1'])
    expect(kinds('async function poll(fn, timeoutMs = 5_000) {}')).toEqual(['literal:1'])
    expect(kinds('const deadline = Date.now() + 3_000')).toEqual(['literal:1'])
    expect(scan(NOT_WAITS)).toEqual([])
  })

  it('a seeded sleep before an assertion is reported', () => {
    const source = [
      'await page.click("#go")',
      'await page.waitForTimeout(300)',
      '',
      '// the dialog has settled',
      'const open = await dialog.isVisible()',
      'if (!open) fail("dialog closed")',
    ].join('\n')
    expect(kinds(source)).toEqual(['sleep:2'])
    expect(kinds('await sleep(500)\nexpect(await read()).toBe(1)')).toEqual(['sleep:1'])
    expect(scan(NOT_WAITS)).toEqual([])
  })

  it('a seeded elapsed-time assertion is reported', () => {
    expect(kinds('if (Date.now() - started > 300) fail("slow")')).toEqual(['elapsed:1'])
    const multiLine = [
      'const took = Date.now() - clickedAt',
      'step(`took ${took} ms`)',
      '',
      'if (500 <= took) throw new Error("slow")',
    ].join('\n')
    expect(kinds(multiLine)).toEqual(['elapsed:4'])
    expect(kinds('const took = Date.now() - t\nlog(`took ${took} ms`)')).toEqual([])
    expect(scan(NOT_WAITS)).toEqual([])
  })

  it('a new violation in an allowlisted file turns the scan red', () => {
    const [file, counts] = Object.entries(allowlist)[0]
    const files = { [file]: readFileSync(join(scriptsDir, file), 'utf8') }
    const before = findWaitViolations(files, FLOW_WAIT_BUDGET_MS)
    expect(compareToAllowlist(before, { [file]: counts })).toEqual([])
    files[file] += '\nawait row.waitFor({ timeout: 8_000 })\n'
    const after = findWaitViolations(files, FLOW_WAIT_BUDGET_MS)
    const problems = compareToAllowlist(after, { [file]: counts })
    expect(problems).toHaveLength(1)
    expect(problems[0]).toContain(`${file} has ${(counts.literal ?? 0) + 1} literal`)
  })
})
