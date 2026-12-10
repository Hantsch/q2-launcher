import { readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'
import config from '../../vitest.config'
import { sourceFiles } from './source-files'

const CENTRAL_MS = 60_000
const ROOT = join(__dirname, '..', '..')

const TEST_FN =
  '(?:it|test|describe|beforeEach|afterEach|beforeAll|afterAll)(?:\\.(?:skip|only|concurrent|todo|each\\([^)]*\\)))*'
const TRAILING = new RegExp(`\\b${TEST_FN}\\(`, 'g')
const OPTION = /\{\s*timeout\s*:\s*([\d_]+)\s*\}\s*\)?/g
const SET_CONFIG = /vi\.setConfig\(\s*\{[^}]*?(?:testTimeout|hookTimeout)\s*:\s*([\d_]+)/g

const toMs = (raw: string): number => Number(raw.replace(/_/g, ''))
const lineOf = (text: string, index: number): number => text.slice(0, index).split('\n').length

/** Index just past the `)` closing the call whose `(` is at `open`, skipping strings and comments. */
function closeOf(text: string, open: number): number {
  let depth = 0
  for (let i = open; i < text.length; i++) {
    const c = text[i]
    if (c === "'" || c === '"' || c === '`') {
      for (i++; i < text.length && text[i] !== c; i++) if (text[i] === '\\') i++
    } else if (c === '/' && text[i + 1] === '/') {
      while (i < text.length && text[i] !== '\n') i++
    } else if (c === '/' && text[i + 1] === '*') {
      i = text.indexOf('*/', i + 2)
      if (i < 0) return text.length
      i++
    } else if (c === '(') depth++
    else if (c === ')' && --depth === 0) return i + 1
  }
  return text.length
}

/** Every timeout below the central one, as `line: value`. */
export function lowTimeouts(text: string): string[] {
  const found: string[] = []
  const add = (index: number, raw: string): void => {
    if (toMs(raw) < CENTRAL_MS) found.push(`${lineOf(text, index)}: ${toMs(raw)}`)
  }
  for (const m of text.matchAll(TRAILING)) {
    const open = m.index + m[0].length - 1
    const call = text.slice(open, closeOf(text, open))
    const last = /,\s*([\d_]+)\s*,?\s*\)$/.exec(call)
    if (last) add(open + (last.index ?? 0), last[1])
  }
  for (const m of text.matchAll(OPTION)) {
    const before = text.slice(Math.max(0, m.index - 400), m.index)
    if (new RegExp(`\\b${TEST_FN}\\([^]*,\\s*$`).test(before)) add(m.index, m[1])
  }
  for (const m of text.matchAll(SET_CONFIG)) add(m.index, m[1])
  return found
}

describe('test timeouts', () => {
  it('the central test and hook timeouts are 60 s', () => {
    expect(config.test?.testTimeout).toBe(CENTRAL_MS)
    expect(config.test?.hookTimeout).toBe(CENTRAL_MS)
  })

  it('no test sets a timeout below the central one', () => {
    // This file is excluded: its sample strings are deliberate violations.
    const files = ['src', 'scripts', 'tests']
      .flatMap((dir) => sourceFiles(join(ROOT, dir)))
      .filter((f) => /\.test\.[cm]?[jt]sx?$/.test(f) && !f.endsWith('test-timeouts.test.ts'))
    expect(files.length).toBeGreaterThan(100)
    const offenders = files.flatMap((f) =>
      lowTimeouts(readFileSync(f, 'utf8')).map((hit) => `${relative(ROOT, f)}:${hit}`),
    )
    expect(offenders).toEqual([])
  })

  it('the timeout scan finds trailing and option timeouts and ignores other numbers', () => {
    const q = (s: string): string => s
    expect(lowTimeouts(q("it('a', () => {\n  x()\n}, 30_000)"))).toEqual(['3: 30000'])
    expect(lowTimeouts(q("it.skip('a', async () => { await y(1) }, 5000)"))).toHaveLength(1)
    expect(lowTimeouts(q("describe.each([1, 2])('a', () => {}, 1000)"))).toHaveLength(1)
    expect(lowTimeouts(q('beforeAll(() => {}, 10_000)'))).toHaveLength(1)
    expect(lowTimeouts(q("it('a', { timeout: 5000 }, () => {})"))).toHaveLength(1)
    expect(lowTimeouts(q('vi.setConfig({ testTimeout: 1000 })'))).toHaveLength(1)
    expect(lowTimeouts(q("it('a', () => {}, 120_000)"))).toEqual([])
    expect(
      lowTimeouts(
        q("it('a', () => { view(30_000); advance(1000); mark(id, 'h', 1_700_000_000_000) })"),
      ),
    ).toEqual([])
    expect(lowTimeouts(q('await vi.waitFor(() => ok(), { timeout: 5000 })'))).toEqual([])
  })
})
