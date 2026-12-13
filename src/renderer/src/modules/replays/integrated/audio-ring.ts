export const QUANTUM_FRAMES = 128
export const PREBUFFER_FRAMES = 2048

/** What the output posts to the worklet; a port delivers them in order. */
export type WorkletMessage =
  | { type: 'block'; left: Float32Array; right: Float32Array }
  | { type: 'gain'; value: number }
  | { type: 'flush' }

/** What the worklet posts back: every few quanta, and once at once after each flush. */
export interface WorkletStatus {
  type: 'status'
  consumedFrames: number
  underruns: number
  buffered: number
  /** Flushes applied so far; the first status carrying a new count is the one sent by that flush. */
  flushes: number
}

interface Block {
  readonly left: Float32Array
  readonly right: Float32Array
  offset: number
}

/** Planar stereo FIFO the audio worklet drains one render quantum at a time. */
export class AudioRing {
  private readonly blocks: Block[] = []
  private frames = 0
  private primed = false
  private gain = 1
  private consumed = 0
  private underrunCount = 0
  private flushCount = 0

  get buffered(): number {
    return this.frames
  }

  get consumedFrames(): number {
    return this.consumed
  }

  get underruns(): number {
    return this.underrunCount
  }

  get flushes(): number {
    return this.flushCount
  }

  status(): WorkletStatus {
    return {
      type: 'status',
      consumedFrames: this.consumed,
      underruns: this.underrunCount,
      buffered: this.frames,
      flushes: this.flushCount,
    }
  }

  setGain(gain: number): void {
    this.gain = gain
  }

  push(left: Float32Array, right: Float32Array): void {
    const length = Math.min(left.length, right.length)
    if (length === 0) return
    this.blocks.push({ left, right, offset: 0 })
    this.frames += length
    if (!this.primed && this.frames >= PREBUFFER_FRAMES) this.primed = true
  }

  /**
   * Drops every queued frame and counts it as consumed: the output's posted − consumed and the
   * engine's play position both assume each posted frame is played once, so a dropped frame left
   * uncounted would hold the queue above the fill target for good. Stays primed, so the sound
   * after a seek is not held back by a second prebuffer. Returns the dropped frames. (story 377)
   */
  flush(): number {
    const dropped = this.frames
    this.blocks.length = 0
    this.frames = 0
    this.consumed += dropped
    this.flushCount++
    return dropped
  }

  pull(outLeft: Float32Array, outRight: Float32Array): void {
    const want = Math.min(outLeft.length, outRight.length)
    outLeft.fill(0)
    outRight.fill(0)
    // Before the first prebuffer fill the stream has not started, so silence is not a fault.
    if (!this.primed) return
    let written = 0
    while (written < want && this.blocks.length > 0) {
      const block = this.blocks[0]
      const available = Math.min(block.left.length, block.right.length) - block.offset
      const n = Math.min(available, want - written)
      for (let i = 0; i < n; i++) {
        outLeft[written + i] = block.left[block.offset + i] * this.gain
        outRight[written + i] = block.right[block.offset + i] * this.gain
      }
      block.offset += n
      written += n
      if (n === available) this.blocks.shift()
    }
    this.frames -= written
    this.consumed += written
    if (written < want) this.underrunCount++
  }
}
