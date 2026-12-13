// @vitest-environment jsdom
import { HEADROOM_VOLUME } from '@shared/replays/audio-limiter'
import { fail } from '@shared/types'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createEngineCapture, EngineLostError, type CaptureHost } from './engine-capture'
import { adaptEngineModule } from './engine-module'
import factory, { type FakeEngineCounters } from './fake-engine'
import { createIntegratedPlayer } from './integrated-player'
import { holdIntegratedAudio, type IntegratedHooks } from './integrated-session'

vi.mock('./engine-loader', () => ({ engineLoader: { load: vi.fn(), discard: vi.fn() } }))
vi.mock('./integrated-session', () => ({
  playIntegrated: vi.fn(),
  stopIntegrated: vi.fn(),
  setIntegratedVolume: vi.fn(),
  pauseIntegratedAudio: vi.fn(),
  holdIntegratedAudio: vi.fn(),
  onEngineLost: vi.fn(() => () => undefined),
}))

const counters = (): FakeEngineCounters =>
  (globalThis as unknown as { __q2lFakeEngine: FakeEngineCounters }).__q2lFakeEngine

afterEach(() => {
  delete (globalThis as unknown as { __q2lFakeEngine?: unknown }).__q2lFakeEngine
})

const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve))

async function setup() {
  const canvas = document.createElement('canvas')
  canvas.getContext = (() => null) as typeof canvas.getContext
  const raw = await factory({ canvas, noInitialRun: true, locateFile: (p) => p })
  const host = adaptEngineModule(raw, canvas)
  let nextId = 1
  const queue = new Map<number, () => void>()
  const throttle: boolean[] = []
  const hooks: IntegratedHooks[] = []
  const player = createIntegratedPlayer({
    now: () => 0,
    requestFrame: (cb) => {
      queue.set(nextId, cb)
      return nextId++
    },
    cancelFrame: (id) => {
      queue.delete(id)
    },
    loadEngine: () => Promise.resolve(host),
    play: vi.fn((_args, h: IntegratedHooks) => {
      hooks.push(h)
      return Promise.resolve()
    }),
    stop: () => Promise.resolve(),
    durationOf: () => 60000,
    onLost: () => () => undefined,
    setExportThrottle: (active) => {
      throttle.push(active)
      return Promise.resolve()
    },
  })
  player.send({ kind: 'load', demoId: 'd1', installationId: 'i1' })
  await flush()
  const runFrame = (): void => {
    const due = [...queue.values()]
    queue.clear()
    for (const cb of due) cb()
  }
  runFrame()
  hooks[0].onPlaying()
  return { player, throttle, runFrame, queue, raw, host }
}

const frames = (): number => counters().frames

describe('step-mode capture', () => {
  it('the real-time loop does not tick while a capture runs', async () => {
    const t = await setup()
    // A callback scheduled before begin can still fire after the loop was halted.
    const stale = [...t.queue.values()]
    expect(stale.length).toBe(1)
    await t.player.capture().begin({ seed: 1, width: 640, height: 360 })
    const before = frames()
    for (const cb of stale) cb()
    t.runFrame()
    t.player.capture().step(40)
    t.runFrame()
    expect(frames()).toBe(before)
    expect(t.queue.size).toBe(0)
  })

  it('begin holds the real-time sound and the end releases it', async () => {
    const t = await setup()
    vi.mocked(holdIntegratedAudio).mockClear()
    await t.player.capture().begin({ seed: 1, width: 640, height: 360 })
    expect(vi.mocked(holdIntegratedAudio).mock.calls).toEqual([[true]])
    await t.player.capture().end()
    expect(vi.mocked(holdIntegratedAudio).mock.calls).toEqual([[true], [false]])
  })

  it('takeAudio returns everything painted since the last take, across several takes', async () => {
    const t = await setup()
    await t.player.capture().begin({ seed: 1, width: 640, height: 360 })
    t.player.capture().step(10)
    t.player.capture().step(20)
    expect(t.player.capture().takeAudio().length).toBe(48 * 30 * 2)
    expect(t.player.capture().takeAudio().length).toBe(0)
    t.player.capture().step(1000)
    expect(t.player.capture().takeAudio().length).toBe(48 * 1000 * 2)
    await t.player.capture().end()
  })

  it("a capture's sound comes back at the s_volume 1 level without clipping", async () => {
    const t = await setup()
    await t.player.capture().begin({ seed: 1, width: 640, height: 360 })
    counters().captureAmplitude = 2000 * HEADROOM_VOLUME
    t.player.capture().step(100)
    const quiet = t.player.capture().takeAudio()
    const peak = (a: Int16Array): number => a.reduce((m, v) => Math.max(m, Math.abs(v)), 0)
    expect(peak(quiet)).toBeGreaterThan(1990)
    expect(peak(quiet)).toBeLessThanOrEqual(2000)
    counters().captureAmplitude = 32000
    t.player.capture().step(200)
    const loud = t.player.capture().takeAudio()
    expect(peak(loud)).toBeLessThan(32767)
    let run = 0
    let longest = 0
    for (const v of loud) {
      run = Math.abs(v) >= 32767 ? run + 1 : 0
      longest = Math.max(longest, run)
    }
    expect(longest).toBe(0)
    await t.player.capture().end()
  })

  it('after the capture ends the real-time loop runs again, paused', async () => {
    const t = await setup()
    t.player.send({ kind: 'play' })
    await t.player.capture().begin({ seed: 1, width: 640, height: 360 })
    const { frameSeq } = t.player.capture().step(40)
    expect(frameSeq).toBe(counters().state.frameSeq)
    await t.player.capture().end()
    const before = frames()
    t.runFrame()
    t.runFrame()
    expect(frames()).toBe(before + 2)
    expect(counters().state.paused).toBe(1)
    expect(counters().bridgeCalls.map((c) => c[0])).toContain('q2l_capture_end')
  })

  it('player commands are refused while a capture runs', async () => {
    const t = await setup()
    await t.player.capture().begin({ seed: 1, width: 640, height: 360 })
    counters().bridgeCalls.length = 0
    const commands = [
      { kind: 'play' },
      { kind: 'pause' },
      { kind: 'togglePause' },
      { kind: 'seek', target: { kind: 'absolute', ms: 500 } },
      { kind: 'setSpeed', value: 2 },
      { kind: 'step', frames: 1 },
      { kind: 'console', line: 'echo hi' },
      { kind: 'unload' },
    ] as const
    for (const command of commands) {
      expect(t.player.send(command)).toEqual({
        ok: false,
        error: { key: 'replays.player.error.busyExporting' },
      })
    }
    expect(counters().bridgeCalls).toEqual([])
    await t.player.capture().end()
    expect(t.player.send({ kind: 'play' }).ok).toBe(true)
  })

  it('ending a capture turns throttling back on even when the engine throws', async () => {
    const t = await setup()
    await t.player.capture().begin({ seed: 1, width: 640, height: 360 })
    counters().failNext = 'captureEnd'
    await expect(t.player.capture().end()).rejects.toThrow()
    expect(t.throttle).toEqual([true, false])
    expect(t.player.send({ kind: 'play' }).ok).toBe(true)
    await t.player.capture().end()
    expect(t.throttle).toEqual([true, false])
  })

  it('a begin the engine refuses leaves throttling and the loop as they were', async () => {
    const t = await setup()
    counters().failNext = 'captureBegin'
    await expect(t.player.capture().begin({ seed: 1, width: 640, height: 360 })).rejects.toThrow()
    expect(t.throttle).toEqual([true, false])
    const before = frames()
    t.runFrame()
    expect(frames()).toBe(before + 1)
  })

  it('an invalid export size is refused before the engine is touched', async () => {
    const t = await setup()
    counters().bridgeCalls.length = 0
    const result = await t.player.capture().begin({ seed: 1, width: 1921, height: 1080 })
    expect(result).toEqual(fail('replays.export.error.resolution'))
    expect(counters().bridgeCalls.map((c) => c[0])).not.toContain('q2l_capture_begin')
    expect(t.host.bufferLocked).toBe(false)
    expect(t.throttle).toEqual([])
  })

  it('a failing capture start leaves the buffer unlocked', async () => {
    const t = await setup()
    counters().failNext = 'captureBegin'
    await expect(t.player.capture().begin({ seed: 1, width: 640, height: 360 })).rejects.toThrow()
    expect(t.host.bufferLocked).toBe(false)
  })

  it('a running capture locks the buffer and ending it unlocks', async () => {
    const t = await setup()
    await t.player.capture().begin({ seed: 1, width: 640, height: 360 })
    expect(t.host.bufferLocked).toBe(true)
    await t.player.capture().end()
    expect(t.host.bufferLocked).toBe(false)
  })

  it('disposing ends a running capture first', async () => {
    const t = await setup()
    await t.player.capture().begin({ seed: 1, width: 640, height: 360 })
    await t.player.dispose()
    expect(t.throttle).toEqual([true, false])
  })

  it('disposing closes the player even when ending the capture throws', async () => {
    const t = await setup()
    await t.player.capture().begin({ seed: 1, width: 640, height: 360 })
    counters().failNext = 'captureEnd'
    await expect(t.player.dispose()).resolves.toBeUndefined()
    expect(t.player.send({ kind: 'play' })).toEqual({
      ok: false,
      error: { key: 'replays.playback.error.noSession' },
    })
  })
})

describe('capture on a lost engine', () => {
  it('a step with no module throws EngineLostError', async () => {
    const t = await setup()
    t.player.send({ kind: 'play' })
    await t.player.capture().begin({ seed: 1, width: 640, height: 360 })
    let module: typeof t.raw | null = t.raw
    const host = {
      module: () => module,
      isReady: () => true,
      setActive: () => undefined,
      haltLoop: () => undefined,
      resumeLoop: () => undefined,
      setThrottle: () => Promise.resolve(),
      lockBuffer: () => undefined,
      unlockBuffer: () => undefined,
      holdAudio: () => undefined,
    } satisfies CaptureHost
    const capture = createEngineCapture(host)
    await capture.begin({ seed: 1, width: 640, height: 360 })
    module = null
    expect(() => capture.step(40)).toThrow(EngineLostError)
    expect(() => capture.takeAudio()).toThrow(EngineLostError)
  })
})
