// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { PlayerCommand, PlayerEvent } from '@shared/replays/player-api'
import { en } from '../../../i18n/bundle'
import { adaptEngineModule, type EngineHost } from './engine-module'
import factory, { type FakeEngineCounters, type FakeEngineState } from './fake-engine'
import type { IntegratedHooks } from './integrated-session'
import { createIntegratedPlayer } from './integrated-player'
import {
  flushIntegratedAudio,
  pauseIntegratedAudio,
  setIntegratedVolume,
} from './integrated-session'

vi.mock('./engine-loader', () => ({ engineLoader: { load: vi.fn(), discard: vi.fn() } }))
vi.mock('./integrated-session', () => ({
  playIntegrated: vi.fn(),
  stopIntegrated: vi.fn(),
  setIntegratedVolume: vi.fn(),
  pauseIntegratedAudio: vi.fn(),
  flushIntegratedAudio: vi.fn(),
  holdIntegratedAudio: vi.fn(),
  onEngineLost: vi.fn(() => () => undefined),
}))

const counters = (): FakeEngineCounters =>
  (globalThis as unknown as { __q2lFakeEngine: FakeEngineCounters }).__q2lFakeEngine

afterEach(() => {
  delete (globalThis as unknown as { __q2lFakeEngine?: unknown }).__q2lFakeEngine
})

const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve))

function textAt(key: string): unknown {
  return key
    .split('.')
    .reduce<unknown>(
      (acc, part) =>
        acc && typeof acc === 'object' ? (acc as Record<string, unknown>)[part] : undefined,
      en,
    )
}

async function setup(opts: { stop?: () => Promise<void>; durationMs?: number | null } = {}) {
  const canvas = document.createElement('canvas')
  canvas.getContext = (() => null) as typeof canvas.getContext
  const raw = await factory({ canvas, noInitialRun: true, locateFile: (p) => p })
  const host = adaptEngineModule(raw, canvas)
  const pauseLoop = vi.spyOn(host, 'pauseLoop')
  const ccall = vi.spyOn(raw, 'ccall')

  let clock = 0
  let nextId = 1
  const queue = new Map<number, () => void>()
  const hooks: IntegratedHooks[] = []
  const lostListeners: (() => void)[] = []
  const play = vi.fn((_args: { demoId: string; installationId: string }, h: IntegratedHooks) => {
    hooks.push(h)
    return Promise.resolve()
  })
  const stop = vi.fn(opts.stop ?? (() => Promise.resolve()))
  const loadEngine = vi.fn(() => Promise.resolve(host))
  const discardEngine = vi.fn()
  const player = createIntegratedPlayer({
    now: () => clock,
    requestFrame: (cb) => {
      queue.set(nextId, cb)
      return nextId++
    },
    cancelFrame: (id) => {
      queue.delete(id)
    },
    loadEngine,
    discardEngine,
    play,
    stop,
    durationOf: () => opts.durationMs ?? 60000,
    onLost: (listener) => {
      lostListeners.push(listener)
      return () => undefined
    },
  })
  const events: PlayerEvent[] = []
  player.subscribe((e) => events.push(e))

  /** Runs every queued animation-frame callback once, as one browser frame would. */
  const runFrame = (atMs?: number): void => {
    if (atMs !== undefined) clock = atMs
    const due = [...queue.values()]
    queue.clear()
    for (const cb of due) cb()
  }
  /** The engine publishes a new frame with these fields changed. */
  const frameWith = (patch: Partial<FakeEngineState> = {}, atMs?: number): void => {
    Object.assign(counters().state, patch)
    counters().state.frameSeq += 1
    runFrame(atMs)
  }

  const load = async (command: Partial<Extract<PlayerCommand, { kind: 'load' }>> = {}) => {
    const out = player.send({ kind: 'load', demoId: 'd1', installationId: 'i1', ...command })
    await flush()
    return out
  }
  /** A loaded session whose baseline is the published struct; events start empty. */
  const started = async () => {
    await load()
    runFrame()
    hooks[0].onLoading()
    hooks[0].onPlaying()
    events.length = 0
    counters().bridgeCalls.length = 0
  }
  return {
    host,
    player,
    events,
    play,
    stop,
    loadEngine,
    discardEngine,
    hooks,
    queue,
    loseContext: () => lostListeners.forEach((l) => l()),
    pauseLoop,
    ccall,
    runFrame,
    frameWith,
    load,
    started,
  }
}

const ROSTER = [
  { clientNum: 0, name: 'FlowPlayer' },
  { clientNum: 1, name: 'FlowRival' },
]

const kinds = (events: PlayerEvent[]): string[] => events.map((e) => e.kind)

describe('integrated player volume', () => {
  it("the remembered start volume reaches the strip's volume as a volume event", async () => {
    const t = await setup()
    await t.load()
    t.hooks[0].onVolume?.({ percent: 55, muted: false })
    expect(t.events).toContainEqual({ kind: 'volume', percent: 55, muted: false })
  })
})

describe('integrated player paused load', () => {
  it('a paused load runs no frame before play', async () => {
    const t = await setup()
    await t.load({ startPaused: true })
    expect(t.play).toHaveBeenCalledTimes(1)
    expect(counters().bridgeCalls).toEqual([['q2l_set_paused', 1]])
    expect(counters().frames).toBe(0)
    expect(counters().state.paused).toBe(1)
  })

  it('a paused load reports itself paused once loaded', async () => {
    const t = await setup()
    await t.load({ startPaused: true })
    t.runFrame()
    t.hooks[0].onLoading()
    t.hooks[0].onPlaying()
    expect(t.events).toContainEqual({ kind: 'paused', paused: true })
  })

  it('a paused load reports its start position even when the loaded state already held it', async () => {
    const t = await setup()
    counters().state.positionMs = 21000
    await t.load({ startPaused: true, startAtMs: 21000 })
    t.runFrame()
    t.hooks[0].onLoading()
    t.hooks[0].onPlaying()
    t.frameWith()
    expect(t.events.filter((e) => e.kind === 'position')).toEqual([
      { kind: 'position', positionMs: 21000, durationMs: 60000 },
    ])
  })

  it('a load without startPaused leaves the engine unpaused', async () => {
    const t = await setup()
    await t.load()
    expect(counters().bridgeCalls).toEqual([])
  })
})

describe('integrated player lost context', () => {
  it('a lost GL context stops the frame loop and no frame calls into the module again', async () => {
    const t = await setup()
    await t.started()
    expect(t.queue.size).toBe(1)
    t.loseContext()
    expect(t.queue.size).toBe(0)
    const before = counters().frames
    t.runFrame()
    expect(counters().frames).toBe(before)
  })
})

describe('integrated player commands', () => {
  it('an absolute seek calls q2l_seek once with mode 1 and the milliseconds', async () => {
    const t = await setup()
    await t.started()
    const out = t.player.send({ kind: 'seek', target: { kind: 'absolute', ms: 65000 } })
    expect(out.ok).toBe(true)
    expect(counters().bridgeCalls).toEqual([['q2l_seek', 1, 65000]])
  })

  it('relative and percent seeks use modes 0 and 2', async () => {
    const t = await setup()
    await t.started()
    t.player.send({ kind: 'seek', target: { kind: 'relative', ms: -10000 } })
    t.player.send({ kind: 'seek', target: { kind: 'percent', percent: 50 } })
    expect(counters().bridgeCalls).toEqual([
      ['q2l_seek', 0, -10000],
      ['q2l_seek', 2, 50],
    ])
  })

  it('a seek flushes the queued sound', async () => {
    const t = await setup()
    await t.started()
    vi.mocked(flushIntegratedAudio).mockClear()
    const order: string[] = []
    vi.mocked(flushIntegratedAudio).mockImplementation(() => {
      order.push(`flush after ${counters().bridgeCalls.length} seeks`)
    })
    t.player.send({ kind: 'seek', target: { kind: 'absolute', ms: 65000 } })
    t.player.send({ kind: 'seek', target: { kind: 'relative', ms: -10000 } })
    t.player.send({ kind: 'seek', target: { kind: 'percent', percent: 50 } })
    t.frameWith({ paused: 1 })
    t.player.send({ kind: 'step', frames: 1 })
    expect(order).toEqual([
      'flush after 1 seeks',
      'flush after 2 seeks',
      'flush after 3 seeks',
      'flush after 4 seeks',
    ])
    vi.mocked(flushIntegratedAudio).mockReset()
  })

  it('pause, play, toggle, speed and volume reach the engine bridge', async () => {
    const t = await setup()
    await t.started()
    t.player.send({ kind: 'pause' })
    t.player.send({ kind: 'play' })
    t.player.send({ kind: 'togglePause' })
    t.frameWith()
    t.player.send({ kind: 'togglePause' })
    t.player.send({ kind: 'setSpeed', value: 2 })
    t.player.send({ kind: 'setVolume', percent: 50, muted: false })
    t.player.send({ kind: 'setVolume', percent: 50, muted: true })
    expect(counters().bridgeCalls).toEqual([
      ['q2l_set_paused', 1],
      ['q2l_set_paused', 0],
      ['q2l_set_paused', 1],
      ['q2l_set_paused', 0],
      ['q2l_set_speed', 2],
    ])
    expect(vi.mocked(setIntegratedVolume).mock.calls).toEqual([
      [{ percent: 50, muted: false }],
      [{ percent: 50, muted: true }],
    ])
  })

  it('a step while playing is refused and a step while paused seeks one server frame', async () => {
    const t = await setup()
    await t.started()
    const playing = t.player.send({ kind: 'step', frames: 1 })
    expect(playing).toEqual({ ok: false, error: { key: 'replays.player.error.stepWhilePlaying' } })
    expect(counters().bridgeCalls).toEqual([])
    t.frameWith({ paused: 1 })
    expect(t.player.send({ kind: 'step', frames: -1 }).ok).toBe(true)
    expect(counters().bridgeCalls).toEqual([['q2l_seek', 0, -100]])
  })

  it('HUD options set one cvar each and leave the others alone', async () => {
    const t = await setup()
    await t.started()
    t.ccall.mockClear()
    t.player.send({ kind: 'setHud', options: { draw2d: 2, crosshair: false, showPause: true } })
    expect(t.ccall.mock.calls).toEqual([
      ['q2l_set_cvar', null, ['string', 'string'], ['scr_draw2d', '2']],
      ['q2l_set_cvar', null, ['string', 'string'], ['crosshair', '0']],
      ['q2l_set_cvar', null, ['string', 'string'], ['scr_showpause', '1']],
    ])
  })

  it('turning the 2D HUD off sets scr_draw2d 0 in the engine', async () => {
    const t = await setup()
    await t.started()
    t.ccall.mockClear()
    t.player.send({ kind: 'setHud', options: { draw2d: 0 } })
    expect(t.ccall.mock.calls).toEqual([
      ['q2l_set_cvar', null, ['string', 'string'], ['scr_draw2d', '0']],
    ])
  })

  it('a console line with a control character is refused and never reaches the engine', async () => {
    const t = await setup()
    await t.started()
    t.ccall.mockClear()
    const out = t.player.send({ kind: 'console', line: 'say hi\u0007' })
    expect(out).toEqual({ ok: false, error: { key: 'replays.playback.error.invalidCommand' } })
    expect(t.ccall).not.toHaveBeenCalled()
    expect(t.player.send({ kind: 'console', line: 'say hi' }).ok).toBe(true)
    expect(t.ccall).toHaveBeenCalledWith('q2l_console', null, ['string'], ['say hi'])
  })

  it('commands before the demo is loaded find no session', async () => {
    const t = await setup()
    expect(t.player.send({ kind: 'pause' })).toEqual({
      ok: false,
      error: { key: 'replays.playback.error.noSession' },
    })
    await t.load()
    expect(t.player.send({ kind: 'seek', target: { kind: 'absolute', ms: 0 } }).ok).toBe(false)
    expect(counters().bridgeCalls).toEqual([])
  })
})

describe('integrated player load', () => {
  it('the integrated player can step, export, show the HUD, seek, change speed and volume, and plays dm2', async () => {
    const t = await setup()
    const expected = {
      seek: true,
      speed: true,
      step: true,
      volume: true,
      hud: true,
      export: true,
      pov: true,
      formats: ['dm2', 'mvd2'],
    }
    expect(t.player.mode).toBe('integrated')
    expect(t.player.capabilities).toEqual(expected)
    await t.load()
    expect(t.events[0]).toEqual({ kind: 'ready', mode: 'integrated', capabilities: expected })
  })

  it('a load pauses the host loop, ticks the engine once per frame and seeks to the start position after loaded', async () => {
    const t = await setup({ durationMs: 90000 })
    counters().state.map = 'q2dm1'
    counters().state.povName = 'Player'
    await t.load({ startAtMs: 30000 })
    expect(t.pauseLoop).toHaveBeenCalledOnce()
    expect(t.play).toHaveBeenCalledWith({ demoId: 'd1', installationId: 'i1' }, expect.anything())
    t.runFrame()
    t.runFrame()
    expect(counters().frames).toBe(2)
    t.hooks[0].onLoading()
    t.hooks[0].onPlaying()
    expect(t.events.slice(1)).toEqual([
      { kind: 'loading', progress: null },
      { kind: 'loaded', map: 'q2dm1', durationMs: 90000, pov: { clientNum: 0, name: 'Player' } },
    ])
    expect(counters().bridgeCalls).toEqual([['q2l_seek', 1, 30000]])
  })

  it('a refused play emits its key with the params as text', async () => {
    const t = await setup()
    await t.load()
    t.hooks[0].onRefused({
      key: 'replays.integrated.error.dataTooLarge',
      params: { sizeMb: 900 },
      canPlayInEngineMode: true,
    })
    expect(t.events.at(-1)).toEqual({
      kind: 'error',
      key: 'replays.integrated.error.dataTooLarge',
      params: { sizeMb: '900' },
    })
  })
})

describe('integrated player events', () => {
  it('a frame with an unchanged state emits nothing', async () => {
    const t = await setup()
    await t.started()
    t.frameWith()
    t.runFrame()
    // A struct change without a new frame_seq is not a frame.
    counters().state.paused = 1
    t.runFrame()
    expect(t.events).toEqual([])
  })

  it('a pause between frames emits exactly one paused event', async () => {
    const t = await setup()
    await t.started()
    t.player.send({ kind: 'pause' })
    t.frameWith()
    t.frameWith()
    expect(t.events).toEqual([{ kind: 'paused', paused: true }])
  })

  it('pausing the player pauses the audio output', async () => {
    const t = await setup()
    await t.started()
    vi.mocked(pauseIntegratedAudio).mockClear()
    t.player.send({ kind: 'pause' })
    t.frameWith()
    expect(pauseIntegratedAudio).toHaveBeenLastCalledWith(true)
    t.player.send({ kind: 'play' })
    t.frameWith()
    expect(pauseIntegratedAudio).toHaveBeenLastCalledWith(false)
  })

  it('state changes emit seeking, speed, map, pov and hud only when they change', async () => {
    const t = await setup()
    await t.started()
    t.frameWith({
      seeking: 1,
      speed: 2,
      map: 'q2dm2',
      povClient: 3,
      povName: 'Bob',
      stats: [100, 50, 20, 7],
    })
    t.frameWith({ map: '' })
    t.frameWith()
    expect(t.events).toEqual([
      { kind: 'seeking', active: true },
      { kind: 'speed', value: 2 },
      { kind: 'map', map: 'q2dm2' },
      { kind: 'pov', pov: { clientNum: 3, name: 'Bob' } },
      { kind: 'hud', stats: { health: 100, armor: 50, ammo: 20, frags: 7 } },
    ])
  })

  it('sixty position changes in one second emit at most eleven position events', async () => {
    const t = await setup()
    await t.started()
    let last = 0
    for (let i = 0; i < 60; i++) {
      last = 1000 + i * 17
      t.frameWith({ positionMs: last }, (i * 1000) / 60)
    }
    const positions = t.events.filter((e) => e.kind === 'position')
    expect(positions.length).toBeGreaterThan(0)
    expect(positions.length).toBeLessThanOrEqual(11)
    expect(positions[0]).toEqual({ kind: 'position', positionMs: 1000, durationMs: 60000 })
    expect(t.player.latestPosition()).toBe(last)
  })

  it('a position held back by the throttle goes out on a later frame', async () => {
    const t = await setup()
    await t.started()
    t.frameWith({ positionMs: 500 }, 0)
    t.frameWith({ positionMs: 600 }, 50)
    t.frameWith({}, 150)
    expect(
      t.events.filter((e) => e.kind === 'position').map((e) => 'positionMs' in e && e.positionMs),
    ).toEqual([500, 600])
  })

  it('the frame after a seek reports its position unthrottled', async () => {
    const t = await setup()
    await t.started()
    t.frameWith({ positionMs: 500 }, 0)
    t.player.send({ kind: 'seek', target: { kind: 'absolute', ms: 9000 } })
    t.frameWith({ positionMs: 9000 }, 10)
    expect(
      t.events.filter((e) => e.kind === 'position').map((e) => 'positionMs' in e && e.positionMs),
    ).toEqual([500, 9000])
  })

  it('a throwing engine frame stops the loop and reports an engine error once', async () => {
    const t = await setup()
    await t.started()
    vi.spyOn(t.host.module, '_q2l_frame').mockImplementation(() => {
      throw new Error('wasm trap')
    })
    t.runFrame()
    t.runFrame()
    expect(t.queue.size).toBe(0)
    expect(t.events).toEqual([
      { kind: 'error', key: 'replays.integrated.error.engine', params: { detail: 'wasm trap' } },
    ])
  })

  it('a rising error_seq emits the engine error key with the text as detail', async () => {
    const t = await setup()
    await t.started()
    t.frameWith({ errorSeq: 1, error: 'Bad demo frame' })
    t.frameWith()
    expect(t.events).toEqual([
      {
        kind: 'error',
        key: 'replays.integrated.error.engine',
        params: { detail: 'Bad demo frame' },
      },
    ])
  })

  it('a finished demo emits finished once, however many frames follow', async () => {
    const t = await setup()
    await t.started()
    t.frameWith({ demoState: 1 })
    t.frameWith({ demoState: 3 })
    t.frameWith()
    t.frameWith()
    t.hooks[0].onFinished()
    expect(kinds(t.events)).toEqual(['finished'])
  })

  it('a demo state left over from the previous demo is not diffed before loaded', async () => {
    const t = await setup()
    counters().state.demoState = 3
    await t.load()
    t.frameWith()
    t.frameWith()
    expect(kinds(t.events)).toEqual(['ready'])
    t.hooks[0].onLoading()
    t.hooks[0].onPlaying()
    t.events.length = 0
    t.frameWith()
    t.frameWith()
    expect(kinds(t.events)).toEqual([])
    t.frameWith({ demoState: 1 })
    t.frameWith({ demoState: 3 })
    t.frameWith()
    expect(kinds(t.events)).toEqual(['finished'])
  })

  it('a command that fails schema validation is refused and never reaches the engine', async () => {
    const t = await setup()
    await t.started()
    t.ccall.mockClear()
    const out = t.player.send({ kind: 'bogus' } as unknown as PlayerCommand)
    expect(out).toEqual({ ok: false, error: { key: 'replays.playback.error.invalidCommand' } })
    expect(t.ccall).not.toHaveBeenCalled()
    expect(counters().bridgeCalls).toEqual([])
  })

  it('setPov on a dm2 is refused', async () => {
    const t = await setup()
    await t.started()
    const out = t.player.send({ kind: 'setPov', clientNum: 1 })
    expect(out).toEqual({ ok: false, error: { key: 'replays.player.error.povNeedsMvd2' } })
    expect(counters().bridgeCalls).toEqual([])
  })

  it('setPov reaches the bridge as a client number', async () => {
    const t = await setup()
    await t.started()
    t.frameWith({ mvd: 1, players: ROSTER })
    expect(t.player.send({ kind: 'setPov', clientNum: 1 })).toEqual({ ok: true, value: undefined })
    expect(counters().bridgeCalls).toEqual([['q2l_set_pov', 1]])
    expect(t.player.send({ kind: 'setPov', clientNum: 9 })).toEqual({
      ok: false,
      error: { key: 'replays.playback.error.invalidCommand' },
    })
  })

  it('the engine following nobody is reported as no watched player', async () => {
    const t = await setup()
    await t.started()
    t.frameWith({ povClient: 1, povName: 'Bob' })
    t.events.length = 0
    t.frameWith({ povClient: -1, povName: '' })
    expect(t.events).toEqual([{ kind: 'pov', pov: null }])
  })

  it('choosing a player reports the new point of view', async () => {
    const t = await setup()
    await t.started()
    t.frameWith({ mvd: 1, players: ROSTER })
    expect(t.events).toEqual([{ kind: 'players', players: ROSTER }])
    t.events.length = 0
    t.player.send({ kind: 'setPov', clientNum: 1 })
    t.frameWith()
    expect(t.events).toEqual([{ kind: 'pov', pov: { clientNum: 1, name: 'FlowRival' } }])
  })

  it.each([
    ['an older struct', { version: 1 }],
    ['an engine built without MVD2', { formats: 1 }],
  ])('%s is refused at load', async (_name, patch) => {
    const t = await setup()
    await t.load()
    t.runFrame()
    Object.assign(counters().state, patch)
    counters().state.frameSeq += 1
    t.runFrame()
    t.hooks[0].onPlaying()
    expect(t.events.filter((e) => e.kind === 'error' || e.kind === 'loaded')).toEqual([
      { kind: 'error', key: 'replays.integrated.error.engineOutdated' },
    ])
  })
})

describe('integrated player engine failures', () => {
  it('an engine error recorded during the demo command is reported instead of loaded', async () => {
    const t = await setup()
    counters().failOn = 'load'
    t.play.mockImplementation((_args, h) => {
      t.hooks.push(h)
      t.host.module.callMain(['+demo', 'd1.dm2'])
      return Promise.resolve()
    })
    await t.load({ startAtMs: 5000 })
    t.runFrame()
    t.hooks[0].onLoading()
    t.hooks[0].onPlaying()
    expect(t.events.slice(1)).toEqual([
      { kind: 'loading', progress: null },
      {
        kind: 'error',
        key: 'replays.integrated.error.missingData',
        params: { file: 'maps/q2dm1.bsp' },
      },
    ])
    expect(counters().bridgeCalls).toEqual([])
    expect(t.player.send({ kind: 'pause' }).ok).toBe(false)
    t.frameWith()
    expect(kinds(t.events.slice(3))).toEqual([])
  })

  it('a truncated demo reports demoCorrupt', async () => {
    const t = await setup()
    await t.started()
    t.frameWith({ errorSeq: 1, demoState: 4, error: "Couldn't read demo: Unexpected end of file" })
    t.frameWith()
    expect(t.events).toEqual([{ kind: 'error', key: 'replays.integrated.error.demoCorrupt' }])
  })

  it('a failed allocation reports outOfMemory and the next load starts a new instance', async () => {
    const t = await setup()
    await t.started()
    counters().failOn = 'oom'
    t.runFrame()
    t.runFrame()
    expect(t.events).toEqual([{ kind: 'error', key: 'replays.integrated.error.outOfMemory' }])
    expect(t.discardEngine).toHaveBeenCalledOnce()
    expect(t.queue.size).toBe(0)
    expect(t.player.send({ kind: 'pause' }).ok).toBe(false)

    const canvas = document.createElement('canvas')
    canvas.getContext = (() => null) as typeof canvas.getContext
    const fresh = adaptEngineModule(
      await factory({ canvas, noInitialRun: true, locateFile: (p) => p }),
      canvas,
    )
    const freshFrame = vi.spyOn(fresh.module, '_q2l_frame')
    const oldFrame = vi.spyOn(t.host.module, '_q2l_frame')
    t.loadEngine.mockResolvedValueOnce(fresh)
    t.events.length = 0
    await t.load()
    t.runFrame()
    t.hooks[1].onPlaying()
    expect(t.loadEngine).toHaveBeenCalledTimes(2)
    expect(freshFrame).toHaveBeenCalledOnce()
    expect(oldFrame).not.toHaveBeenCalled()
    expect(kinds(t.events)).toEqual(['ready', 'loaded'])
  })

  it('a lost context pauses, reports gpuLost, and a load with startAtMs resumes at the last position', async () => {
    const t = await setup()
    await t.started()
    t.frameWith({ positionMs: 42000 })
    t.events.length = 0
    t.loseContext()
    expect(t.events).toEqual([
      { kind: 'paused', paused: true },
      { kind: 'error', key: 'replays.integrated.error.gpuLost' },
    ])
    const resumeAt = t.player.latestPosition()
    expect(resumeAt).toBe(42000)

    counters().bridgeCalls.length = 0
    await t.load({ startAtMs: resumeAt ?? undefined })
    t.runFrame()
    t.hooks[1].onPlaying()
    expect(counters().bridgeCalls).toEqual([['q2l_seek', 1, 42000]])
  })

  it('a lost context before any demo has loaded reports nothing', async () => {
    const t = await setup()
    await t.load()
    t.loseContext()
    expect(kinds(t.events)).toEqual(['ready'])
  })

  it('after an engine error another demo loads and plays', async () => {
    const t = await setup()
    await t.started()
    t.frameWith({ errorSeq: 1, demoState: 4, error: "Couldn't read demo: Unexpected end of file" })
    expect(kinds(t.events)).toEqual(['error'])

    t.events.length = 0
    await t.load({ demoId: 'd2' })
    counters().state.demoState = 1
    t.runFrame()
    t.hooks[1].onLoading()
    t.hooks[1].onPlaying()
    t.frameWith({ positionMs: 3000 }, 1000)
    expect(kinds(t.events)).toEqual(['ready', 'loading', 'loaded', 'position'])
    expect(t.player.send({ kind: 'pause' }).ok).toBe(true)
  })
})

describe('integrated player end', () => {
  it('dispose stops the frame loop and ended is the last event', async () => {
    const t = await setup()
    await t.started()
    t.frameWith({ paused: 1 })
    await t.player.dispose()
    const frames = counters().frames
    t.frameWith({ paused: 0, positionMs: 9000 }, 5000)
    expect(t.queue.size).toBe(0)
    expect(counters().frames).toBe(frames)
    expect(kinds(t.events)).toEqual(['paused', 'ended'])
    expect(t.stop).toHaveBeenCalledOnce()
    expect(t.player.send({ kind: 'play' })).toEqual({
      ok: false,
      error: { key: 'replays.playback.error.noSession' },
    })
  })

  it('unload and repeated dispose end the session once with a single ended', async () => {
    const t = await setup()
    await t.started()
    expect(t.player.send({ kind: 'unload' }).ok).toBe(true)
    await Promise.all([t.player.dispose(), t.player.dispose()])
    expect(t.stop).toHaveBeenCalledOnce()
    expect(kinds(t.events)).toEqual(['ended'])
    expect(t.player.send({ kind: 'unload' }).ok).toBe(false)
  })

  it('ended is emitted once when dispose is re-entered from the ended listener', async () => {
    const t = await setup()
    t.player.subscribe((e) => {
      if (e.kind === 'ended') void t.player.dispose()
    })
    t.player.send({ kind: 'load', demoId: 'd1', installationId: 'i1' })
    await t.player.dispose()
    await flush()
    expect(kinds(t.events).filter((k) => k === 'ended')).toHaveLength(1)
  })

  it('no frame runs after dispose, even one already handed to the browser or during the stop', async () => {
    let release: () => void = () => {}
    const t = await setup({ stop: () => new Promise<void>((resolve) => (release = resolve)) })
    await t.started()
    const pending = [...t.queue.values()]
    const frames = counters().frames
    const disposed = t.player.dispose()
    for (const cb of pending) cb()
    expect(t.player.send({ kind: 'pause' }).ok).toBe(false)
    release()
    await disposed
    for (const cb of pending) cb()
    expect(counters().frames).toBe(frames)
    expect(kinds(t.events)).toEqual(['ended'])
  })

  it('an unload while loading drops the late onPlaying: no loaded, no seek, ended last', async () => {
    const t = await setup()
    await t.load({ startAtMs: 5000 })
    t.player.send({ kind: 'unload' })
    t.hooks[0].onPlaying()
    t.hooks[0].onFinished()
    await t.player.dispose()
    expect(kinds(t.events)).toEqual(['ready', 'ended'])
    expect(counters().bridgeCalls).toEqual([])
  })

  it('an unload before the engine has loaded never starts the play', async () => {
    const t = await setup()
    t.player.send({ kind: 'load', demoId: 'd1', installationId: 'i1' })
    t.player.send({ kind: 'unload' })
    await flush()
    await t.player.dispose()
    expect(t.play).not.toHaveBeenCalled()
    expect(t.stop).not.toHaveBeenCalled()
    expect(t.queue.size).toBe(0)
    expect(kinds(t.events)).toEqual(['ready', 'ended'])
  })
})

/**
 * Successive sessions over one engine store, as the real loader shares it: loads share the held
 * instance until a discard drops it, and a load resolving after a discard is torn down.
 */
function sharedEngine() {
  const built: EngineHost[] = []
  const dropped: EngineHost[] = []
  let held: Promise<EngineHost> | null = null
  let current: EngineHost | null = null
  const loadEngine = vi.fn((): Promise<EngineHost> => {
    if (held) return held
    const canvas = document.createElement('canvas')
    canvas.getContext = (() => null) as typeof canvas.getContext
    const mine: Promise<EngineHost> = factory({ canvas, noInitialRun: true, locateFile: (p) => p })
      .then((raw) => adaptEngineModule(raw, canvas))
      .then((host) => {
        built.push(host)
        if (held === mine) current = host
        else dropped.push(host)
        return host
      })
    held = mine
    return mine
  })
  const discardEngine = vi.fn(() => {
    if (current) dropped.push(current)
    current = null
    held = null
  })
  let nextId = 1
  const queue = new Map<number, () => void>()
  const hooks: IntegratedHooks[] = []
  const stop = vi.fn(() => Promise.resolve())
  let releaseThrottle: () => void = () => {}
  const newPlayer = () =>
    createIntegratedPlayer({
      now: () => 0,
      requestFrame: (cb) => {
        queue.set(nextId, cb)
        return nextId++
      },
      cancelFrame: (id) => {
        queue.delete(id)
      },
      loadEngine,
      discardEngine,
      play: vi.fn((_args: { demoId: string; installationId: string }, h: IntegratedHooks) => {
        hooks.push(h)
        return Promise.resolve()
      }),
      stop,
      durationOf: () => 60000,
      onLost: () => () => undefined,
      // Turning the throttle off waits for the test, so a capture's end stays in flight.
      setExportThrottle: (active) =>
        active ? Promise.resolve() : new Promise<void>((resolve) => (releaseThrottle = resolve)),
    })
  const runFrame = (): void => {
    const due = [...queue.values()]
    queue.clear()
    for (const cb of due) cb()
  }
  /** Starts a load on a new player and plays it up to loaded. */
  const playToLoaded = async () => {
    const player = newPlayer()
    const events: PlayerEvent[] = []
    player.subscribe((e) => events.push(e))
    player.send({ kind: 'load', demoId: 'd1', installationId: 'i1' })
    await flush()
    const host = await loadEngine.mock.results.at(-1)!.value
    runFrame()
    hooks.at(-1)!.onPlaying()
    expect(kinds(events)).toContain('loaded')
    return { player, host: host as EngineHost }
  }
  return {
    built,
    dropped,
    current: () => current,
    loadEngine,
    discardEngine,
    queue,
    stop,
    runFrame,
    newPlayer,
    playToLoaded,
    releaseThrottle: () => releaseThrottle(),
  }
}

describe('integrated player frees the engine', () => {
  it('dispose drops the engine and stops its frame loop', async () => {
    const t = await setup()
    await t.started()
    expect(t.queue.size).toBe(1)
    const frames = counters().frames
    await t.player.dispose()
    expect(t.discardEngine).toHaveBeenCalledOnce()
    expect(t.queue.size).toBe(0)
    t.runFrame()
    expect(counters().frames).toBe(frames)
    expect(t.stop).toHaveBeenCalledOnce()
  })

  it('ten plays and stops keep no engine, frame request or data session', async () => {
    const e = sharedEngine()
    for (let cycle = 1; cycle <= 10; cycle++) {
      const { player, host } = await e.playToLoaded()
      expect(e.current()).toBe(host)
      await player.dispose()
      expect(e.discardEngine).toHaveBeenCalledTimes(e.loadEngine.mock.calls.length)
      expect(e.current()).toBeNull()
      expect(e.queue.size).toBe(0)
      expect(e.stop).toHaveBeenCalledTimes(cycle)
    }
    expect(new Set(e.built).size).toBe(10)
    expect(e.dropped).toEqual(e.built)
  })

  it('a new load during the previous end never gets the instance that end discards', async () => {
    const e = sharedEngine()
    const first = await e.playToLoaded()
    await first.player.capture().begin({ seed: 1, width: 640, height: 360 })
    // The capture's end waits for the throttle, so this end is still in flight below.
    const ending = first.player.dispose()

    const next = await e.playToLoaded()
    expect(next.host).not.toBe(first.host)
    e.releaseThrottle()
    await ending

    expect(e.dropped).toEqual([first.host])
    expect(e.current()).toBe(next.host)
    const frame = vi.spyOn(next.host.module, '_q2l_frame')
    e.runFrame()
    expect(frame).toHaveBeenCalledOnce()
    expect(next.player.send({ kind: 'pause' }).ok).toBe(true)
  })
})

describe('integrated player locale', () => {
  it('every key the player emits or refuses with exists in the replays locale', async () => {
    const t = await setup()
    await t.started()
    const refusals: PlayerCommand[] = [
      { kind: 'step', frames: 1 },
      { kind: 'setPov', clientNum: 1 },
      { kind: 'console', line: 'bad\u0001' },
      { kind: 'nonsense' } as unknown as PlayerCommand,
    ]
    const keys = refusals.map((c) => {
      const out = t.player.send(c)
      return out.ok ? null : out.error.key
    })
    t.frameWith({ errorSeq: 1, error: 'x' })
    await t.player.dispose()
    const after = t.player.send({ kind: 'play' })
    keys.push(after.ok ? null : after.error.key)
    for (const e of t.events) if (e.kind === 'error') keys.push(e.key)
    keys.push(
      'replays.integrated.error.engineStartFailed',
      'replays.integrated.error.engineOutdated',
    )
    expect(keys.every((k) => k !== null)).toBe(true)
    for (const key of keys) expect(textAt(key as string)).toEqual(expect.any(String))
  })
})
