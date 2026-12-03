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
