// @vitest-environment jsdom
import { renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mockClient } from '../../../test-support/mock-client'
import type { PlayerCommand } from '@shared/replays/player-api'
import { ok } from '@shared/types'
import type { EncoderProbe } from './encoder-choice'
import type { RangeExportResult } from './export-controller'
import { selectExportLocked, useExportStore, type ExportPhase } from './export-store'
import { createExportActions, useExport, type ExportEnv } from './useExport'

vi.mock('../client', (importOriginal) =>
  mockClient<typeof import('../client')>(importOriginal, {
    exportOpen: vi.fn(),
    exportWrite: vi.fn(),
    exportFinish: vi.fn(),
    exportAbort: vi.fn(),
    exportReveal: vi.fn(),
  }),
)
vi.mock('../integrated/engine-loader', () => ({ engineLoader: { load: vi.fn() } }))
vi.mock('../playback-store', () => ({
  getSessionPlayer: vi.fn(),
  usePlaybackStore: { getState: () => ({ session: null }) },
}))
vi.mock('../../../store/useLauncher', () => ({
  useLauncher: { getState: () => ({ appInfo: null }) },
}))
vi.mock('./encoder-probe', () => ({ probeVideoEncoder: vi.fn() }))

const OPTIONS = {
  range: { fromMs: 0, toMs: null },
  durationMs: 10_000,
  width: 1920,
  height: 1080,
  fps: 60 as const,
  demoId: 'd1',
  demoFileName: 'final.dm2',
  audio: true,
}

function setup(run: ExportEnv['run']) {
  const sent: PlayerCommand[] = []
  const player = {
    mode: 'integrated' as const,
    capabilities: {},
    send: (command: PlayerCommand) => {
      sent.push(command)
      return ok(undefined)
    },
    subscribe: () => () => {},
    dispose: async () => {},
    capture: () => ({}),
  }
  const env: ExportEnv = {
    player: () => player as never,
    canvas: async () => ({}) as HTMLCanvasElement,
    platform: () => 'win32',
    positionMs: () => 4200,
    probe: async () => ({}) as EncoderProbe,
    audioProbe: async () => ({ webcodecs: true, polyfill: false }),
    audioFlags: async () => ({ polyfill: false, ffmpeg: false, force: null }),
    run,
    sink: {} as never,
    reveal: vi.fn(),
  }
  return { actions: createExportActions(env), env, sent }
}

beforeEach(() => useExportStore.getState().reset())

describe('export state', () => {
  it('a cancelled export leaves playback paused where it was', async () => {
    const { actions, sent } = setup(
      (_deps, opts) =>
        new Promise<RangeExportResult>((resolve) => {
          if (opts.signal.aborted) resolve({ kind: 'cancelled' })
          else opts.signal.addEventListener('abort', () => resolve({ kind: 'cancelled' }))
        }),
    )
    const started = actions.start(OPTIONS)
    await vi.waitFor(() => expect(useExportStore.getState().phase).toBe('preparing'))
    actions.cancel()
    await started

    expect(useExportStore.getState().phase).toBe('cancelled')
    expect(sent).toEqual([
      { kind: 'pause' },
      { kind: 'seek', target: { kind: 'absolute', ms: 4200 } },
    ])
  })

  it('a dismissed save picker returns to idle', async () => {
    const { actions, sent } = setup(async () => ({ kind: 'cancelled' }))
    await actions.start(OPTIONS)

    expect(useExportStore.getState().phase).toBe('idle')
    expect(sent).toEqual([])
  })

  it('the timeline is locked from preparing until a terminal state', async () => {
    const seen: Array<[ExportPhase, boolean]> = []
    const observe = (): void => {
      const s = useExportStore.getState()
      seen.push([s.phase, selectExportLocked(s)])
    }
    const { actions } = setup(async (_deps, opts) => {
      observe()
      opts.onProgress({
        frame: 1,
        frames: 10,
        elapsedMs: 1,
        etaMs: 1,
        encoder: {} as never,
        audioEncoder: null,
      })
      observe()
      opts.onProgress({
        frame: 10,
        frames: 10,
        elapsedMs: 2,
        etaMs: 0,
        encoder: {} as never,
        audioEncoder: null,
      })
      observe()
      return { kind: 'done', handle: 'h', frames: 10 }
    })
    await actions.start(OPTIONS)
    observe()

    expect(seen).toEqual([
      ['preparing', true],
      ['running', true],
      ['finishing', true],
      ['done', false],
    ])
  })

  it('a failed export records its reason and leaves playback paused where it was', async () => {
    const { actions, sent } = setup(async () => ({
      kind: 'failed',
      key: 'replays.export.error.diskFull',
    }))
    await actions.start(OPTIONS)

    expect(useExportStore.getState()).toMatchObject({
      phase: 'failed',
      errorKey: 'replays.export.error.diskFull',
    })
    expect(sent.at(-1)).toEqual({ kind: 'seek', target: { kind: 'absolute', ms: 4200 } })
  })

  it('a finished export restores the normal HUD setting', async () => {
    let restore: unknown
    const { actions } = setup(async (_deps, opts) => {
      restore = opts.draw2d
      return { kind: 'done', handle: 'h', frames: 1 }
    })
    await actions.start(OPTIONS)

    expect(restore).toBe(2)
  })
})

describe('the Sound choice', () => {
  it('the Sound choice reaches the export', async () => {
    const audio: boolean[] = []
    const { actions } = setup(async (_deps, opts) => {
      audio.push(opts.audio)
      return { kind: 'done', handle: 'h', frames: 1 }
    })
    await actions.start(OPTIONS)
    await actions.start({ ...OPTIONS, audio: false })

    expect(audio).toEqual([true, false])
  })
})

describe('leaving the view', () => {
  it('leaving the view cancels a running export', async () => {
    let signal: AbortSignal | null = null
    const { env } = setup(
      (_deps, opts) =>
        new Promise<RangeExportResult>((resolve) => {
          signal = opts.signal
          opts.signal.addEventListener('abort', () => resolve({ kind: 'cancelled' }))
        }),
    )
    const hook = renderHook(() => useExport(env))
    const started = hook.result.current.start(OPTIONS)
    await vi.waitFor(() => expect(signal).not.toBeNull())
    hook.unmount()
    await started

    expect((signal as AbortSignal | null)?.aborted).toBe(true)
  })
})
