import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import { COLOUR_GROUPS } from '../src/renderer/design/tokens.ts'

const css = readFileSync(new URL('../src/renderer/src/styles/index.css', import.meta.url), 'utf8')

describe('design reference', () => {
  test('the tokens page shows every colour token the @theme block declares, and no other', () => {
    const theme = /@theme\s*\{([\s\S]*?)\n\}/.exec(css)?.[1] ?? ''
    const declared = [...theme.matchAll(/^\s*--color-([\w-]+)\s*:/gm)].map((m) => m[1])
    const shown = COLOUR_GROUPS.flatMap((group) => group.tokens.map((token) => token.name))
    expect(declared.length).toBeGreaterThan(40)
    expect([...shown].sort()).toEqual([...declared].sort())
    for (const group of COLOUR_GROUPS)
      for (const token of group.tokens) expect(token.swatch).toBe(`bg-${token.name}`)
  })

  test('only a development build carries the reference page', () => {
    const config = readFileSync(new URL('../electron.vite.config.ts', import.meta.url), 'utf8')
    expect(config).toMatch(
      /\.\.\.\(mode === 'development'\s*\?\s*\{ design: resolve\(__dirname, 'src\/renderer\/design\.html'\) \}/,
    )
  })
})
