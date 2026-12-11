import { describe, expect, it, vi } from 'vitest'
import type {
  ReplaysPlaybackDisplay,
  ReplaysPlaybackPosition,
  ReplaysPlaybackState,
} from '@shared/modules/replays'
import type { PlayerCommand, PlayerEvent } from '@shared/replays/player-api'
import { ok, type Outcome } from '@shared/types'
import { mockClient } from '../../../test-support/mock-client'
import { en } from '../../../i18n/bundle'
import { createNativePlayer, type NativePlayerClient } from './native-player'

vi.mock('../client', (importOriginal) => mockClient<typeof import('../client')>(importOriginal))

function fakeClient() {
  const handlers: {
    position?: (p: ReplaysPlaybackPosition) => void
    state?: (s: ReplaysPlaybackState) => void
    display?: (d: ReplaysPlaybackDisplay) => void
  } = {}
  const off = { position: vi.fn(), state: vi.fn(), display: vi.fn() }
  const client = {
    playbackTimeline: vi.fn(() => Promise.resolve(ok(undefined))),
    playbackVolume: vi.fn(() => Promise.resolve(ok(undefined))),
    consoleSend: vi.fn(() => Promise.resolve(ok(undefined))),
    playbackStop: vi.fn(() => Promise.resolve(ok(undefined))),
    playbackDisplayRead: vi.fn(
      (): Promise<Outcome<ReplaysPlaybackDisplay>> => new Promise(() => {}),
    ),
    onPlaybackPosition: vi.fn((l: (p: ReplaysPlaybackPosition) => void) => {
      handlers.position = l
      return off.position
    }),
    onPlaybackState: vi.fn((l: (s: ReplaysPlaybackState) => void) => {
      handlers.state = l
      return off.state
    }),
    onPlaybackDisplay: vi.fn((l: (d: ReplaysPlaybackDisplay) => void) => {
      handlers.display = l
      return off.display
    }),
  } satisfies NativePlayerClient
  return { client, handlers, off }
}

function setup() {
  const fake = fakeClient()
  const launch = vi.fn(() => Promise.resolve(ok(undefined)))
  const player = createNativePlayer({ client: fake.client, launch })
  const events: PlayerEvent[] = []
  player.subscribe((e) => events.push(e))
  return { ...fake, launch, player, events }
}

const display = (over: Partial<ReplaysPlaybackDisplay> = {}): ReplaysPlaybackDisplay => ({
  fullscreen: false,
  cinema: false,
  speed: 1,
  cinemaAvailability: { available: true },
  stageNotice: null,
  controlsUnavailable: null,
  demo: null,
  ...over,
})

const position = (
  paused: boolean | null,
  positionMs: number | null = 1000,
): ReplaysPlaybackPosition => ({ positionMs, durationMs: 90000, paused })

function textAt(key: string): unknown {
  return key
    .split('.')
    .reduce<unknown>(
      (acc, part) =>
        acc && typeof acc === 'object' && part in acc
          ? (acc as Record<string, unknown>)[part]
          : undefined,
      en,
    )
}

describe('native engine-mode player', () => {
  it('an absolute seek becomes a whole-second seekTo', () => {
    const { player, client } = setup()
    player.send({ kind: 'seek', target: { kind: 'absolute', ms: 65400 } })
    expect(client.playbackTimeline).toHaveBeenCalledWith({ kind: 'seekTo', seconds: 65 })
  })

  it('pause toggles only when the engine last reported playing', () => {
    const { player, client, handlers } = setup()
    handlers.position?.(position(true))
    player.send({ kind: 'pause' })
    expect(client.playbackTimeline).not.toHaveBeenCalled()
    handlers.position?.(position(false))
    player.send({ kind: 'pause' })
    expect(client.playbackTimeline).toHaveBeenCalledTimes(1)
    expect(client.playbackTimeline).toHaveBeenCalledWith({ kind: 'togglePause' })
  })

  it('a pushed position becomes a position event', () => {
    const { events, handlers } = setup()
    handlers.position?.({ positionMs: 12000, durationMs: 90000, paused: false })
    expect(events).toContainEqual({ kind: 'position', positionMs: 12000, durationMs: 90000 })
  })

  it('a changed engine pause state emits a paused event', () => {
    const { events, handlers } = setup()
    handlers.position?.(position(false))
    handlers.position?.(position(false))
    handlers.position?.(position(true))
    expect(events.filter((e) => e.kind === 'paused')).toEqual([
      { kind: 'paused', paused: false },
      { kind: 'paused', paused: true },
    ])
  })

  it('a finished demo emits finished', () => {
    const { events, handlers } = setup()
    handlers.state?.({ state: 'finished' })
    expect(events).toEqual([{ kind: 'finished' }])
  })

  it('ended is the last event and detaches from IPC', () => {
    const { events, handlers, off, player } = setup()
    handlers.state?.({ state: 'ended' })
    expect(events).toEqual([{ kind: 'ended' }])
    expect(off.position).toHaveBeenCalled()
    expect(off.state).toHaveBeenCalled()
    expect(off.display).toHaveBeenCalled()
    handlers.position?.(position(false))
    handlers.state?.({ state: 'finished' })
    expect(events).toEqual([{ kind: 'ended' }])
    expect(player.send({ kind: 'pause' })).toEqual({
      ok: false,
      error: { key: 'replays.playback.error.noSession' },
    })
  })

  it('a Q2PRO session offers seek, speed, volume and hud but no step or export', () => {
    const { events, handlers, player } = setup()
    handlers.display?.(display())
    const expected = {
      seek: true,
      speed: true,
      step: false,
      volume: true,
      hud: true,
      export: false,
      pov: false,
      formats: ['dm2', 'mvd2'],
    }
    expect(events).toContainEqual({ kind: 'ready', mode: 'engine', capabilities: expected })
    expect(player.capabilities).toEqual(expected)
  })

  it('an R1Q2 session offers no seek, speed, volume or hud', () => {
    const { handlers, player, client, events } = setup()
    handlers.display?.(
      display({ controlsUnavailable: { key: 'replays.playback.unavailable.r1q2' } }),
    )
    expect(events).toContainEqual({
      kind: 'ready',
      mode: 'engine',
      capabilities: expect.objectContaining({
        seek: false,
        speed: false,
        volume: false,
        hud: false,
      }),
    })
    expect(player.capabilities).toMatchObject({
      seek: false,
      speed: false,
      volume: false,
      hud: false,
    })
    const out = player.send({ kind: 'seek', target: { kind: 'absolute', ms: 1000 } })
    expect(out).toEqual({ ok: false, error: { key: 'replays.player.unavailable.seekR1q2' } })
    expect(client.playbackTimeline).not.toHaveBeenCalled()
  })

  it('an R1Q2 session refuses HUD options', async () => {
    const { handlers, player, client } = setup()
    handlers.display?.(
      display({ controlsUnavailable: { key: 'replays.playback.unavailable.r1q2' } }),
    )
    const out = await player.send({ kind: 'setHud', options: { crosshair: false } })
    expect(out.ok).toBe(false)
    expect(client.consoleSend).not.toHaveBeenCalled()
  })

  it('crosshair off sends exactly the console line crosshair 0', async () => {
    const { handlers, player, client } = setup()
    handlers.display?.(display())
    const out = await player.send({ kind: 'setHud', options: { crosshair: false } })
    expect(out.ok).toBe(true)
    expect(client.consoleSend.mock.calls).toEqual([['crosshair 0']])
  })

  it('step is refused in engine mode without IPC', () => {
    const { player, client, launch } = setup()
    expect(player.send({ kind: 'step', frames: 1 })).toEqual({
      ok: false,
      error: { key: 'replays.player.unavailable.stepEngineMode' },
    })
    expect(client.playbackTimeline).not.toHaveBeenCalled()
    expect(launch).not.toHaveBeenCalled()
  })

  it('a rejected IPC call resolves to the generic error and surfaces as an error event', async () => {
    const { player, client, events } = setup()
    client.playbackTimeline.mockRejectedValueOnce(new Error('boom'))
    expect(await player.send({ kind: 'togglePause' })).toEqual({
      ok: false,
      error: { key: 'replays.timeline.error' },
    })
    expect(events).toContainEqual({ kind: 'error', key: 'replays.timeline.error' })
  })

  it("main's refusal is what the send resolves to", async () => {
    const { player, client } = setup()
    const refused = { ok: false as const, error: { key: 'replays.timeline.refused' } }
    client.playbackTimeline.mockResolvedValueOnce(refused)
    expect(await player.send({ kind: 'seek', target: { kind: 'relative', ms: 10000 } })).toEqual(
      refused,
    )
  })

  it('a display event with controlsUnavailable re-announces R1Q2 capabilities', () => {
    const { events, handlers } = setup()
    handlers.display?.(display())
    handlers.display?.(
      display({ controlsUnavailable: { key: 'replays.playback.unavailable.r1q2' } }),
    )
    const ready = events.filter((e) => e.kind === 'ready')
    expect(ready).toHaveLength(2)
    expect(ready[1]).toMatchObject({ capabilities: { seek: false, hud: false } })
  })

  it('the display state read at creation announces R1Q2 capabilities', async () => {
    const fake = fakeClient()
    fake.client.playbackDisplayRead.mockResolvedValueOnce(
      ok(display({ controlsUnavailable: { key: 'replays.playback.unavailable.r1q2' } })),
    )
    const player = createNativePlayer({ client: fake.client, launch: vi.fn() })
    const events: PlayerEvent[] = []
    player.subscribe((e) => events.push(e))
    await vi.waitFor(() => expect(player.capabilities.seek).toBe(false))
    expect(events).toContainEqual(expect.objectContaining({ kind: 'ready', mode: 'engine' }))
  })

  it('load hands the start position to launch in whole seconds', () => {
    const { player, launch } = setup()
    player.send({ kind: 'load', demoId: 'd', installationId: 'i', startAtMs: 4600 })
    player.send({ kind: 'load', demoId: 'd', installationId: 'i' })
    expect(launch).toHaveBeenNthCalledWith(1, { demoId: 'd', installationId: 'i', startAtS: 5 })
    expect(launch).toHaveBeenNthCalledWith(2, { demoId: 'd', installationId: 'i' })
  })

  it('dispose detaches without stopping the demo', async () => {
    const { player, client, off } = setup()
    await player.dispose()
    expect(off.position).toHaveBeenCalled()
    expect(client.playbackStop).not.toHaveBeenCalled()
  })

  it('every key the native player refuses with exists in the English locale', async () => {
    const { player, handlers } = setup()
    const commands: PlayerCommand[] = [
      { kind: 'step', frames: 1 },
      { kind: 'setPov', clientNum: 1 },
      { kind: 'seek', target: { kind: 'percent', percent: 50 } },
      { kind: 'nonsense' } as unknown as PlayerCommand,
    ]
    handlers.display?.(display())
    const keys = await Promise.all(
      commands.map(async (c) => {
        const out = await player.send(c)
        return out.ok ? null : out.error.key
      }),
    )
    expect(keys.every((k) => k !== null)).toBe(true)
    for (const key of keys) expect(textAt(key as string)).toEqual(expect.any(String))
  })

  it('relative seeks use the native jump for 10 s and 60 s and a computed seekTo otherwise', () => {
    const { player, client, handlers } = setup()
    player.send({ kind: 'seek', target: { kind: 'relative', ms: 10000 } })
    player.send({ kind: 'seek', target: { kind: 'relative', ms: -60000 } })
    expect(client.playbackTimeline).toHaveBeenNthCalledWith(1, { kind: 'jump', deltaS: 10 })
    expect(client.playbackTimeline).toHaveBeenNthCalledWith(2, { kind: 'jump', deltaS: -60 })
    handlers.position?.(position(false, 12000))
    player.send({ kind: 'seek', target: { kind: 'relative', ms: 5000 } })
    expect(client.playbackTimeline).toHaveBeenNthCalledWith(3, { kind: 'seekTo', seconds: 17 })
  })

  it('a percent seek uses the pushed duration', () => {
    const { player, client, handlers } = setup()
    handlers.position?.(position(false, 1000))
    player.send({ kind: 'seek', target: { kind: 'percent', percent: 50 } })
    expect(client.playbackTimeline).toHaveBeenCalledWith({ kind: 'seekTo', seconds: 45 })
  })

  it('a percent or computed relative seek before any position is not seekable yet', () => {
    const { player, client } = setup()
    const notYet = { ok: false, error: { key: 'replays.player.error.notSeekableYet' } }
    expect(player.send({ kind: 'seek', target: { kind: 'percent', percent: 50 } })).toEqual(notYet)
    expect(player.send({ kind: 'seek', target: { kind: 'relative', ms: 5000 } })).toEqual(notYet)
    expect(client.playbackTimeline).not.toHaveBeenCalled()
  })

  it('repeated pause commands toggle once and a null pause state leaves the expectation alone', () => {
    const { player, client, handlers } = setup()
    player.send({ kind: 'pause' })
    player.send({ kind: 'pause' })
    expect(client.playbackTimeline).toHaveBeenCalledTimes(1)
    expect(client.playbackTimeline).toHaveBeenCalledWith({ kind: 'togglePause' })
    handlers.position?.(position(null))
    player.send({ kind: 'pause' })
    expect(client.playbackTimeline).toHaveBeenCalledTimes(1)
  })

  it('a changed display speed emits a speed event once per speed', () => {
    const { events, handlers } = setup()
    handlers.display?.(display({ speed: 2 }))
    handlers.display?.(display({ speed: 2 }))
    handlers.display?.(display({ speed: 0.5 }))
    expect(events.filter((e) => e.kind === 'speed')).toEqual([
      { kind: 'speed', value: 2 },
      { kind: 'speed', value: 0.5 },
    ])
  })

  it('speed, volume, console and unload commands reach the matching client call', () => {
    const { player, client } = setup()
    player.send({ kind: 'setSpeed', value: 2 })
    player.send({ kind: 'setVolume', percent: 40, muted: true })
    player.send({ kind: 'console', line: 'echo hi' })
    player.send({ kind: 'unload' })
    expect(client.playbackTimeline).toHaveBeenCalledWith({ kind: 'speed', value: 2 })
    expect(client.playbackVolume).toHaveBeenCalledWith({ percent: 40, muted: true })
    expect(client.consoleSend).toHaveBeenCalledWith('echo hi')
    expect(client.playbackStop).toHaveBeenCalledTimes(1)
  })
})
