import { AUDIO_SAMPLE_RATE } from './audio-frames'

/**
 * The engine mixes at s_volume 0.25 (-12 dB) so its own int16 clip never triggers. The launcher
 * restores the x4 gain in float and limits, so a loud take is shaped instead of hard-clipped.
 */
export const HEADROOM_VOLUME = 0.25
export const CEILING = 0.97

const RELEASE_SECONDS = 0.05
const RELEASE_COEF = 1 - Math.exp(-1 / (RELEASE_SECONDS * AUDIO_SAMPLE_RATE))

/** Stereo-linked peak limiter: instant attack, ~50 ms exponential release. The envelope carries across calls. */
export class HeadroomLimiter {
  private env = 1

  process(s16: Int16Array, outLeft: Float32Array, outRight: Float32Array): void {
    const frames = s16.length >> 1
    for (let i = 0; i < frames; i++) {
      const l = s16[2 * i] / 32768 / HEADROOM_VOLUME
      const r = s16[2 * i + 1] / 32768 / HEADROOM_VOLUME
      const peak = Math.max(Math.abs(l), Math.abs(r))
      const target = peak > CEILING ? CEILING / peak : 1
      // the release must never lift the envelope above what this frame allows
      this.env = Math.min(target, this.env + (1 - this.env) * RELEASE_COEF)
      outLeft[i] = l * this.env
      outRight[i] = r * this.env
    }
  }

  processInt16(s16: Int16Array): Int16Array {
    const frames = s16.length >> 1
    const left = new Float32Array(frames)
    const right = new Float32Array(frames)
    this.process(s16, left, right)
    const out = new Int16Array(frames * 2)
    for (let i = 0; i < frames; i++) {
      out[2 * i] = toInt16(left[i])
      out[2 * i + 1] = toInt16(right[i])
    }
    return out
  }
}

function toInt16(x: number): number {
  return Math.max(-32768, Math.min(32767, Math.round(x * 32768)))
}
