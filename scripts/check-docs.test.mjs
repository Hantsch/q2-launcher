import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, test } from 'vitest'
import { makeTempDirSync } from '../src/test-support/temp-dir.ts'
import { checkDocs, checkFormat, fixDocs, fixFormat } from './check-docs.mjs'

const roots = []

function fixture(files) {
  const root = makeTempDirSync('check-docs-')
  roots.push(root)
  const all = {
    'package.json': '{"version":"1.2.3"}',
    'README.md': '**Status: beta (1.2.3).**\n',
    ...files,
  }
  for (const [rel, content] of Object.entries(all)) {
    const full = path.join(root, rel)
    mkdirSync(path.dirname(full), { recursive: true })
    writeFileSync(full, content)
  }
  copyFileSync(
    path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '.prettierrc.json'),
    path.join(root, '.prettierrc.json'),
  )
  return root
}

afterEach(() => {
  for (const r of roots.splice(0)) rmSync(r, { recursive: true, force: true })
})

describe('check-docs', () => {
  test('a broken relative md link is reported', () => {
    const root = fixture({
      'docs/a.md': '[ok](b.md) [bad](missing.md#x)\n',
      'docs/b.md': 'b\n',
    })
    expect(checkDocs(root).brokenLinks).toEqual([{ file: 'docs/a.md', target: 'missing.md#x' }])
  })

  test('links in code spans, fences, external and anchor-only links are ignored', () => {
    const root = fixture({
      'docs/a.md': [
        'inline `[x](nope.md)` here',
        '```',
        '[y](nope2.md)',
        '```',
        '[ext](https://example.com/z.md) [anchor](#top) [img](pic.png)',
        '',
      ].join('\n'),
    })
    expect(checkDocs(root)).toEqual({ brokenLinks: [], versionMismatch: null, techDebtErrors: [] })
  })

  test('a README version that differs from package.json is reported', () => {
    const root = fixture({ 'README.md': '**Status: pre-release (0.3.0).**\n' })
    expect(checkDocs(root).versionMismatch).toEqual({ readme: '0.3.0', pkg: '1.2.3' })
    const none = fixture({ 'README.md': 'no status\n' })
    expect(checkDocs(none).versionMismatch).toEqual({ readme: null, pkg: '1.2.3' })
  })

  test('--fix rewrites a link to a uniquely moved file and leaves an ambiguous one', () => {
    const root = fixture({
      'docs/a.md': '[m](old/moved.md#sec) [d](dup.md)\n',
      'docs/new/moved.md': 'm\n',
      'docs/x/dup.md': '1\n',
      'docs/y/dup.md': '2\n',
    })
    const result = fixDocs(root)
    expect(result.fixed).toHaveLength(1)
    expect(result.unresolved).toEqual([{ file: 'docs/a.md', target: 'dup.md' }])
    expect(readFileSync(path.join(root, 'docs/a.md'), 'utf8')).toBe(
      '[m](new/moved.md#sec) [d](dup.md)\n',
    )
  })
})

describe('check-docs formatting', () => {
  const messy = '# T\n\n* a\n* b\n\n|a|b|\n|-|-|\n|longer cell|x|\n'

  test('an unformatted doc under docs/ is reported, including ROADMAP and TECH-DEBT', async () => {
    const root = fixture({
      'docs/ROADMAP.md': messy,
      'docs/TECH-DEBT.md': messy,
      'docs/sprints/S99/review.md': messy,
      'docs/ok.md': '# T\n\n- a\n',
    })
    expect((await checkFormat(root)).sort()).toEqual([
      'docs/ROADMAP.md',
      'docs/TECH-DEBT.md',
      'docs/sprints/S99/review.md',
    ])
  })

  test('a doc listed in .prettierignore is not reported', async () => {
    const root = fixture({ 'docs/skip.md': messy, '.prettierignore': 'docs/skip.md\n' })
    expect(await checkFormat(root)).toEqual([])
  })

  test('--fix formats an unformatted doc so the check passes', async () => {
    const root = fixture({ 'docs/a.md': messy })
    expect(await fixFormat(root)).toEqual(['docs/a.md'])
    expect(await checkFormat(root)).toEqual([])
  })
})
