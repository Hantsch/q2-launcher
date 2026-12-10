import { AudioRing } from './audio-ring'

const STATUS_EVERY_QUANTA = 4

type WorkletMessage =
  { type: 'block'; left: Float32Array; right: Float32Array } | { type: 'gain'; value: number }

class Q2lAudioProcessor extends AudioWorkletProcessor {
  private readonly ring = new AudioRing()
  private quanta = 0

  constructor() {
    super()
    this.port.onmessage = (event: MessageEvent<WorkletMessage>): void => {
      const message = event.data
      if (message.type === 'block') this.ring.push(message.left, message.right)
      else if (message.type === 'gain') this.ring.setGain(message.value)
    }
  }

  override process(_inputs: Float32Array[][], outputs: Float32Array[][]): boolean {
    const [left, right] = outputs[0] ?? []
    if (left && right) this.ring.pull(left, right)
    if (++this.quanta % STATUS_EVERY_QUANTA === 0) {
      this.port.postMessage({
        type: 'status',
        consumedFrames: this.ring.consumedFrames,
        underruns: this.ring.underruns,
        buffered: this.ring.buffered,
      })
    }
    return true
  }
}

registerProcessor('q2l-audio', Q2lAudioProcessor)
