// @vitest-environment jsdom
import { renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mockClient } from '../../../test-support/mock-client'
import type { PlayerCommand } from '@shared/replays/player-api'
import { EXPORT_OPTIONS_DEFAULTS } from '@shared/replays/export-options'
import { ok } from '@shared/types'
import type { EncoderProbe } from './encoder-choice'
import type { RangeExportResult } from './export-controller'
import { selectExportLocked, useExportStore, type ExportPhase } from './export-store'
import { useHudOptionsStore } from '../hud-options-store'
import { createExportActions, defaultEnv, useExport, type ExportEnv } from './useExport'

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
  demoId: 'd1',
  demoFileName: 'final.dm2',
  options: { ...EXPORT_OPTIONS_DEFAULTS, fps: 60 as const },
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
    playbackSpeed: () => 1,
    playbackDraw2d: () => 2,
    probe: async () => ({}) as EncoderProbe,
    audioProbe: async () => ({ webcodecs: true, polyfill: false }),
    audioFlags: async () => ({
      polyfill: false,
      ffmpeg: false,
      video: { ffmpeg: 'off', forceVideoTier: null },
      force: null,
    }),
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

  it('an export restores the chosen 2D setting', () => {
    const remembered = structuredClone(useHudOptionsStore.getState().options)
    useHudOptionsStore.setState({
      options: { ...remembered, integrated: { ...remembered.integrated, draw2d: 1 } },
    })
    try {
      expect(defaultEnv.playbackDraw2d()).toBe(1)
    } finally {
      useHudOptionsStore.setState({ options: remembered })
    }
  })

  it('an export restores the HUD and speed the playback had', async () => {
    let seen: unknown
    const { actions, env } = setup(async (_deps, opts) => {
      seen = { draw2d: opts.restoreDraw2d, speed: opts.restoreSpeed }
      return { kind: 'done', handle: 'h', frames: 1 }
    })
    env.playbackDraw2d = () => 1
    env.playbackSpeed = () => 4
    await actions.start(OPTIONS)

    expect(seen).toEqual({ draw2d: 1, speed: 4 })
  })

  it('the save dialog suggests the name the template resolves to', async () => {
    let name = ''
    const { actions } = setup(async (_deps, opts) => {
      name = opts.suggestedName
      return { kind: 'done', handle: 'h', frames: 1 }
    })
    await actions.start({
      ...OPTIONS,
      range: { fromMs: 10_000, toMs: 20_000 },
      options: { ...OPTIONS.options, nameTemplate: '{demo}_{res}_{from}-{to}' },
    })

    expect(name).toBe('final_1080p_10-20.mp4')
  })

  it('a preset the probe rejects is reported with its reason', async () => {
    const { actions, env } = setup(async () => ({ kind: 'cancelled' }))
    env.probe = async ({ bitrate }) =>
      ({
        profiles: { high: bitrate < 20_000_000, main: false, baseline: false },
        mediabunny: true,
      }) as EncoderProbe
    const result = await actions.probe('1080p', 60, '16:9', false)

    expect(result).toMatchObject({
      tier: 'webcodecs',
      presets: { small: null, standard: null, high: 'replays.export.unavailable.preset' },
    })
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
    await actions.start({ ...OPTIONS, options: { ...OPTIONS.options, audio: false } })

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
