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
