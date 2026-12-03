import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { assertCountryDatabase } from './geoip-check.mjs'

const committed = readFileSync(
  new URL('../../resources/geoip/dbip-country-lite.mmdb', import.meta.url),
)

describe('assertCountryDatabase', () => {
  it('accepts the committed database', () => {
    expect(() => assertCountryDatabase(committed)).not.toThrow()
  })

  it('rejects a truncated database', () => {
    expect(() => assertCountryDatabase(committed.subarray(0, 4096))).toThrow(/GeoIP database/)
  })

  it('rejects an empty buffer', () => {
    expect(() => assertCountryDatabase(Buffer.alloc(0))).toThrow(/GeoIP database/)
  })
})
