import { afterEach, describe, expect, it, vi } from 'vitest'
import type { EffectiveSide } from '@shared/demos/effective-values'
import { formatDemoDate, sidesText } from './row-format'

describe('sidesText', () => {
  it('team names read A vs B', () => {
    const sides: EffectiveSide[] = [
      { team: 'Red', players: ['Alice', 'Bob'] },
      { team: 'Blue', players: ['Carl', 'Dana'] },
    ]
    expect(sidesText(sides)).toBe('Red vs Blue')
  })

  it('two unsided players read A vs B', () => {
    const sides: EffectiveSide[] = [{ players: ['Alice', 'Bob'] }]
    expect(sidesText(sides)).toBe('Alice vs Bob')
  })

  it('long player lists are capped with +n', () => {
    const sides: EffectiveSide[] = [{ players: ['Alice', 'Bob', 'Carl', 'Dana', 'Eve'] }]
    expect(sidesText(sides, (count) => `+${count}`)).toBe('Alice, Bob, Carl +2')
  })
})

describe('formatDemoDate', () => {
  it('a non-finite date formats to null', () => {
    expect(formatDemoDate(Number.NaN, 'en')).toBeNull()
    expect(formatDemoDate(Number.POSITIVE_INFINITY, 'en')).toBeNull()
    expect(formatDemoDate(null, 'en')).toBeNull()
    expect(formatDemoDate(undefined, 'en')).toBeNull()
  })

  describe('formatter cache', () => {
    afterEach(() => {
      vi.restoreAllMocks()
    })

    it('constructs one Intl.DateTimeFormat per locale across many calls, output unchanged', () => {
      const expected = new Intl.DateTimeFormat('de-AT', {
        dateStyle: 'medium',
        timeStyle: 'short',
      }).format(new Date(1_700_000_000_000))
      const Original = Intl.DateTimeFormat
      const spy = vi.spyOn(Intl, 'DateTimeFormat').mockImplementation(function (
        ...args: ConstructorParameters<typeof Original>
      ) {
        return new Original(...args)
      } as unknown as typeof Intl.DateTimeFormat)
      for (let call = 0; call < 50; call += 1) {
        expect(formatDemoDate(1_700_000_000_000, 'de-AT')).toBe(expected)
      }
      expect(spy).toHaveBeenCalledTimes(1)
    })

    it('an unknown locale still returns null', () => {
      expect(formatDemoDate(1_700_000_000_000, 'not a locale!')).toBeNull()
      expect(formatDemoDate(1_700_000_000_000, 'not a locale!')).toBeNull()
    })
  })
})
