import { describe, expect, it, vi } from 'vitest'
import { countryName, isPrivateIPv4 } from './location'

describe('isPrivateIPv4', () => {
  it('covers loopback, RFC 1918, link-local and CGNAT', () => {
    for (const ip of [
      '127.0.0.1',
      '10.1.2.3',
      '172.16.0.1',
      '172.31.255.255',
      '192.168.1.20',
      '169.254.10.10',
      '100.64.0.1',
      '100.127.255.255',
    ]) {
      expect(isPrivateIPv4(ip), ip).toBe(true)
    }
  })

  it('treats the neighbours of the private ranges as public', () => {
    for (const ip of [
      '172.15.0.1',
      '172.32.0.1',
      '100.63.0.1',
      '100.128.0.1',
      '192.169.0.1',
      '8.8.8.8',
    ]) {
      expect(isPrivateIPv4(ip), ip).toBe(false)
    }
  })

  it('is false for anything that is not an IPv4 address', () => {
    for (const ip of ['', 'localhost', '::1', '10.0.0', '10.0.0.256', '10.0.0.1:27910']) {
      expect(isPrivateIPv4(ip), ip).toBe(false)
    }
  })
})

describe('countryName', () => {
  it('returns the English name and falls back to the code', () => {
    expect(countryName('DE', 'en')).toBe('Germany')
    expect(countryName('not a code', 'en')).toBe('not a code')
  })
})

describe('countryName caching', () => {
  it('constructs Intl.DisplayNames once per locale', () => {
    const Real = Intl.DisplayNames
    const spy = vi.spyOn(Intl, 'DisplayNames').mockImplementation(function (
      ...args: ConstructorParameters<typeof Real>
    ) {
      return new Real(...args)
    } as unknown as typeof Real)
    try {
      for (let i = 0; i < 100; i++) expect(countryName('DE', 'fr')).toBe('Allemagne')
      expect(spy).toHaveBeenCalledTimes(1)
      expect(countryName('DE', 'de')).toBe('Deutschland')
      expect(spy).toHaveBeenCalledTimes(2)
      expect(countryName('DE', 'fr')).toBe('Allemagne')
      expect(spy).toHaveBeenCalledTimes(2)
    } finally {
      spy.mockRestore()
    }
  })

  it('returns the code for an invalid locale without breaking other locales', () => {
    expect(countryName('DE', 'not a locale')).toBe('DE')
    expect(countryName('DE', 'not a locale')).toBe('DE')
    expect(countryName('DE', 'en')).toBe('Germany')
  })
})
