// Corrupt-demo page for `npm run test:engine` (served as /boot.js): plays a truncated demo and
// reports the engine's own error text once error_seq moves. (story 312)

import { report, watchCsp } from './lib/page.js'
import { bootEngine, stepMsAt } from './engine-page.js'

const FPS = 30
const MAX_STEPS = 900

watchCsp()

async function main() {
  const config = await (await fetch('config.json')).json()
  const { engine, playDemo } = await bootEngine(config, { extraExports: ['_q2l_seed'] })
  engine._q2l_seed(config.seed)
  playDemo()
  // HEAPU8 is replaced when the wasm memory grows: read it at use.
  const read = () => {
    const ptr = engine._q2l_state()
    const heap = engine.HEAPU8
    const view = new DataView(heap.buffer)
    const start = ptr + config.errorOffset
    const bytes = heap.subarray(start, start + config.errorSize)
    const nul = bytes.indexOf(0)
    return {
      errorSeq: view.getUint32(ptr + config.errorSeqOffset, true),
      error: new TextDecoder().decode(nul < 0 ? bytes : bytes.subarray(0, nul)),
    }
  }
  for (let i = 0; i < MAX_STEPS; i++) {
    const state = read()
    if (state.errorSeq > 0) return report({ type: 'done', result: { error: state.error } })
    engine._q2l_step(stepMsAt(i, FPS))
  }
  report({ type: 'done', result: { error: null } })
}

main().catch((error) => report({ type: 'error', message: String(error?.stack ?? error) }))
