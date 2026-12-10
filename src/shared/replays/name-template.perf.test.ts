import { describe, expect, it } from 'vitest'
import { compileNameTemplate, matchNameTemplate, type CompiledNameTemplate } from './name-template'

function compile(text: string): CompiledNameTemplate {
  const r = compileNameTemplate(text)
  if (!r.ok) throw new Error(`expected ${text} to compile, got ${r.reasonKey}`)
  return r.template
}

describe('matchNameTemplate performance', () => {
  it('classifies a 250-character name with 120 separators against five text tokens in under 100 ms', () => {
    const chunks = Array.from({ length: 121 }, (_, k) => (k < 9 ? 'ab' : 'a'))
    const name = chunks.join('-')

    const ambiguous = compile('{p1}-{p2}-{p3}-{p4}-{p5}')
    const none = compile('{p1}-{p2}-{p3}-{p4}-{p5}_end')
    const pinned = compile('{p1}-{p2}-{p3}-{p4}-{p5}_{date}')

    const start = performance.now()
    expect(matchNameTemplate(ambiguous, name)).toEqual({ kind: 'ambiguous' })
    expect(matchNameTemplate(none, name)).toEqual({ kind: 'none' })
    expect(matchNameTemplate(pinned, `${name}_2026-09-26`)).toEqual({ kind: 'ambiguous' })
    expect(performance.now() - start).toBeLessThan(100)
  })
})
