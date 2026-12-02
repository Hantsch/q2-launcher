import { canEncodeVideo } from 'mediabunny'
import {
  AVC_PROFILES,
  exportBitrate,
  hardwareAccelerationFor,
  type AvcProfile,
  type EncoderProbe,
  type HardwareAcceleration,
} from './encoder-choice'

export type ProbeDeps = {
  isConfigSupported: (config: {
    codec: string
    width: number
    height: number
    framerate: number
    bitrate: number
    hardwareAcceleration: HardwareAcceleration
  }) => Promise<{ supported?: boolean }>
  canEncodeVideo: (
    codec: 'avc',
    options: {
      width: number
      height: number
      bitrate: number
      hardwareAcceleration: HardwareAcceleration
    },
  ) => Promise<boolean>
}

const realDeps = (): ProbeDeps => ({
  isConfigSupported: (c) => VideoEncoder.isConfigSupported(c),
  canEncodeVideo,
})

export async function probeVideoEncoder(
  input: { width: number; height: number; fps: number; platform: string },
  deps: ProbeDeps = realDeps(),
): Promise<EncoderProbe> {
  const { width, height, fps, platform } = input
  const bitrate = exportBitrate(width, height, fps)
  const hardwareAcceleration = hardwareAccelerationFor(platform)
  const profiles = {} as Record<AvcProfile, boolean>
  for (const { profile, codec } of AVC_PROFILES) {
    const result = await deps.isConfigSupported({
      codec,
      width,
      height,
      framerate: fps,
      bitrate,
      hardwareAcceleration,
    })
    profiles[profile] = result.supported === true
  }
  const mediabunny = await deps.canEncodeVideo('avc', {
    width,
    height,
    bitrate,
    hardwareAcceleration,
  })
  return { profiles, mediabunny }
}
