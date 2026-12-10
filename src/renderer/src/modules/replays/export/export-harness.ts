import { presetBitrates } from '@shared/replays/export-options'
import type { Outcome } from '@shared/types'
import { invoke } from '../../../lib/bridge'
import { useLauncher } from '../../../store/useLauncher'
import { exportAbort, exportFinish, exportOpen, exportWrite } from '../client'
import { createEngineCapture } from '../integrated/engine-capture'
import type { EngineHost } from '../integrated/engine-module'
import { holdIntegratedAudio } from '../integrated/integrated-session'
import { probeVideoEncoder } from './encoder-probe'
import { MEDIABUNNY, runVideoExport, type VideoExportOptions } from './export-controller'

declare global {
  interface Window {
    /** Fixture-engine runs only: drives a real export of the loaded demo through the real encoder. */
    __q2lExportVideo?: (
      opts: Omit<VideoExportOptions, 'videoBitrate'>,
    ) => Promise<Outcome<{ frames: number }>>
  }
}

/** A flow has no UI for exports yet; the hook exists only where the fixture engine announces itself. */
export function installExportHarness(host: EngineHost): void {
  const capture = createEngineCapture({
    module: () => host.module,
    isReady: () => true,
    setActive: () => undefined,
    haltLoop: () => host.pauseLoop(),
    resumeLoop: () => host.resumeLoop(),
    setThrottle: (active) => invoke('window:exportThrottle', { active }),
    lockBuffer: () => host.lockBuffer(),
    unlockBuffer: () => host.unlockBuffer(),
    holdAudio: holdIntegratedAudio,
  })
  window.__q2lExportVideo = (opts) => {
    const platform = useLauncher.getState().appInfo?.platform ?? 'win32'
    const videoBitrate = presetBitrates(
      'standard',
      opts.height >= 1080 ? '1080p' : '720p',
      opts.fps >= 60 ? 60 : 30,
    ).videoBps
    return runVideoExport(
      {
        capture,
        canvas: host.canvas,
        sink: {
          open: exportOpen,
          write: exportWrite,
          finish: exportFinish,
          abort: exportAbort,
        },
        probe: () =>
          probeVideoEncoder({
            width: opts.width,
            height: opts.height,
            fps: opts.fps,
            bitrate: videoBitrate,
            platform,
          }),
        platform,
        mediabunny: MEDIABUNNY,
      },
      { ...opts, videoBitrate },
    )
  }
}
