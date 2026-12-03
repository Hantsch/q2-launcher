export const AUDIO_SAMPLE_RATE = 48000

/**
 * Audio frames a demo step of `ms` milliseconds yields. Only 48 kHz is defined, which makes the
 * count an exact integer; `ms` must be a non-negative integer because `q2l_step` takes an `int`
 * (story 305)
 */
export function audioFramesForStep(ms: number, sampleRate: number): number {
  if (sampleRate !== AUDIO_SAMPLE_RATE) {
    throw new RangeError(`unsupported sample rate ${sampleRate}, expected ${AUDIO_SAMPLE_RATE}`)
  }
  if (!Number.isInteger(ms) || ms < 0) {
    throw new RangeError(`step must be a non-negative integer of milliseconds, got ${ms}`)
  }
  return (AUDIO_SAMPLE_RATE / 1000) * ms
}

/**
 * Where a step's sound goes on the export timeline, whose t = 0 is the range start `fromMs`, the
 * picture's origin too: the step's samples cover the demo from `stepStartMs` on, so they start at
 * `stepStartMs - fromMs`. Samples from before the range start are cut, so the first sample of the
 * track is the one played at `fromMs`. `pcm` is interleaved stereo; null when nothing is left.
 * (story 307)
 */
export function placeStepAudio(
  pcm: Int16Array,
  stepStartMs: number,
  fromMs: number,
  sampleRate: number,
): { timestampS: number; data: Int16Array } | null {
  const offsetMs = stepStartMs - fromMs
  const frames = pcm.length / 2
  const cut = offsetMs < 0 ? Math.min(frames, Math.round((-offsetMs * sampleRate) / 1000)) : 0
  if (cut === frames) return null
  return { timestampS: Math.max(0, offsetMs) / 1000, data: cut > 0 ? pcm.subarray(cut * 2) : pcm }
}
