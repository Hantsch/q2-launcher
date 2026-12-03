// Audio-capture page for `npm run test:engine` (served as /boot.js): plays a demo with the web sound
// driver, begins a capture and pulls each step's sound with _q2l_audio_take. Every step of ms msec
// must yield exactly 48 * ms stereo frames, nothing painted before the capture may reach the host,
// and a take smaller than what is painted leaves the rest for the next one. (story 305)

import { report, watchCsp } from './lib/page.js'
import { DEMO_PLAYING, bootEngine, stepMsAt } from './engine-page.js'

const KHZ = 48
// The export's cadence: 16/17/17 ms steps, 5000 ms over 300 steps.
const FPS = 60
const STEPS = 300
// The ring of the web driver (RING_FRAMES in engine/patches/0008-*): a take never returns more.
const SCRATCH_FRAMES = 0x8000
const WARMUP_CAP = 900
const WARMUP_STREAK = 3
const SPLIT_STEP_MS = 17
const SPLIT_FIRST = 100

watchCsp()

async function main() {
  const config = await (await fetch('config.json')).json()
  const { engine, demoState, playDemo } = await bootEngine(config, {
    extraArgs: ['+set', 's_enable', '1', '+set', 's_driver', 'web', '+set', 's_khz', `${KHZ}`],
    extraExports: [
      '_q2l_seed',
      '_q2l_capture_begin',
      '_q2l_capture_end',
      '_q2l_audio_take',
      '_malloc',
      '_free',
    ],
  })

  engine._q2l_seed(config.seed)
  playDemo()
  // The warm-up of spikes/286-dma-audio-pull: steps until three in a row render a frame.
  let streak = 0
  for (let i = 0; streak < WARMUP_STREAK; i++) {
    if (i >= WARMUP_CAP) throw new Error(`no steady rendering after ${WARMUP_CAP} steps`)
    const before = engine._q2l_frames_rendered()
    engine._q2l_step(stepMsAt(i, FPS))
    const steady = engine._q2l_frames_rendered() - before === 1 && demoState() === DEMO_PLAYING
    streak = steady ? streak + 1 : 0
  }

  const failures = []
  const scratch = engine._malloc(SCRATCH_FRAMES * 4)
  const take = (frames) => engine._q2l_audio_take(scratch, frames)
  engine._q2l_capture_begin(config.seed, 0, 0)

  let exact = 0
  let total = 0
  let expectedTotal = 0
  for (let i = 0; i < STEPS; i++) {
    const ms = stepMsAt(i, FPS)
    engine._q2l_step(ms)
    const got = take(SCRATCH_FRAMES)
    const expected = KHZ * ms
    if (got === expected) exact++
    else failures.push(`step ${i}: ${ms} ms, expected ${expected} frames, got ${got}`)
    total += got
    expectedTotal += expected
  }
  if (total !== expectedTotal)
    failures.push(`total: expected ${expectedTotal} frames, got ${total}`)

  engine._q2l_step(SPLIT_STEP_MS)
  const split = [take(SPLIT_FIRST), take(SCRATCH_FRAMES), take(SCRATCH_FRAMES)]
  const splitExpected = [SPLIT_FIRST, KHZ * SPLIT_STEP_MS - SPLIT_FIRST, 0]
  if (split.some((got, i) => got !== splitExpected[i]))
    failures.push(
      `split take after a ${SPLIT_STEP_MS} ms step: expected ${splitExpected.join('+')}, got ${split.join('+')}`,
    )

  engine._q2l_capture_end()
  engine._free(scratch)

  report({
    type: 'done',
    result: {
      failures,
      summary: `audio-capture: ${exact}/${STEPS} steps exact, ${total} frames, split take ${split[0]}+${split[1]}`,
    },
  })
}

main().catch((error) =>
  report({ type: 'error', message: String(error && error.stack ? error.stack : error) }),
)
