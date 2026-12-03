export type AvcProfile = 'high' | 'main' | 'baseline'
export type HardwareAcceleration = 'no-preference' | 'prefer-software'

export const AVC_PROFILES: ReadonlyArray<{ profile: AvcProfile; codec: string }> = [
  { profile: 'high', codec: 'avc1.640028' },
  { profile: 'main', codec: 'avc1.4d0028' },
  { profile: 'baseline', codec: 'avc1.42e028' },
]

// Linux hardware H.264 encoding hangs or fails in Electron (electron/electron#55456).
export function hardwareAccelerationFor(platform: string): HardwareAcceleration {
  return platform === 'linux' ? 'prefer-software' : 'no-preference'
}

export type EncoderProbe = { profiles: Record<AvcProfile, boolean>; mediabunny: boolean }

export type VideoEncoderChoice =
  | {
      tier: 'webcodecs'
      codec: 'avc'
      profile: AvcProfile
      codecString: string
      hardwareAcceleration: HardwareAcceleration
    }
  | { tier: 'unavailable'; reasonKey: 'replays.export.unavailable.noH264' }

export function chooseVideoEncoder(probe: EncoderProbe, platform: string): VideoEncoderChoice {
  const found = AVC_PROFILES.find((p) => probe.profiles[p.profile])
  if (!found || !probe.mediabunny) {
    return { tier: 'unavailable', reasonKey: 'replays.export.unavailable.noH264' }
  }
  return {
    tier: 'webcodecs',
    codec: 'avc',
    profile: found.profile,
    codecString: found.codec,
    hardwareAcceleration: hardwareAccelerationFor(platform),
  }
}

export function exportBitrate(width: number, height: number, fps: number): number {
  return Math.round((16_000_000 * width * height * fps) / (1920 * 1080 * 60))
}

export const AAC_BITRATES = [96_000, 128_000, 160_000, 192_000] as const
export type AacBitrate = (typeof AAC_BITRATES)[number]
export const DEFAULT_AAC_BITRATE: AacBitrate = 192_000
export const AAC_CODEC_STRING = 'mp4a.40.2'

export type AudioTierName = 'webcodecs' | 'polyfill' | 'ffmpeg'
export type AudioProbe = { webcodecs: boolean; polyfill: boolean }
export type AudioFlags = {
  polyfill: boolean
  ffmpeg: boolean
  force: 'webcodecs' | 'polyfill' | 'none' | null
}
export type AudioTierChoice =
  | { tier: AudioTierName }
  | { tier: 'unavailable'; reasonKey: 'replays.export.error.noAudioEncoder' }

const NO_AUDIO_ENCODER = {
  tier: 'unavailable',
  reasonKey: 'replays.export.error.noAudioEncoder',
} as const

// A forced tier never falls back: a refusal is the point of forcing it.
export function selectAudioTier(probe: AudioProbe, flags: AudioFlags): AudioTierChoice {
  const polyfill = probe.polyfill && flags.polyfill
  if (flags.force === 'webcodecs') return probe.webcodecs ? { tier: 'webcodecs' } : NO_AUDIO_ENCODER
  if (flags.force === 'polyfill') return polyfill ? { tier: 'polyfill' } : NO_AUDIO_ENCODER
  if (flags.force === 'none') return NO_AUDIO_ENCODER
  if (probe.webcodecs) return { tier: 'webcodecs' }
  if (polyfill) return { tier: 'polyfill' }
  if (flags.ffmpeg) return { tier: 'ffmpeg' }
  return NO_AUDIO_ENCODER
}
