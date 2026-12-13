import { describe, expect, it } from 'vitest'
import { en } from '../../renderer/src/i18n/bundle'
import {
  ENGINE_MODE_CAPABILITIES,
  INTEGRATED_CAPABILITIES,
  PLAYER_FEATURES,
  R1Q2_CAPABILITIES,
  INITIAL_PLAYER_VIEW,
  hudOptionsSchema,
  hudStatsSchema,
  playerCapabilitiesSchema,
  playerCommandSchema,
  playerEventSchema,
  povInfoSchema,
  reducePlayerView,
  type PlayerEvent,
  type PlayerView,
  playerModeSchema as reExportedModeSchema,
  unavailableReason,
  type PlayerCapabilities,
} from './player-api'
import { playerModeSchema } from './player-mode'
import { SPEED_STEPS } from './timeline'

const validCommands: unknown[] = [
  { kind: 'load', demoId: 'd1', installationId: 'i1' },
  { kind: 'load', demoId: 'd1', installationId: 'i1', startAtMs: 0 },
  { kind: 'play' },
  { kind: 'pause' },
  { kind: 'togglePause' },
  { kind: 'seek', target: { kind: 'relative', ms: -5000 } },
  { kind: 'seek', target: { kind: 'absolute', ms: 0 } },
  { kind: 'seek', target: { kind: 'percent', percent: 0 } },
  { kind: 'seek', target: { kind: 'percent', percent: 100 } },
  { kind: 'seek', target: { kind: 'percent', percent: 33.5 } },
  ...SPEED_STEPS.map((value) => ({ kind: 'setSpeed', value })),
  { kind: 'step', frames: 1 },
  { kind: 'step', frames: -1 },
  { kind: 'setVolume', percent: 50, muted: false },
  { kind: 'setHud', options: { draw2d: 2, crosshair: false } },
  { kind: 'setPov', clientNum: 0 },
  { kind: 'console', line: 'timescale 2' },
  { kind: 'unload' },
]

const invalidCommands: unknown[] = [
  { kind: 'setSpeed', value: 3 },
  { kind: 'step', frames: 2 },
  { kind: 'seek', target: { kind: 'absolute', ms: -1 } },
  { kind: 'seek', target: { kind: 'percent', percent: 101 } },
  { kind: 'console', line: 'echo\u0007' },
  { kind: 'play', extra: true },
  { kind: 'setVolume', percent: 101, muted: false },
  { kind: 'load', demoId: '', installationId: 'i1' },
]

describe('the player command schema', () => {
  it.each(validCommands)('a valid command of every kind parses: %j', (command) => {
    expect(playerCommandSchema.safeParse(command).success).toBe(true)
  })

  it.each(invalidCommands)('playerCommandSchema rejects out-of-range commands: %j', (command) => {
    expect(playerCommandSchema.safeParse(command).success).toBe(false)
  })

  it('player-api re-exports the player mode from player-mode', () => {
    expect(reExportedModeSchema).toBe(playerModeSchema)
  })
})

const validEvents: unknown[] = [
  { kind: 'ready', mode: 'integrated', capabilities: INTEGRATED_CAPABILITIES },
  { kind: 'loading', progress: null },
  { kind: 'loading', progress: 0.5 },
  { kind: 'loaded', map: 'q2dm1', durationMs: 60000, pov: { clientNum: 0, name: 'Bob' } },
  { kind: 'loaded', map: 'q2dm1', durationMs: null, pov: null },
  { kind: 'position', positionMs: 10, durationMs: null },
  { kind: 'paused', paused: true },
  { kind: 'seeking', active: false },
  { kind: 'speed', value: 2 },
  { kind: 'map', map: 'q2dm2' },
  { kind: 'pov', pov: { clientNum: 3, name: 'Bob' } },
  { kind: 'pov', pov: null },
  { kind: 'players', players: [{ clientNum: 0, name: 'Ann' }] },
  { kind: 'hud', stats: { health: 100, armor: 50, ammo: 10, frags: 2 } },
  { kind: 'volume', percent: 55, muted: false },
  { kind: 'finished' },
  { kind: 'error', key: 'replays.player.err' },
  { kind: 'error', key: 'replays.player.err', params: { a: 'b' } },
  { kind: 'ended' },
]

const invalidEvents: unknown[] = [
  { kind: 'ended', extra: true },
  { kind: 'pov', pov: { clientNum: -1, name: 'Bob' } },
  { kind: 'error', key: '' },
  { kind: 'paused', paused: 'yes' },
]

describe('the player event schema', () => {
  it.each(validEvents)('a valid event of every kind parses: %j', (event) => {
    expect(playerEventSchema.safeParse(event).success).toBe(true)
  })

  it('every event kind is covered by a valid event', () => {
    const kinds = new Set(validEvents.map((e) => (e as { kind: string }).kind))
    expect(kinds).toEqual(new Set(playerEventSchema.options.map((o) => o.shape.kind.value)))
  })

  it.each(invalidEvents)('playerEventSchema rejects malformed events: %j', (event) => {
    expect(playerEventSchema.safeParse(event).success).toBe(false)
  })

  it('valid hud options, pov info, hud stats and capabilities parse', () => {
    const hud = { draw2d: 2, chatHud: true, crosshair: false, demoBar: true, showPause: false }
    expect(hudOptionsSchema.safeParse(hud).success).toBe(true)
    expect(hudOptionsSchema.safeParse({ ...hud, draw2d: 3 }).success).toBe(false)
    expect(povInfoSchema.safeParse({ clientNum: 0, name: 'a' }).success).toBe(true)
    expect(povInfoSchema.safeParse({ clientNum: -1, name: 'a' }).success).toBe(false)
    expect(hudStatsSchema.safeParse({ health: 1, armor: 2, ammo: 3, frags: 4 }).success).toBe(true)
    expect(hudStatsSchema.safeParse({ health: 1, armor: 2, ammo: 3 }).success).toBe(false)
    for (const caps of [ENGINE_MODE_CAPABILITIES, R1Q2_CAPABILITIES, INTEGRATED_CAPABILITIES]) {
      expect(playerCapabilitiesSchema.safeParse(caps).success).toBe(true)
    }
    expect(playerCapabilitiesSchema.safeParse({ ...R1Q2_CAPABILITIES, extra: true }).success).toBe(
      false,
    )
  })
})

describe('player capabilities', () => {
  it('the capability sets match the mode table', () => {
    expect(ENGINE_MODE_CAPABILITIES).toEqual({
      seek: true,
      speed: true,
      step: false,
      volume: true,
      hud: true,
      export: false,
      pov: false,
      formats: ['dm2', 'mvd2'],
    })
    expect(R1Q2_CAPABILITIES).toEqual({
      seek: false,
      speed: false,
      step: false,
      volume: false,
      hud: false,
      export: false,
      pov: false,
      formats: ['dm2'],
    })
    expect(INTEGRATED_CAPABILITIES).toEqual({
      seek: true,
      speed: true,
      step: true,
      volume: true,
      hud: true,
      export: true,
      pov: true,
      formats: ['dm2', 'mvd2'],
    })
  })

  const sets: PlayerCapabilities[] = [
    ENGINE_MODE_CAPABILITIES,
    R1Q2_CAPABILITIES,
    INTEGRATED_CAPABILITIES,
  ]

  function stringAt(path: string): unknown {
    return path
      .split('.')
      .reduce<unknown>(
        (acc, key) =>
          acc && typeof acc === 'object' && key in acc
            ? (acc as Record<string, unknown>)[key]
            : undefined,
        en,
      )
  }

  it.each(sets.flatMap((caps) => PLAYER_FEATURES.map((feature) => [caps, feature] as const)))(
    'every unavailable reason is a translated key (%#)',
    (caps, feature) => {
      const key = unavailableReason(caps, feature)
      if (key === null) return
      expect(key.startsWith(`replays.player.unavailable.${feature}`)).toBe(true)
      const message = stringAt(key)
      expect(typeof message).toBe('string')
      expect((message as string).length).toBeGreaterThan(0)
    },
  )

  it('a present feature has no unavailable reason', () => {
    for (const feature of PLAYER_FEATURES) {
      expect(unavailableReason(INTEGRATED_CAPABILITIES, feature)).toBeNull()
    }
  })
})

describe('reducePlayerView', () => {
  const pos = (positionMs: number, durationMs: number | null = null): PlayerEvent => ({
    kind: 'position',
    positionMs,
    durationMs,
  })
  const fold = (events: PlayerEvent[]): PlayerView =>
    events.reduce<PlayerView | null>(reducePlayerView, null) ?? INITIAL_PLAYER_VIEW
  const pov = { clientNum: 3, name: 'Bob' }

  it('a sequence of player events folds into the view', () => {
    const loadedView = fold([{ kind: 'loaded', map: 'q2dm1', durationMs: 60000, pov }])
    expect(loadedView).toEqual({ ...INITIAL_PLAYER_VIEW, map: 'q2dm1', durationMs: 60000, pov })
    expect(fold([{ kind: 'paused', paused: true }])).toMatchObject({
      paused: true,
      pauseReported: true,
    })
    const afterSeek = reducePlayerView(
      reducePlayerView(fold([{ kind: 'ended' }]), { kind: 'seeking', active: false }),
      { kind: 'seeking', active: false },
    )
    expect(afterSeek).toMatchObject({ seeking: false, ended: true })
    expect(
      reducePlayerView(fold([{ kind: 'ended' }]), { kind: 'seeking', active: true }),
    ).toMatchObject({ seeking: true, ended: false })
    const view = fold([
      { kind: 'loaded', map: 'q2dm1', durationMs: 60000, pov: null },
      pos(1000, 0),
      { kind: 'speed', value: 2 },
      { kind: 'map', map: 'q2dm2' },
      { kind: 'pov', pov },
      { kind: 'finished' },
      { kind: 'seeking', active: true },
      { kind: 'error', key: 'replays.player.err', params: { a: 'b' } },
    ])
    expect(view).toEqual({
      ...INITIAL_PLAYER_VIEW,
      positionMs: 1000,
      durationMs: 60000,
      seeking: true,
      speed: 2,
      map: 'q2dm2',
      pov,
      error: { key: 'replays.player.err', params: { a: 'b' } },
    })
    const ended = reducePlayerView(view, { kind: 'ended' })
    expect(ended.ended).toBe(true)
    expect(
      reducePlayerView(ended, { kind: 'loaded', map: 'm', durationMs: null, pov: null }),
    ).toMatchObject({ ended: false, error: null, durationMs: 60000 })
    expect(reducePlayerView(null, { kind: 'loading', progress: null })).toBe(INITIAL_PLAYER_VIEW)
  })

  it('a reported pause state wins over a still position', () => {
    const view = fold([{ kind: 'paused', paused: false }, pos(5), pos(5), pos(5), pos(5)])
    expect(view).toMatchObject({ paused: false, pauseReported: true, stillCount: 3 })
  })

  it('a reported paused state stays as reported while the position changes', () => {
    const view = fold([{ kind: 'paused', paused: true }, pos(5), pos(6), pos(7)])
    expect(view).toMatchObject({ paused: true, pauseReported: true, positionMs: 7, stillCount: 0 })
    expect(reducePlayerView(view, { kind: 'paused', paused: false }).paused).toBe(false)
  })

  it('a still position reads as paused when no pause state is reported', () => {
    let view = fold([pos(5), pos(5)])
    expect(view.paused).toBe(false)
    view = reducePlayerView(view, pos(5))
    expect(view.paused).toBe(true)
    expect(reducePlayerView(view, pos(6)).paused).toBe(false)
  })
})

describe('player contract: point of view', () => {
  it('setPov takes a non-negative client number', () => {
    expect(playerCommandSchema.safeParse({ kind: 'setPov', clientNum: 3 }).success).toBe(true)
    expect(playerCommandSchema.safeParse({ kind: 'setPov', clientNum: -1 }).success).toBe(false)
    expect(playerCommandSchema.safeParse({ kind: 'setPov', clientNum: 1.5 }).success).toBe(false)
  })

  it('integrated mode declares mvd2 among its formats', () => {
    expect(INTEGRATED_CAPABILITIES.formats).toContain('mvd2')
    expect(INTEGRATED_CAPABILITIES.pov).toBe(true)
  })

  it('engine mode cannot choose the point of view', () => {
    const key = 'replays.player.unavailable.povEngineMode'
    expect(unavailableReason(ENGINE_MODE_CAPABILITIES, 'pov')).toBe(key)
    expect(unavailableReason(R1Q2_CAPABILITIES, 'pov')).toBe(key)
    expect(unavailableReason(INTEGRATED_CAPABILITIES, 'pov')).toBeNull()
  })

  it('a players event replaces the roster in the view', () => {
    const a = { clientNum: 0, name: 'Ann' }
    const b = { clientNum: 1, name: 'Bob' }
    const first = reducePlayerView(null, { kind: 'players', players: [a, b] })
    expect(first.players).toEqual([a, b])
    expect(reducePlayerView(first, { kind: 'players', players: [b] }).players).toEqual([b])
  })
})
