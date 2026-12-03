import { canEncodeAudio, canEncodeVideo } from 'mediabunny'
import {
  AAC_CODEC_STRING,
  AVC_PROFILES,
  exportBitrate,
  hardwareAccelerationFor,
  type AacBitrate,
  type AudioFlags,
  type AudioProbe,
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

export type AudioProbeDeps = {
  isAudioConfigSupported: (config: {
    codec: string
    sampleRate: number
    numberOfChannels: number
    bitrate: number
  }) => Promise<{ supported?: boolean }>
  canEncodeAudio: (
    codec: 'aac',
    options: { numberOfChannels: number; sampleRate: number; bitrate: number },
  ) => Promise<boolean>
  ensurePolyfill: () => Promise<boolean>
  polyfillRegistered: () => boolean
}

const realAudioDeps = (
  polyfill: Pick<AudioProbeDeps, 'ensurePolyfill' | 'polyfillRegistered'>,
): AudioProbeDeps => ({
  isAudioConfigSupported: (c) => AudioEncoder.isConfigSupported(c),
  canEncodeAudio,
  ...polyfill,
})

export async function probeAudioEncoder(
  input: { bitrate: AacBitrate; flags: Pick<AudioFlags, 'polyfill' | 'force'> },
  deps: Pick<AudioProbeDeps, 'ensurePolyfill' | 'polyfillRegistered'> & Partial<AudioProbeDeps>,
): Promise<AudioProbe> {
  const d: AudioProbeDeps = { ...realAudioDeps(deps), ...deps }
  const { bitrate, flags } = input
  const sampleRate = 48000
  const numberOfChannels = 2
  const config = { codec: AAC_CODEC_STRING, sampleRate, numberOfChannels, bitrate }
  const native = (await d.isAudioConfigSupported(config)).supported === true
  // A registered polyfill answers isConfigSupported itself, so it is not native AAC.
  const webcodecs = native && !d.polyfillRegistered()
  let polyfill = false
  if (flags.polyfill && (!webcodecs || flags.force === 'polyfill')) {
    polyfill =
      (await d.ensurePolyfill()) &&
      (await d.canEncodeAudio('aac', { numberOfChannels, sampleRate, bitrate }))
  }
  return { webcodecs, polyfill }
}
