/**
 * Per-frame durations in whole milliseconds for stepping a demo at `fps`. Entry i is the rounded
 * difference of cumulative times, so the rounding error never accumulates: the first `fps` entries
 * always sum to exactly 1000 ms (story 300)
 */
export function stepCadence(fps: number, frameCount: number): number[] {
  const cadence: number[] = []
  for (let i = 0; i < frameCount; i++) {
    cadence.push(Math.round(((i + 1) * 1000) / fps) - Math.round((i * 1000) / fps))
  }
  return cadence
}
