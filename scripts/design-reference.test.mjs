import { readdirSync, readFileSync } from 'node:fs'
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

  test('no part the kit exports is still listed or drawn as planned', () => {
    const planned = readFileSync(
      new URL('../src/renderer/design/planned.tsx', import.meta.url),
      'utf8',
    )
    const listed = [
      ...(/PLANNED_PARTS = \[([\s\S]*?)\] as const/.exec(planned)?.[1] ?? '').matchAll(
        /'([^']+)'/g,
      ),
    ].map((m) => m[1])
    const drawn = [...planned.matchAll(/^export function (\w+)/gm)].map((m) => m[1])
    const kitDir = new URL('../src/renderer/src/components/ui/', import.meta.url)
    const kit = readdirSync(kitDir)
      .filter((f) => /\.tsx?$/.test(f) && !/\.test\./.test(f))
      .flatMap((f) =>
        [
          ...readFileSync(new URL(f, kitDir), 'utf8').matchAll(
            /^export (?:function|const) (\w+)/gm,
          ),
        ].map((m) => m[1]),
      )
    expect(listed.length).toBeGreaterThan(0)
    expect([...listed, ...drawn].filter((name) => kit.includes(name))).toEqual([])
  })
})
