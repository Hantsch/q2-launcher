import { describe, expect, it } from 'vitest'
import {
  EMPTY_SERVER_LIST_FILTER,
  filterOptions,
  filterServers,
  isFilterActive,
  locationOptions,
  matchesFilter,
  matchesSearch,
  UNKNOWN_MOD,
} from './list-filter'
import type { ServerListFilter } from './list-filter'
import type { ServerListRow } from '../modules/servers'

function row(overrides: Partial<ServerListRow>): ServerListRow {
  return {
    address: '10.0.0.1:27910',
    origins: [],
    status: 'online',
    favourite: false,
    lastSeenAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

const filter = (overrides: Partial<ServerListFilter>): ServerListFilter => ({
  ...EMPTY_SERVER_LIST_FILTER,
  ...overrides,
})

// Fixture rows covering every dimension the filter engine cares about.
const rocket = row({
  address: '10.0.0.1:27910',
  name: 'Rocket Arena',
  mod: 'CTF',
  map: 'q2dm1',
  gamemode: 'ctf',
  players: 4,
  maxclients: 8,
  needpass: false,
})

const full = row({
  address: '10.0.0.2:27910',
  name: 'Full House',
  mod: 'baseq2',
  map: 'q2dm2',
  gamemode: 'deathmatch',
  players: 8,
  maxclients: 8,
  needpass: true,
})

const empty = row({
  address: '10.0.0.3:27910',
  name: 'Empty Server',
  mod: 'baseq2',
  map: 'Q2DM1', // deliberately different case than `rocket`'s map for case-insensitivity checks
  gamemode: 'deathmatch',
  players: 0,
  maxclients: 16,
  needpass: false,
})

const waiting = row({
  address: '10.0.0.4:27910',
  name: 'Lonely Duelist',
  mod: 'baseq2',
  map: 'q2dm3',
  gamemode: 'single',
  players: 1,
  maxclients: 2,
  needpass: false,
})

const unknownFields = row({
  address: '10.0.0.5:27910',
  name: 'Mystery Server',
  status: 'online',
  // mod, map, gamemode, players, maxclients, needpass all left undefined.
})

const stale = row({
  address: '10.0.0.6:27910',
  name: 'Old News',
  status: 'stale',
  mod: 'ctf',
  map: 'q2dm4',
  gamemode: 'ctf',
  players: 2,
  maxclients: 4,
  needpass: false,
})

const pending = row({
  address: '10.0.0.7:27910',
  status: 'pending',
  lastSeenAt: null,
  // No name, no other domain fields at all yet.
})

const roster = row({
  address: '10.0.0.8:27910',
  name: 'Roster Server',
  mod: 'baseq2',
  map: 'q2dm5',
  gamemode: 'deathmatch',
  players: [
    { name: 'Alice', score: 3, ping: 20 },
    { name: 'Bob', score: 1, ping: 40 },
  ],
  maxclients: 8,
  needpass: false,
})

const numericPlayers = row({
  address: '10.0.0.9:27910',
  name: 'Solo Grinder',
  mod: 'baseq2',
  map: 'q2dm6',
  gamemode: 'deathmatch',
  players: 3,
  maxclients: 8,
  needpass: false,
})

const undefinedPlayers = row({
  address: '10.0.0.10:27910',
  name: 'No Roster Yet',
  mod: 'baseq2',
  map: 'q2dm7',
  gamemode: 'deathmatch',
  maxclients: 8,
  needpass: false,
})

const allRows: ServerListRow[] = [
  rocket,
  full,
  empty,
  waiting,
  unknownFields,
  stale,
  pending,
  roster,
  numericPlayers,
  undefinedPlayers,
]

describe('each filter applied alone keeps exactly the rows that satisfy it', () => {
  const blankMod = row({ address: '10.0.0.11:27910', name: 'Blank Mod', mod: '' })

  it('mod, case-insensitive, excludes rows with an unknown mod', () => {
    const result = filterServers(allRows, filter({ mod: ['ctf'] }))
    expect(result).toEqual([rocket, stale])
  })

  it('a server passes when its mod is any of the selected mods', () => {
    const result = filterServers(allRows, filter({ mod: ['CTF', 'baseq2'] }))
    const expected = allRows.filter((r) => ['ctf', 'baseq2'].includes(r.mod?.toLowerCase() ?? ''))
    expect(result).toEqual(expected)
    expect(result.length).toBeGreaterThan(filterServers(allRows, filter({ mod: ['ctf'] })).length)
  })

  it('the unknown mod keeps only rows without a mod', () => {
    const deadNoMod = row({ address: '10.0.0.12:27910', status: 'stale' })
    const rows = [...allRows, blankMod, deadNoMod]
    const result = filterServers(rows, filter({ mod: [UNKNOWN_MOD] }))
    expect(result).toEqual([unknownFields, pending, blankMod, deadNoMod])
  })

  it('the unknown mod together with a named mod keeps rows matching either', () => {
    const result = filterServers([...allRows, blankMod], filter({ mod: [UNKNOWN_MOD, 'CTF'] }))
    expect(result).toEqual([rocket, unknownFields, stale, pending, blankMod])
  })

  it('a server passes when its map is any of the selected maps', () => {
    const result = filterServers(allRows, filter({ map: ['Q2DM1', 'q2dm4'] }))
    const expected = allRows.filter((r) => ['q2dm1', 'q2dm4'].includes(r.map?.toLowerCase() ?? ''))
    expect(result).toEqual(expected)
    expect(result.length).toBeGreaterThan(filterServers(allRows, filter({ map: ['q2dm1'] })).length)
  })

  it('an empty mod or map set does not restrict the list', () => {
    expect(filterServers(allRows, filter({ mod: [], map: [] }))).toEqual(allRows)
  })

  it('mod set, map set and another field all have to hold together', () => {
    const f = filter({ mod: ['ctf', 'baseq2'], map: ['q2dm1', 'q2dm4'], gamemode: 'ctf' })
    const result = filterServers(allRows, f)
    expect(result.length).toBeGreaterThan(0)
    for (const r of result) {
      expect(['ctf', 'baseq2']).toContain(r.mod?.toLowerCase())
      expect(['q2dm1', 'q2dm4']).toContain(r.map?.toLowerCase())
      expect(r.gamemode).toBe('ctf')
    }
    expect(result.length).toBeLessThan(
      filterServers(allRows, filter({ mod: ['ctf', 'baseq2'] })).length,
    )
  })

  it('gamemode excludes rows with an unknown gamemode', () => {
    const result = filterServers(allRows, filter({ gamemode: 'deathmatch' }))
    expect(result).toEqual([full, empty, roster, numericPlayers, undefinedPlayers])
  })

  it('empty keeps only the known-0-player row, never an unknown count', () => {
    const result = filterServers(allRows, filter({ empty: true }))
    expect(result).toEqual([empty])
  })

  it('hideBotsOnly drops only a roster where every player is a likely bot', () => {
    const botsOnly = row({
      address: '10.0.0.11:27910',
      players: [
        { name: 'Grunt-X[200]', score: 0, ping: 50 },
        { name: 'Tank[BZZZ]', score: 0, ping: 50 },
        { name: 'Guard', score: 0, ping: 0 },
      ],
    })
    const mixed = row({
      address: '10.0.0.12:27910',
      players: [
        { name: 'Grunt-X[200]', score: 0, ping: 0 },
        { name: 'Alice', score: 5, ping: 30 },
      ],
    })
    const result = filterServers([...allRows, botsOnly, mixed], filter({ hideBotsOnly: true }))
    expect(result).toEqual([...allRows, mixed])
  })

  it('waitingForOpponent keeps only the exactly-one-player row', () => {
    const result = filterServers(allRows, filter({ waitingForOpponent: true }))
    expect(result).toEqual([waiting])
  })

  it('map, case-insensitive, matches the stale row on its last-known value', () => {
    const result = filterServers(allRows, filter({ map: ['q2dm1'] }))
    expect(result).toEqual([rocket, empty])
  })

  it('a stale row filters on its last-known field values like any other', () => {
    const result = filterServers(allRows, filter({ mod: ['ctf'], gamemode: 'ctf' }))
    expect(result).toContainEqual(stale)
  })
})

describe('active filters intersect', () => {
  it('two filters combined give the intersection of what each alone would give', () => {
    const byMod = filterServers(allRows, filter({ mod: ['baseq2'] }))
    const byGamemode = filterServers(allRows, filter({ gamemode: 'deathmatch' }))
    const combined = filterServers(allRows, filter({ mod: ['baseq2'], gamemode: 'deathmatch' }))

    const expected = allRows.filter((r) => byMod.includes(r) && byGamemode.includes(r))
    expect(combined).toEqual(expected)
    expect(combined).toEqual([full, empty, roster, numericPlayers, undefinedPlayers])
  })

  it('an unsatisfiable combination yields an empty result', () => {
    const combined = filterServers(
      allRows,
      filter({ gamemode: 'deathmatch', mod: ['does-not-exist'] }),
    )
    expect(combined).toEqual([])
  })
})

describe('no active filter lists every row, empty servers included', () => {
  it('returns exactly the same rows in the same order for the empty filter', () => {
    const result = filterServers(allRows, EMPTY_SERVER_LIST_FILTER)
    expect(result).toEqual(allRows)
    expect(result).not.toBe(allRows)
    expect(result).toContain(empty)
    expect(result).toContain(pending)
  })

  it('a whitespace-only search counts as no search', () => {
    expect(isFilterActive(filter({ search: '   ' }))).toBe(false)
    const result = filterServers(allRows, filter({ search: '   ' }))
    expect(result).toEqual(allRows)
  })
})

describe('search matches server name or address for every row', () => {
  it('finds a named row by its name', () => {
    expect(matchesSearch(rocket, 'rocket')).toBe(true)
  })

  it('finds a pending row (no name) by its address', () => {
    expect(matchesSearch(pending, '10.0.0.7')).toBe(true)
  })

  it('finds a numeric-players row by its name', () => {
    expect(matchesSearch(numericPlayers, 'solo')).toBe(true)
  })

  it('is case-insensitive', () => {
    expect(matchesSearch(rocket, 'ROCKET ARENA')).toBe(true)
  })

  it('does not match an unrelated term', () => {
    expect(matchesSearch(rocket, 'nonexistent')).toBe(false)
  })
})

describe('search matches player names only where a roster was fetched', () => {
  it('finds the roster row by one of its player names', () => {
    expect(matchesSearch(roster, 'alice')).toBe(true)
    expect(matchesSearch(roster, 'bob')).toBe(true)
  })

  it('a numeric-count row is not found by a name search, and is simply excluded, not penalized', () => {
    expect(matchesSearch(numericPlayers, 'alice')).toBe(false)
    // Still matches everything else normally.
    expect(matchesSearch(numericPlayers, 'solo grinder')).toBe(true)
  })

  it('an undefined-players row is not found by a name search', () => {
    expect(matchesSearch(undefinedPlayers, 'alice')).toBe(false)
    expect(matchesSearch(undefinedPlayers, 'no roster yet')).toBe(true)
  })
})

describe('a quoted search matches name, address or player name in full', () => {
  const ffa = row({ name: 'FFA' })
  const ffaClassic = row({ name: 'FFA Classic' })

  it('"ffa" matches a row named "FFA" but not "FFA Classic"', () => {
    expect(matchesSearch(ffa, '"ffa"')).toBe(true)
    expect(matchesSearch(ffaClassic, '"ffa"')).toBe(false)
  })

  it('matches an address exactly', () => {
    expect(matchesSearch(rocket, '"10.0.0.1:27910"')).toBe(true)
    expect(matchesSearch(rocket, '"10.0.0.1"')).toBe(false)
  })

  it('matches a roster player exactly but not a longer name containing it', () => {
    expect(matchesSearch(roster, '"alice"')).toBe(true)
    expect(matchesSearch(roster, '"ali"')).toBe(false)
    const longer = row({ name: 'Other', players: [{ name: 'Alice Cooper', score: 0, ping: 10 }] })
    expect(matchesSearch(longer, '"alice"')).toBe(false)
  })

  it('is case-insensitive', () => {
    expect(matchesSearch(ffa, '"FfA"')).toBe(true)
    expect(matchesSearch(roster, '"ALICE"')).toBe(true)
  })
})

describe('quotes with surrounding whitespace still count as quoted', () => {
  it('a quoted term padded with spaces is exact', () => {
    expect(matchesSearch(row({ name: 'FFA' }), ' "ffa" ')).toBe(true)
    expect(matchesSearch(row({ name: 'FFA Classic' }), ' "ffa" ')).toBe(false)
  })

  it('whitespace inside the quotes is part of the term', () => {
    expect(matchesSearch(row({ name: 'ffa' }), '" ffa"')).toBe(false)
    expect(matchesSearch(row({ name: ' ffa' }), '" ffa"')).toBe(true)
  })
})

describe('a malformed quote is plain substring text', () => {
  it('an unclosed quote is a substring search', () => {
    expect(matchesSearch(row({ name: 'The "FFA' }), '"ffa')).toBe(true)
    expect(matchesSearch(row({ name: 'FFA' }), '"ffa')).toBe(false)
  })

  it('empty quotes do not match everything', () => {
    expect(matchesSearch(rocket, '""')).toBe(false)
  })

  it('a lone quote does not match everything', () => {
    expect(matchesSearch(rocket, '"')).toBe(false)
  })

  it('a single-quoted term is plain substring text', () => {
    expect(matchesSearch(row({ name: "'ffa'" }), "'ffa'")).toBe(true)
    expect(matchesSearch(row({ name: 'FFA' }), "'ffa'")).toBe(false)
  })
})

describe('a quoted search matches player names only where a roster was fetched', () => {
  it('a numeric count and undefined players never match on a player name', () => {
    expect(matchesSearch(numericPlayers, '"alice"')).toBe(false)
    expect(matchesSearch(undefinedPlayers, '"alice"')).toBe(false)
    expect(matchesSearch(roster, '"alice"')).toBe(true)
  })
})

describe('filtering preserves the input order', () => {
  it('the result is a subsequence of the input in the same relative order', () => {
    const shuffled = [
      undefinedPlayers,
      rocket,
      pending,
      stale,
      numericPlayers,
      empty,
      roster,
      full,
      waiting,
      unknownFields,
    ]
    const result = filterServers(shuffled, filter({ mod: ['baseq2'] }))

    const indices = result.map((r) => shuffled.indexOf(r))
    const sortedIndices = [...indices].sort((a, b) => a - b)
    expect(indices).toEqual(sortedIndices)
    expect(result.every((r) => matchesFilter(r, filter({ mod: ['baseq2'] })))).toBe(true)
  })
})

describe('filter options are distinct, case-insensitive and sorted', () => {
  it('deduplicates case-insensitively (first spelling wins) and sorts with localeCompare', () => {
    const rows: ServerListRow[] = [
      row({ address: 'a', mod: 'baseq2', map: 'q2dm1' }),
      row({ address: 'b', mod: 'BASEQ2', map: 'Q2DM1' }),
      row({ address: 'c', mod: 'CTF', map: 'q2dm2' }),
      row({ address: 'd', mod: undefined, map: undefined }),
    ]
    const options = filterOptions(rows)
    expect(options.mods).toEqual(['baseq2', 'CTF', UNKNOWN_MOD])
    expect(options.maps).toEqual(['q2dm1', 'q2dm2'])
  })

  it('across the full fixture set, gives distinct case-insensitive sorted values', () => {
    const options = filterOptions(allRows)
    // `rocket`'s 'CTF' and `stale`'s 'ctf' collide case-insensitively; `rocket` comes first.
    expect(options.mods).toEqual(['baseq2', 'CTF', UNKNOWN_MOD])
    expect(options.maps.length).toBeGreaterThan(0)
    expect(new Set(options.maps.map((m) => m.toLowerCase())).size).toBe(options.maps.length)
    expect(options.maps).toEqual([...options.maps].sort((a, b) => a.localeCompare(b)))
  })
})

describe('the mod filter options offer Unknown', () => {
  const named = [row({ address: 'a', mod: 'ctf' }), row({ address: 'b', mod: 'baseq2' })]

  it('Unknown is listed last, and only when a row has no mod', () => {
    expect(filterOptions(named).mods).toEqual(['baseq2', 'ctf'])
    expect(filterOptions([...named, row({ address: 'c', mod: undefined })]).mods).toEqual([
      'baseq2',
      'ctf',
      UNKNOWN_MOD,
    ])
    expect(filterOptions([...named, row({ address: 'c', mod: '' })]).mods).toEqual([
      'baseq2',
      'ctf',
      UNKNOWN_MOD,
    ])
  })

  it('Unknown is listed once however many rows lack a mod', () => {
    const rows = [row({ address: 'c', mod: '' }), ...named, row({ address: 'd', mod: undefined })]
    expect(filterOptions(rows).mods).toEqual(['baseq2', 'ctf', UNKNOWN_MOD])
  })
})

describe('ping limit', () => {
  const online = (rttMs: number) => row({ address: `10.9.0.${rttMs}:27910`, rttMs })

  it('a limit shows only online rows below it', () => {
    const rows = [online(30), online(99), online(100), online(140)]
    const result = filterServers(rows, filter({ maxPingMs: 100 }))
    expect(result.map((r) => r.rttMs)).toEqual([30, 99])
  })

  it('stale and unmeasured rows are hidden while a limit is set', () => {
    const staleFast = row({ status: 'stale', rttMs: 10 })
    const pendingNoPing = row({ status: 'pending' })
    const f = filter({ maxPingMs: 100 })
    expect(matchesFilter(staleFast, f)).toBe(false)
    expect(matchesFilter(pendingNoPing, f)).toBe(false)
  })

  it('no limit keeps every row', () => {
    const staleFast = row({ status: 'stale', rttMs: 10 })
    const pendingNoPing = row({ status: 'pending' })
    const f = filter({ maxPingMs: null })
    expect(matchesFilter(staleFast, f)).toBe(true)
    expect(matchesFilter(pendingNoPing, f)).toBe(true)
  })

  it('a ping limit makes the filter active', () => {
    expect(isFilterActive(filter({ maxPingMs: 50 }))).toBe(true)
    expect(isFilterActive(filter({ maxPingMs: null }))).toBe(false)
  })
})

describe('location filter', () => {
  const berlin = row({ location: { kind: 'country', country: 'DE', continent: 'EU' } })
  const paris = row({ location: { kind: 'country', country: 'FR', continent: 'EU' } })
  const austin = row({ location: { kind: 'country', country: 'US', continent: 'NA' } })
  const lan = row({ location: { kind: 'lan' } })
  const unlocated = row({})

  it('a server passes when its country or its region is selected', () => {
    expect(matchesFilter(berlin, filter({ location: ['country:DE'] }))).toBe(true)
    expect(matchesFilter(paris, filter({ location: ['country:DE'] }))).toBe(false)
    expect(matchesFilter(paris, filter({ location: ['region:EU'] }))).toBe(true)
    expect(matchesFilter(austin, filter({ location: ['region:EU'] }))).toBe(false)
    expect(matchesFilter(lan, filter({ location: ['lan'] }))).toBe(true)
    expect(matchesFilter(berlin, filter({ location: ['lan'] }))).toBe(false)
    expect(isFilterActive(filter({ location: ['lan'] }))).toBe(true)
  })

  it('region and country tokens OR together and AND with mod', () => {
    const ctfAustin = row({ ...austin, mod: 'ctf' })
    const ctfBerlin = row({ ...berlin, mod: 'ctf' })
    const dmBerlin = row({ ...berlin, mod: 'dm' })
    const f = filter({ location: ['region:NA', 'country:DE'], mod: ['ctf'] })
    expect(matchesFilter(ctfAustin, f)).toBe(true)
    expect(matchesFilter(ctfBerlin, f)).toBe(true)
    expect(matchesFilter(dmBerlin, f)).toBe(false)
    expect(matchesFilter(row({ ...paris, mod: 'ctf' }), f)).toBe(false)
  })

  it('an empty location set does not restrict the list', () => {
    const rows = [berlin, lan, unlocated]
    expect(filterServers(rows, filter({ location: [] }))).toEqual(rows)
    expect(isFilterActive(filter({ location: [] }))).toBe(false)
  })

  it('a server without location matches only unknown', () => {
    expect(matchesFilter(unlocated, filter({ location: ['unknown'] }))).toBe(true)
    expect(
      matchesFilter(row({ location: { kind: 'unknown' } }), filter({ location: ['unknown'] })),
    ).toBe(true)
    expect(matchesFilter(unlocated, filter({ location: ['lan', 'region:EU', 'country:DE'] }))).toBe(
      false,
    )
    expect(matchesFilter(berlin, filter({ location: ['unknown'] }))).toBe(false)
  })

  it('locationOptions lists present regions with their countries and keeps a selected absent country', () => {
    const rows = [
      austin,
      paris,
      berlin,
      row({ location: { kind: 'country', country: 'AT', continent: 'EU' } }),
      lan,
      unlocated,
    ]
    expect(locationOptions(rows, [])).toEqual([
      'region:EU',
      'country:AT',
      'country:FR',
      'country:DE',
      'region:NA',
      'country:US',
      'lan',
      'unknown',
    ])
    expect(locationOptions([berlin], ['country:JP'])).toEqual([
      'region:EU',
      'country:DE',
      'country:JP',
    ])
    expect(locationOptions([], [])).toEqual([])
  })
})
