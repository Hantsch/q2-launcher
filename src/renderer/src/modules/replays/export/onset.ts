/**
 * Energy-onset detector for the engine test lane, which compares when sounds start in a captured
 * export against when the demo played them. It has no product consumer; the engine lane bundles it.
 * Pure: mono PCM in, onset times in milliseconds out.
 */

export const WINDOW_MS = 5
export const HISTORY_MS = 100
export const RISE_FACTOR = 8
export const FLOOR_DBFS = -50
export const DEAD_TIME_MS = 50

const FLOOR_ENERGY = 10 ** (FLOOR_DBFS / 10)

/** Onset times (ms, ascending) of the energy rises in `pcm`, mono samples in [-1, 1]. */
export function detectOnsets(pcm: Float32Array, sampleRate: number): number[] {
  if (!(sampleRate > 0)) throw new Error(`sampleRate must be positive, got ${sampleRate}`)

  const windowSize = Math.max(1, Math.round((sampleRate * WINDOW_MS) / 1000))
  const historyWindows = Math.max(1, Math.round(HISTORY_MS / WINDOW_MS))
  const deadSamples = (sampleRate * DEAD_TIME_MS) / 1000
  const windowCount = Math.floor(pcm.length / windowSize)

  const energy = new Float64Array(windowCount)
  for (let w = 0; w < windowCount; w++) {
    let sum = 0
    for (let i = w * windowSize, end = i + windowSize; i < end; i++) sum += pcm[i] * pcm[i]
    energy[w] = sum / windowSize
  }

  const onsets: number[] = []
  let blockedUntil = -Infinity
  for (let w = 1; w < windowCount; w++) {
    const start = w * windowSize
    if (start < blockedUntil) continue

    let history = 0
    const first = Math.max(0, w - historyWindows)
    for (let h = first; h < w; h++) history += energy[h]
    history /= w - first

    const threshold = Math.max(RISE_FACTOR * history, FLOOR_ENERGY)
    if (energy[w] <= threshold) continue

    // Window granularity alone is up to WINDOW_MS off; a burst may also start in the window before.
    const amplitude = Math.sqrt(threshold)
    let onset = start
    for (let i = start - windowSize; i < start + windowSize; i++) {
      if (Math.abs(pcm[i]) > amplitude) {
        onset = i
        break
      }
    }
    onsets.push((onset / sampleRate) * 1000)
    blockedUntil = onset + deadSamples
  }
  return onsets
}
