import { describe, expect, it } from 'vitest'
import { mapEngineError } from './errors'

describe('mapEngineError', () => {
  it('a demo read failure maps to demoCorrupt', () => {
    expect(mapEngineError("Couldn't read demo: Unexpected end of file", 2)).toEqual({
      kind: 'error',
      key: 'replays.integrated.error.demoCorrupt',
    })
  })

  it('a missing data file maps to missingData carrying the path', () => {
    expect(mapEngineError("Couldn't load maps/q2dm1.bsp: No such file or directory", 1)).toEqual({
      kind: 'error',
      key: 'replays.integrated.error.missingData',
      params: { file: 'maps/q2dm1.bsp' },
    })
  })

  it.each([
    'Z_Malloc: failed on allocation of 4096 bytes',
    'Z_TagMalloc: failed',
    'Out of memory',
    'Aborted(OOM)',
    'Cannot enlarge memory arrays',
  ])('the memory text %s maps to outOfMemory', (text) => {
    expect(mapEngineError(text, 1).key).toBe('replays.integrated.error.outOfMemory')
  })

  it('matching is case-insensitive', () => {
    expect(mapEngineError("COULDN'T READ DEMO", 0).key).toBe('replays.integrated.error.demoCorrupt')
  })

  it('the first matching row wins', () => {
    expect(mapEngineError("Couldn't read demo: out of memory", 0).key).toBe(
      'replays.integrated.error.demoCorrupt',
    )
  })

  it('an unknown text maps to engine with its first line as detail', () => {
    expect(mapEngineError('Something odd\nsecond line', 0)).toEqual({
      kind: 'error',
      key: 'replays.integrated.error.engine',
      params: { detail: 'Something odd' },
    })
  })

  it('a long first line is shortened to 120 characters plus an ellipsis', () => {
    const out = mapEngineError('x'.repeat(300), 0)
    expect(out.params?.detail).toBe('x'.repeat(120) + '…')
  })
})
