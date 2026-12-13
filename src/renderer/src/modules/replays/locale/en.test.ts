import { describe, expect, it } from 'vitest'
import en from './en.json'

function strings(node: unknown): string[] {
  if (typeof node === 'string') return [node]
  if (node && typeof node === 'object') return Object.values(node).flatMap(strings)
  return []
}

describe('replays locale', () => {
  it('no Demos text points the user to engine mode', () => {
    const hits = strings(en).filter((text) => /engine mode|engine window/i.test(text))
    expect(hits).toEqual([])
  })
})
