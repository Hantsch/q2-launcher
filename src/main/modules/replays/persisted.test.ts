import { randomUUID } from 'node:crypto'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { STATE_SCHEMA_VERSION } from '@shared/constants'
import { DEFAULT_DEMO_SHORTCUTS } from '@shared/replays/demo-shortcuts'
import { EXPORT_OPTIONS_DEFAULTS } from '@shared/replays/export-options'
import { DEFAULT_HUD_OPTIONS } from '@shared/replays/hud-options'
import { EMPTY_DEMO_LIST_FILTER } from '@shared/replays/list-filter'
import { StateStore } from '../../services/state'
import { parseReplaysState, rememberLastDemo, replaysState } from './persisted'
import { installTempDir } from '../../../test-support/temp-dir'

/**
 * Story 140 D2: `parseReplaysState`'s forgiving parse of the `replays` state key - mirrors
 * `parseServersState`'s envelope/row-level-drop convention (see that describe block above).
 */
describe('parseReplaysState', () => {
  it('a missing `replays` key yields the default, empty name-templates state', () => {
    const result = parseReplaysState(undefined)
    expect(result).toEqual({
      nameTemplates: { entries: [], removedShippedIds: [] },
      extraFolders: [],
      listFilter: EMPTY_DEMO_LIST_FILTER,
      modWarning: { enabled: true, trustedMods: [] },
      listSort: null,
      demoVolume: null,
      lastDemo: null,
      hudOptions: DEFAULT_HUD_OPTIONS,
      exportOptions: EXPORT_OPTIONS_DEFAULTS,
      shortcuts: DEFAULT_DEMO_SHORTCUTS,
    })
  })

  it('modWarning loads forgivingly and round-trips', () => {
    expect(parseReplaysState({}).modWarning).toEqual({ enabled: true, trustedMods: [] })
    expect(
      parseReplaysState({ modWarning: { enabled: 'no', trustedMods: 'x' } }).modWarning,
    ).toEqual({
      enabled: true,
      trustedMods: [],
    })
    const messy = parseReplaysState({
      modWarning: { enabled: false, trustedMods: ['OpenTDM', 'opentdm', 5, '../x', '', 'ctf'] },
    })
    expect(messy.modWarning).toEqual({ enabled: false, trustedMods: ['opentdm', 'ctf'] })
    expect(parseReplaysState(JSON.parse(JSON.stringify(messy)))).toEqual(messy)
  })

  it('a corrupt replays nameTemplates row is dropped, not the list', () => {
    const validUser = { id: 'u1', kind: 'user', template: '{map}_{date}' }
    const validShipped = { id: 's1', kind: 'shipped', shippedId: 'opentdm', template: null }
    const malformedShape = { id: 'bad-shape', kind: 'user' } // missing `template`
    const malformedText = { id: 'bad-text', kind: 'user', template: '{map}/{date}' } // path separator
    const unknownKind = { id: 'bad-kind', kind: 'mystery', template: 'x' }

    const result = parseReplaysState({
      nameTemplates: {
        entries: [validUser, validShipped, malformedShape, malformedText, unknownKind],
        removedShippedIds: [],
      },
    })

    expect(result.nameTemplates.entries).toEqual([validUser, validShipped])
  })

  it('an invalid envelope (not an object) falls back to the default state wholesale', () => {
    const result = parseReplaysState({ nameTemplates: 'not an object' })
    expect(result.nameTemplates).toEqual({ entries: [], removedShippedIds: [] })
  })

  it('duplicate entry ids are deduped, first occurrence wins', () => {
    const first = { id: 'dup', kind: 'user', template: '{map}' }
    const second = { id: 'dup', kind: 'user', template: '{host}' }

    const result = parseReplaysState({
      nameTemplates: { entries: [first, second], removedShippedIds: [] },
    })

    expect(result.nameTemplates.entries).toEqual([first])
  })

  it('a shipped entry whose override text is malformed is dropped', () => {
    const badOverride = {
      id: 's1',
      kind: 'shipped',
      shippedId: 'opentdm',
      template: '{map}\\{date}',
    }
    const result = parseReplaysState({
      nameTemplates: { entries: [badOverride], removedShippedIds: [] },
    })
    expect(result.nameTemplates.entries).toEqual([])
  })

  it('a foreign replays value falls back to the default replays state', () => {
    const result = parseReplaysState('not even an object')
    expect(result).toEqual({
      nameTemplates: { entries: [], removedShippedIds: [] },
      extraFolders: [],
      listFilter: EMPTY_DEMO_LIST_FILTER,
      modWarning: { enabled: true, trustedMods: [] },
      listSort: null,
      demoVolume: null,
      lastDemo: null,
      hudOptions: DEFAULT_HUD_OPTIONS,
      exportOptions: EXPORT_OPTIONS_DEFAULTS,
      shortcuts: DEFAULT_DEMO_SHORTCUTS,
    })
  })

  it('a malformed extra folder row is dropped, its siblings survive', () => {
    const good = { id: 'f1', path: 'C:\\Demos\\Extra', addedAt: '2026-01-01T00:00:00.000Z' }
    const emptyPath = { id: 'f2', path: '', addedAt: '2026-01-01T00:00:00.000Z' }
    const missingField = { id: 'f3', path: 'C:\\Demos\\Other' }

    const result = parseReplaysState({
      nameTemplates: { entries: [], removedShippedIds: [] },
      extraFolders: [good, emptyPath, missingField],
    })

    expect(result.extraFolders).toEqual([good])
  })

  // Story 152 D2.
  it('parseReplaysState keeps a valid listSort and drops a malformed one', () => {
    const base = {
      nameTemplates: { entries: [], removedShippedIds: [] },
      extraFolders: [],
    }

    const valid = parseReplaysState({ ...base, listSort: { column: 'players', direction: 'desc' } })
    expect(valid.listSort).toEqual({ column: 'players', direction: 'desc' })
    expect(valid.nameTemplates).toEqual(base.nameTemplates)
    expect(valid.extraFolders).toEqual([])

    const malformedColumn = parseReplaysState({
      ...base,
      listSort: { column: 'nope', direction: 'desc' },
    })
    expect(malformedColumn.listSort).toBeNull()
    expect(malformedColumn.nameTemplates).toEqual(base.nameTemplates)

    const malformedShape = parseReplaysState({ ...base, listSort: 'players-desc' })
    expect(malformedShape.listSort).toBeNull()

    const missingDirection = parseReplaysState({
      ...base,
      listSort: { column: 'players' },
    })
    expect(missingDirection.listSort).toBeNull()

    expect(parseReplaysState(undefined).listSort).toBeNull()
  })

  // Story 153 D3.
  it('the demo list filter round-trips through state.json', () => {
    const base = {
      nameTemplates: { entries: [], removedShippedIds: [] },
      extraFolders: [],
    }

    const filter = {
      ...EMPTY_DEMO_LIST_FILTER,
      search: 'frag',
      favouritesOnly: true,
      tags: ['clutch'],
    }
    const result = parseReplaysState({ ...base, listFilter: filter })

    expect(result.listFilter).toEqual(filter)
    expect(result.nameTemplates).toEqual(base.nameTemplates)
    expect(result.extraFolders).toEqual([])
  })

  // Story 153 D3.
  it('an invalid stored filter degrades to the empty filter', () => {
    const base = {
      nameTemplates: { entries: [], removedShippedIds: [] },
      extraFolders: [],
    }

    const malformedShape = parseReplaysState({ ...base, listFilter: 'frag' })
    expect(malformedShape.listFilter).toEqual(EMPTY_DEMO_LIST_FILTER)
    expect(malformedShape.nameTemplates).toEqual(base.nameTemplates)

    const malformedField = parseReplaysState({
      ...base,
      listFilter: { ...EMPTY_DEMO_LIST_FILTER, minRating: 99 },
    })
    expect(malformedField.listFilter).toEqual(EMPTY_DEMO_LIST_FILTER)

    const unknownKey = parseReplaysState({
      ...base,
      listFilter: { ...EMPTY_DEMO_LIST_FILTER, bogus: true },
    })
    expect(unknownKey.listFilter).toEqual(EMPTY_DEMO_LIST_FILTER)

    expect(parseReplaysState(undefined).listFilter).toEqual(EMPTY_DEMO_LIST_FILTER)
  })

  // Story 154 D2.
  it('a stored date filter with from after to parses to no date filter, the other filters survive', () => {
    const base = {
      nameTemplates: { entries: [], removedShippedIds: [] },
      extraFolders: [],
    }

    const stored = {
      ...EMPTY_DEMO_LIST_FILTER,
      mod: 'ctf',
      tags: ['clutch'],
      date: { kind: 'custom', from: '2026-01-12', to: '2026-01-05' },
    }
    const result = parseReplaysState({ ...base, listFilter: stored })

    expect(result.listFilter.date).toBeNull()
    expect(result.listFilter.mod).toEqual('ctf')
    expect(result.listFilter.tags).toEqual(['clutch'])
  })
})

describe('parseReplaysState modWarning', () => {
  it('modWarning is a zod schema that catches garbage', () => {
    for (const modWarning of ['x', [], null]) {
      expect(parseReplaysState({ modWarning }).modWarning).toEqual({
        enabled: true,
        trustedMods: [],
      })
    }
  })
})

describe('replays state section', () => {
  let filePath: string
  let state: StateStore
  const dir = installTempDir('q2-launcher-state-replays-')

  beforeEach(async () => {
    filePath = join(dir(), `state-${randomUUID()}.json`)
    state = new StateStore(filePath, { migrations: 'none' })
    await state.load()
  })

  it('replays state round-trips through state.json and touches no other key', async () => {
    const before = await state.load()
    const extraFolders = [
      { id: 'f1', path: 'C:\\Demos\\Extra', addedAt: '2026-01-01T00:00:00.000Z' },
    ]

    replaysState(state).update((live) => ({ ...live, extraFolders }))
    await state.settle()

    const reloaded = new StateStore(filePath, { migrations: 'none' })
    const after = await reloaded.load()

    expect(replaysState(reloaded).get().extraFolders).toEqual(extraFolders)
    // No other top-level key was touched by setting replays state.
    expect({ ...after, replays: undefined }).toEqual({ ...before, replays: undefined })
  })

  it('the HUD options round-trip through state.json', async () => {
    await state.load()
    const hudOptions = {
      ...DEFAULT_HUD_OPTIONS,
      integrated: { ...DEFAULT_HUD_OPTIONS.integrated, crosshair: false },
    }

    replaysState(state).update((live) => ({ ...live, hudOptions }))
    await state.settle()

    const reloaded = new StateStore(filePath, { migrations: 'none' })
    await reloaded.load()

    expect(replaysState(reloaded).get().hudOptions.integrated.crosshair).toBe(false)
    expect(replaysState(reloaded).get().hudOptions.engine).toEqual(DEFAULT_HUD_OPTIONS.engine)
  })

  it('the last demo round-trips through state', async () => {
    const value = {
      demoId: 'a1b2c3d4e5f60718',
      installationId: 'inst-1',
      positionMs: 91_500,
      povClientNum: 3,
    }
    expect(replaysState(state).get().lastDemo).toBeNull()

    rememberLastDemo(state, value)
    await state.settle()

    const reloaded = new StateStore(filePath, { migrations: 'none' })
    await reloaded.load()
    expect(replaysState(reloaded).get().lastDemo).toEqual(value)
  })

  it('a state.json without the replays key loads the default replays state, with no schema bump', async () => {
    await writeFile(
      filePath,
      JSON.stringify({
        schemaVersion: STATE_SCHEMA_VERSION,
      }),
      'utf-8',
    )

    const reloaded = new StateStore(filePath, { migrations: 'none' })
    const doc = await reloaded.load()

    expect(replaysState(reloaded).get().extraFolders).toEqual([])
    expect(doc.schemaVersion).toBe(STATE_SCHEMA_VERSION)
  })
})

describe('parseReplaysState legacy playbackMode', () => {
  it('a stored engine playback mode is dropped on load', () => {
    const sort = { column: 'players', direction: 'desc' }
    const parsed = parseReplaysState({ playbackMode: 'engine', demoVolume: 40, listSort: sort })
    expect(parsed).not.toHaveProperty('playbackMode')
    expect(parsed.demoVolume).toBe(40)
    expect(parsed.listSort).toEqual(sort)
  })
})

describe('parseReplaysState hudOptions', () => {
  it('HUD options parse forgivingly per mode', () => {
    expect(parseReplaysState({}).hudOptions).toEqual(DEFAULT_HUD_OPTIONS)
    const engine = { ...DEFAULT_HUD_OPTIONS.engine, draw2d: 0, crosshair: false }
    const broken = parseReplaysState({
      hudOptions: { engine, integrated: { draw2d: 9, extra: true } },
    })
    expect(broken.hudOptions.integrated).toEqual(DEFAULT_HUD_OPTIONS.integrated)
    expect(broken.hudOptions.engine).toEqual(engine)
    for (const bad of ['x', 7, null, [1]])
      expect(parseReplaysState({ hudOptions: bad }).hudOptions, String(bad)).toEqual(
        DEFAULT_HUD_OPTIONS,
      )
  })
})

describe('parseReplaysState shortcuts', () => {
  it('remembered shortcuts survive a reload and a broken entry falls back to its default', () => {
    const parsed = parseReplaysState({
      shortcuts: {
        togglePause: 'p',
        cinema: 42,
        fullscreen: 'P',
        seekBack: '',
        mute: 'ArrowLeft',
      },
    })
    expect(parsed.shortcuts).toEqual({ ...DEFAULT_DEMO_SHORTCUTS, togglePause: 'P' })
    expect(parseReplaysState({ shortcuts: { mute: 'x', addComment: 'X' } }).shortcuts).toEqual({
      ...DEFAULT_DEMO_SHORTCUTS,
      mute: 'X',
    })
  })
})

describe('parseReplaysState shortcuts uniqueness', () => {
  it('a reserved stored key takes its default', () => {
    expect(parseReplaysState({ shortcuts: { cinema: 'Escape' } }).shortcuts).toEqual(
      DEFAULT_DEMO_SHORTCUTS,
    )
  })

  it('a default already taken by an earlier action resets the whole map', () => {
    const parsed = parseReplaysState({ shortcuts: { togglePause: 'F', fullscreen: '' } })
    expect(parsed.shortcuts).toEqual(DEFAULT_DEMO_SHORTCUTS)
    const keys = Object.values(parsed.shortcuts).map((k) => k.toUpperCase())
    expect(new Set(keys).size).toBe(keys.length)
  })
})

describe('parseReplaysState exportOptions', () => {
  it('an unreadable stored exportOptions falls back to the defaults', () => {
    for (const bad of ['x', 7, null, [1, 2]])
      expect(parseReplaysState({ exportOptions: bad }).exportOptions, String(bad)).toEqual(
        EXPORT_OPTIONS_DEFAULTS,
      )
  })

  it('one bad export option field keeps the others', () => {
    const got = parseReplaysState({
      exportOptions: { resolution: '720p', fps: 24, speed: 2, nameTemplate: '{nope}' },
    }).exportOptions
    expect(got).toEqual({
      ...EXPORT_OPTIONS_DEFAULTS,
      resolution: '720p',
      speed: 2,
    })
  })
})

describe('parseReplaysState lastDemo', () => {
  it('a malformed last demo reads as none and keeps the rest of the section', () => {
    const good = {
      demoId: 'a1b2c3d4e5f60718',
      installationId: 'i',
      positionMs: 5,
      povClientNum: null,
    }
    expect(parseReplaysState({ lastDemo: good }).lastDemo).toEqual(good)
    const bads = [
      'x',
      null,
      { ...good, demoId: 'C:\\demos\\a.dm2' },
      { ...good, positionMs: -1 },
      { ...good, positionMs: 1.5 },
      { ...good, povClientNum: -2 },
      { ...good, installationId: '' },
    ]
    for (const bad of bads) {
      const parsed = parseReplaysState({ lastDemo: bad, demoVolume: 40 })
      expect(parsed.lastDemo, JSON.stringify(bad)).toBeNull()
      expect(parsed.demoVolume).toBe(40)
    }
  })
})

describe('parseReplaysState demoVolume', () => {
  it('demoVolume parses forgivingly', () => {
    expect(parseReplaysState({}).demoVolume).toBeNull()
    expect(parseReplaysState({ demoVolume: 0 }).demoVolume).toBe(0)
    expect(parseReplaysState({ demoVolume: 100 }).demoVolume).toBe(100)
    for (const bad of [-1, 101, 42.5, '40', null, Number.NaN, { percent: 40 }])
      expect(parseReplaysState({ demoVolume: bad }).demoVolume, String(bad)).toBeNull()
  })
})
