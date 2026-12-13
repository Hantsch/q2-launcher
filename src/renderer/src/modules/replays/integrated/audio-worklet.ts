import { AudioRing, type WorkletMessage } from './audio-ring'

const STATUS_EVERY_QUANTA = 4

class Q2lAudioProcessor extends AudioWorkletProcessor {
  private readonly ring = new AudioRing()
  private quanta = 0

  constructor() {
    super()
    this.port.onmessage = (event: MessageEvent<WorkletMessage>): void => {
      const message = event.data
      if (message.type === 'block') this.ring.push(message.left, message.right)
      else if (message.type === 'gain') this.ring.setGain(message.value)
      else if (message.type === 'flush') {
        this.ring.flush()
        // At once, not on the next status tick: the output re-syncs its posted count to this one.
        this.port.postMessage(this.ring.status())
      }
    }
  }

  override process(_inputs: Float32Array[][], outputs: Float32Array[][]): boolean {
    const [left, right] = outputs[0] ?? []
    if (left && right) this.ring.pull(left, right)
    if (++this.quanta % STATUS_EVERY_QUANTA === 0) {
      this.port.postMessage(this.ring.status())
    }
    return true
  }
}

registerProcessor('q2l-audio', Q2lAudioProcessor)
