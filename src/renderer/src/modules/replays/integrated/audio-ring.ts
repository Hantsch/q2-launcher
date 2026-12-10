export const QUANTUM_FRAMES = 128
export const PREBUFFER_FRAMES = 2048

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

  get buffered(): number {
    return this.frames
  }

  get consumedFrames(): number {
    return this.consumed
  }

  get underruns(): number {
    return this.underrunCount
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
