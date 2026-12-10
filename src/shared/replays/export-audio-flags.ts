export const FORCED_AUDIO_TIERS = ['webcodecs', 'polyfill', 'none'] as const

export type ForcedAudioTier = (typeof FORCED_AUDIO_TIERS)[number]

/** A release build never honours the override, whatever the environment carries. */
export function forcedAudioTier(
  raw: string | undefined,
  devBuild: boolean,
): ForcedAudioTier | null {
  if (!devBuild) return null
  return FORCED_AUDIO_TIERS.find((tier) => tier === raw) ?? null
}
