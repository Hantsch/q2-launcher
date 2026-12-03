import { useEffect, useMemo } from 'react'
import type { Outcome } from '@shared/types'
import { AAC_POLYFILL } from '@shared/aac-polyfill-flag'
import { exportFileName, type ExportFps, type ExportRange } from '@shared/replays/export-config'
import type { DemoPlayer } from '@shared/replays/player-api'
import { useLauncher } from '../../../store/useLauncher'
import {
  exportAbort,
  exportAudioFlags,
  exportFinish,
  exportOpen,
  exportReveal,
  exportWrite,
} from '../client'
import type { EngineCapture } from '../integrated/engine-capture'
import { engineLoader } from '../integrated/engine-loader'
import { getSessionPlayer, usePlaybackStore } from '../playback-store'
import { aacPolyfill } from './aac-polyfill'
import {
  chooseVideoEncoder,
  DEFAULT_AAC_BITRATE,
  selectAudioTier,
  type AudioFlags,
  type AudioProbe,
  type EncoderProbe,
} from './encoder-choice'
import { probeAudioEncoder, probeVideoEncoder } from './encoder-probe'
import {
  MEDIABUNNY,
  runRangeExport,
  type ExportSink,
  type RangeExportDeps,
  type RangeExportOptions,
  type RangeExportResult,
} from './export-controller'
import { useExportStore } from './export-store'

export type ExportAudioProbeResult =
  { tier: 'webcodecs' | 'polyfill' | 'ffmpeg' } | { tier: 'unavailable'; reasonKey: string }

export type ExportProbeResult = (
  { tier: 'webcodecs'; hardwareAcceleration: string } | { tier: 'unavailable'; reasonKey: string }
) & { audio: ExportAudioProbeResult }

export type StartExportOptions = {
  range: ExportRange
  durationMs: number | null
  width: number
  height: number
  fps: ExportFps
  demoId: string
  demoFileName: string
  audio: boolean
}

type CapturingPlayer = DemoPlayer & { capture(): EngineCapture }

/** Everything the session provides, injectable so the flow is testable without an engine. */
export interface ExportEnv {
  player(): DemoPlayer | null
  canvas(): Promise<HTMLCanvasElement>
  platform(): string
  positionMs(): number
  probe(input: {
    width: number
    height: number
    fps: number
    platform: string
  }): Promise<EncoderProbe>
  audioProbe(input: Parameters<typeof probeAudioEncoder>[0]): Promise<AudioProbe>
  audioFlags(): Promise<AudioFlags>
  run(deps: RangeExportDeps, opts: RangeExportOptions): Promise<RangeExportResult>
  sink: ExportSink
  reveal(req: { handle: string }): Promise<unknown>
}

const SEED = 1
// The engine cannot read a cvar back: a finished export restores scr_draw2d's default, 2 (normal).
const RESTORE_DRAW2D = 2

const defaultEnv: ExportEnv = {
  player: getSessionPlayer,
  canvas: async () => (await engineLoader.load()).canvas,
  platform: () => useLauncher.getState().appInfo?.platform ?? 'win32',
  positionMs: () => usePlaybackStore.getState().session?.playerView?.positionMs ?? 0,
  probe: probeVideoEncoder,
  audioProbe: (input) =>
    probeAudioEncoder(input, {
      ensurePolyfill: () => aacPolyfill.ensure(),
      polyfillRegistered: () => aacPolyfill.registered(),
    }),
  audioFlags: async () => {
    const flags = await exportAudioFlags()
    return {
      polyfill: AAC_POLYFILL,
      ffmpeg: false,
      force: flags.ok ? flags.value.forceAudioTier : null,
    }
  },
  run: runRangeExport,
  sink: { open: exportOpen, write: exportWrite, finish: exportFinish, abort: exportAbort },
  reveal: exportReveal,
}

const hasCapture = (p: DemoPlayer | null): p is CapturingPlayer =>
  p !== null && typeof (p as { capture?: unknown }).capture === 'function'

export function createExportActions(env: ExportEnv = defaultEnv) {
  const store = useExportStore
  let controller: AbortController | null = null

  async function restore(player: DemoPlayer, positionMs: number): Promise<void> {
    // An export always ends paused where the user stood when it began.
    await player.send({ kind: 'pause' })
    await player.send({ kind: 'seek', target: { kind: 'absolute', ms: positionMs } })
  }

  return {
    async probe(width: number, height: number, fps: number): Promise<ExportProbeResult> {
      const platform = env.platform()
      const choice = chooseVideoEncoder(await env.probe({ width, height, fps, platform }), platform)
      const flags = await env.audioFlags()
      const audio = selectAudioTier(
        await env.audioProbe({ bitrate: DEFAULT_AAC_BITRATE, flags }),
        flags,
      )
      return choice.tier === 'unavailable'
        ? { tier: 'unavailable', reasonKey: choice.reasonKey, audio }
        : { tier: 'webcodecs', hardwareAcceleration: choice.hardwareAcceleration, audio }
    },

    async start(options: StartExportOptions): Promise<void> {
      const player = env.player()
      if (!hasCapture(player) || controller !== null) return
      const position = env.positionMs()
      const abort = new AbortController()
      controller = abort
      store.setState({ phase: 'preparing', progress: null, handle: null, errorKey: null })
      const platform = env.platform()
      let result: RangeExportResult
      try {
        const audioFlags = await env.audioFlags()
        result = await env.run(
          {
            capture: player.capture(),
            canvas: await env.canvas(),
            sink: env.sink,
            probe: () => env.probe({ ...options, platform }),
            audioProbe: () => env.audioProbe({ bitrate: DEFAULT_AAC_BITRATE, flags: audioFlags }),
            audioFlags,
            platform,
            mediabunny: MEDIABUNNY,
            player: {
              // The integrated player answers synchronously.
              send: (command) => player.send(command) as Outcome<void>,
            },
          },
          {
            ...options,
            seed: SEED,
            suggestedName: exportFileName(options.demoFileName, options.range),
            draw2d: RESTORE_DRAW2D,
            signal: abort.signal,
            onProgress: (progress) => {
              const finishing = progress.frames !== null && progress.frame >= progress.frames
              store.setState({ phase: finishing ? 'finishing' : 'running', progress })
            },
          },
        )
      } catch {
        result = { kind: 'failed', key: 'replays.export.error.encodeFailed' }
      } finally {
        controller = null
      }
      if (result.kind === 'cancelled' && !abort.signal.aborted) {
        // The save picker was dismissed: nothing ran, so there is nothing to restore.
        store.getState().reset()
        return
      }
      await restore(player, position).catch(() => undefined)
      if (result.kind === 'done') store.setState({ phase: 'done', handle: result.handle })
      else if (result.kind === 'cancelled') store.setState({ phase: 'cancelled' })
      else store.setState({ phase: 'failed', errorKey: result.key })
    },

    cancel(): void {
      controller?.abort()
    },

    async reveal(): Promise<void> {
      const handle = store.getState().handle
      if (handle !== null) await env.reveal({ handle })
    },
  }
}

export function useExport(env?: ExportEnv): ReturnType<typeof createExportActions> {
  // oxlint-disable-next-line react-hooks/exhaustive-deps -- the environment is fixed for the host's life
  const actions = useMemo(() => createExportActions(env), [])
  // The player stays locked for the whole export, so leaving the view must release it.
  useEffect(() => () => actions.cancel(), [actions])
  return actions
}
