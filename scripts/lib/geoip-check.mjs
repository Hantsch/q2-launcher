import { Reader } from 'mmdb-lib'

// A well-known public address that any country database must place.
const PROBE_ADDRESS = '8.8.8.8'

/** Throws unless `buffer` is a country MMDB that opens and places a well-known public address. */
export function assertCountryDatabase(buffer) {
  let isoCode
  try {
    isoCode = new Reader(buffer).get(PROBE_ADDRESS)?.country?.iso_code
  } catch (error) {
    throw new Error(`The downloaded GeoIP database does not open: ${error.message}`)
  }
  if (!isoCode) {
    throw new Error(`The downloaded GeoIP database has no country for ${PROBE_ADDRESS}`)
  }
}
