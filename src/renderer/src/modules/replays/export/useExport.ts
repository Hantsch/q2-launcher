import { useEffect, useMemo } from 'react'
import type { Outcome } from '@shared/types'
import { AAC_POLYFILL } from '@shared/aac-polyfill-flag'
import { exportSize, type ExportRange } from '@shared/replays/export-config'
import {
  EXPORT_PRESETS,
  hudDraw2d,
  presetBitrates,
  renderExportFileName,
  type ExportOptions,
  type ExportPreset,
} from '@shared/replays/export-options'
import type { DemoPlayer, PlayerCommand } from '@shared/replays/player-api'
import { SPEED_STEPS } from '@shared/replays/timeline'
import { useLauncher } from '../../../store/useLauncher'
import {
  exportAbort,
  exportAudioFlags,
  exportFfmpegAbort,
  exportFfmpegFinish,
  exportFfmpegOpen,
  exportFfmpegPush,
  exportFinish,
  exportOpen,
  exportReveal,
  exportWrite,
} from '../client'
import type { EngineCapture } from '../integrated/engine-capture'
import { engineLoader } from '../integrated/engine-loader'
import { useHudOptionsStore } from '../hud-options-store'
import { getSessionPlayer, usePlaybackStore } from '../playback-store'
import { aacPolyfill } from './aac-polyfill'
import {
  chooseVideoEncoder,
  selectAudioTier,
  type AacBitrate,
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
  | {
      tier: 'webcodecs'
      hardwareAcceleration: string
      /** `null` = the preset can be exported, else the reason it cannot. */
      presets: Record<ExportPreset, string | null>
    }
  | { tier: 'ffmpeg'; presets: Record<ExportPreset, string | null> }
  | { tier: 'unavailable'; reasonKey: string }
) & { audio: ExportAudioProbeResult }

export type StartExportOptions = {
  range: ExportRange
  durationMs: number | null
  demoId: string
  demoFileName: string
  options: ExportOptions
}

type PlayerSpeed = Extract<PlayerCommand, { kind: 'setSpeed' }>['value']
type PlayerDraw2d = RangeExportOptions['restoreDraw2d']

const nearestSpeed = (speed: number): PlayerSpeed =>
  SPEED_STEPS.reduce((best, step) =>
    Math.abs(step - speed) < Math.abs(best - speed) ? step : best,
  )

type CapturingPlayer = DemoPlayer & { capture(): EngineCapture }

/** Everything the session provides, injectable so the flow is testable without an engine. */
export interface ExportEnv {
  player(): DemoPlayer | null
  canvas(): Promise<HTMLCanvasElement>
  platform(): string
  positionMs(): number
  playbackSpeed(): PlayerSpeed
  playbackDraw2d(): PlayerDraw2d
  probe(input: {
    width: number
    height: number
    fps: number
    bitrate: number
    platform: string
  }): Promise<EncoderProbe>
  audioProbe(input: Parameters<typeof probeAudioEncoder>[0]): Promise<AudioProbe>
  audioFlags(): Promise<AudioFlags>
  run(deps: RangeExportDeps, opts: RangeExportOptions): Promise<RangeExportResult>
  sink: ExportSink
  reveal(req: { handle: string }): Promise<unknown>
}

const SEED = 1

export const defaultEnv: ExportEnv = {
  player: getSessionPlayer,
  canvas: async () => (await engineLoader.load()).canvas,
  platform: () => useLauncher.getState().appInfo?.platform ?? 'win32',
  positionMs: () => usePlaybackStore.getState().session?.playerView?.positionMs ?? 0,
  playbackSpeed: () => nearestSpeed(usePlaybackStore.getState().session?.speed ?? 1),
  // The engine cannot read a cvar, so the remembered value stands in for the playing HUD.
  playbackDraw2d: () => {
    const kind = usePlaybackStore.getState().session?.kind ?? 'integrated'
    return useHudOptionsStore.getState().options[kind].draw2d
  },
  probe: probeVideoEncoder,
  audioProbe: (input) =>
    probeAudioEncoder(input, {
      ensurePolyfill: () => aacPolyfill.ensure(),
      polyfillRegistered: () => aacPolyfill.registered(),
    }),
  audioFlags: async () => {
    const flags = await exportAudioFlags()
    const ffmpeg = flags.ok ? flags.value.ffmpeg : 'off'
    return {
      polyfill: AAC_POLYFILL,
      ffmpeg: ffmpeg === 'ready',
      video: { ffmpeg, forceVideoTier: flags.ok ? flags.value.forceVideoTier : null },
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
    async probe(
      resolution: ExportOptions['resolution'],
      fps: ExportOptions['fps'],
      aspect: ExportOptions['aspect'],
      audio: boolean,
    ): Promise<ExportProbeResult> {
      const platform = env.platform()
      const { width, height } = exportSize(resolution, aspect)
      const flags = await env.audioFlags()
      const audioTier = async (bitrate: number, videoTier: 'webcodecs' | 'ffmpeg') =>
        selectAudioTier(
          await env.audioProbe({ bitrate: bitrate as AacBitrate, flags }),
          flags,
          videoTier,
        )
      const standardAudio = presetBitrates('standard', resolution, fps).audioBps
      // With no AAC encoder at all, sound drops out of the export; it must not veto the presets.
      const audioAvailable = async (videoTier: 'webcodecs' | 'ffmpeg') =>
        audio && (await audioTier(standardAudio, videoTier)).tier !== 'unavailable'
      const presets = {} as Record<ExportPreset, string | null>
      let accepted:
        { tier: 'webcodecs'; hardwareAcceleration: string } | { tier: 'ffmpeg' } | null = null
      let firstReason = 'replays.export.unavailable.noH264'
      for (const preset of EXPORT_PRESETS) {
        const bitrates = presetBitrates(preset, resolution, fps)
        const choice = chooseVideoEncoder(
          await env.probe({ width, height, fps, bitrate: bitrates.videoBps, platform }),
          platform,
          flags.video,
        )
        if (choice.tier === 'unavailable') {
          firstReason = choice.reasonKey
          presets[preset] = 'replays.export.unavailable.preset'
        } else {
          const audioOk =
            !(await audioAvailable(choice.tier)) ||
            (await audioTier(bitrates.audioBps, choice.tier)).tier !== 'unavailable'
          presets[preset] = audioOk ? null : 'replays.export.unavailable.preset'
          if (presets[preset] === null)
            accepted ??= choice.tier === 'ffmpeg' ? { tier: 'ffmpeg' } : choice
        }
      }
      const audioResult = await audioTier(standardAudio, accepted?.tier ?? 'webcodecs')
      if (accepted === null) {
        return { tier: 'unavailable', reasonKey: firstReason, audio: audioResult }
      }
      return accepted.tier === 'ffmpeg'
        ? { tier: 'ffmpeg', presets, audio: audioResult }
        : {
            tier: 'webcodecs',
            hardwareAcceleration: accepted.hardwareAcceleration,
            presets,
            audio: audioResult,
          }
    },

    async start(options: StartExportOptions): Promise<void> {
      const player = env.player()
      if (!hasCapture(player) || controller !== null) return
      const position = env.positionMs()
      const abort = new AbortController()
      controller = abort
      store.setState({ phase: 'preparing', progress: null, handle: null, errorKey: null })
      const platform = env.platform()
      const { options: chosen } = options
      const { width, height } = exportSize(chosen.resolution, chosen.aspect)
      const bitrates = presetBitrates(chosen.preset, chosen.resolution, chosen.fps)
      let result: RangeExportResult
      try {
        const audioFlags = await env.audioFlags()
        result = await env.run(
          {
            capture: player.capture(),
            canvas: await env.canvas(),
            sink: env.sink,
            ffmpeg: {
              open: exportFfmpegOpen,
              push: exportFfmpegPush,
              finish: exportFfmpegFinish,
              abort: exportFfmpegAbort,
            },
            probe: () =>
              env.probe({ width, height, fps: chosen.fps, bitrate: bitrates.videoBps, platform }),
            audioProbe: () =>
              env.audioProbe({ bitrate: bitrates.audioBps as AacBitrate, flags: audioFlags }),
            audioFlags,
            platform,
            mediabunny: MEDIABUNNY,
            player: {
              // The integrated player answers synchronously.
              send: (command) => player.send(command) as Outcome<void>,
            },
          },
          {
            range: options.range,
            durationMs: options.durationMs,
            demoId: options.demoId,
            width,
            height,
            fps: chosen.fps,
            audio: chosen.audio,
            seed: SEED,
            suggestedName: renderExportFileName(chosen.nameTemplate, {
              demoFileName: options.demoFileName,
              range: options.range,
              durationMs: options.durationMs,
              resolution: chosen.resolution,
              fps: chosen.fps,
              speed: chosen.speed,
            }),
            hudDraw2d: hudDraw2d(chosen.hud),
            restoreDraw2d: env.playbackDraw2d(),
            speed: chosen.speed,
            restoreSpeed: env.playbackSpeed(),
            videoBitrate: bitrates.videoBps,
            audioBitrate: bitrates.audioBps,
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
