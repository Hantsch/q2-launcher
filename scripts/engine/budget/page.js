// Measuring page for `npm run engine:budget` (served as /boot.js): one engine instance, timed from
// the factory call through real-time demo playback to stepped 1080p frames. The host owns the
// frame loop (`_q2l_frame` per animation frame); the engine has no loop of its own. (story 298)

import { report, watchCsp } from './lib/page.js'
import {
  DEMO_ENDED,
  DEMO_ERROR,
  DEMO_NONE,
  DEMO_PLAYING,
  bootEngine,
  stepFrames,
  stepMsAt,
} from './engine-page.js'

const PHASE_TIMEOUT_MS = 90_000
const WARMUP_CAP = 900
const WARMUP_STREAK = 3

Object.assign(document.documentElement.style, { margin: '0', background: '#000' })
Object.assign(document.body.style, { margin: '0', background: '#000', overflow: 'hidden' })

watchCsp()

const stepMs60 = (i) => stepMsAt(i, 60)

const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve))
const round2 = (n) => Math.round(n * 100) / 100

async function main() {
  const config = await (await fetch('config.json')).json()
  const parity = config.mode === 'parity'
  const { engine, canvas, gl, glRenderer, startupMs, demoState, playDemo } = await bootEngine(
    config,
    { extraExports: parity ? ['_q2l_seed'] : [] },
  )
  const deadline = (phase) => {
    const end = performance.now() + PHASE_TIMEOUT_MS
    return () => {
      if (performance.now() > end)
        throw new Error(`${phase}: no result after ${PHASE_TIMEOUT_MS} ms`)
    }
  }

  if (parity) {
    // Seeding follows init because the engine's own startup consumes the generator.
    engine._q2l_seed(config.seed)
    playDemo()
    const hashes = []
    await stepFrames(engine, gl, {
      fps: config.fps,
      hashEvery: config.hashEvery,
      maxSteps: config.steps,
      demoState,
      onSample: ({ frame, sha256 }) => hashes.push({ frame, sha256 }),
    })
    report({ type: 'done', measured: { hashes } })
    return
  }

  // The loading plaque and the console are drawn through the same page flip and count as rendered
  // frames too; the demo's first frame is the first one rendered by a frame that ends in playback.
  const firstFrameStart = performance.now()
  playDemo()
  let firstFrameMs = null
  const firstFrameDeadline = deadline('first frame')
  while (firstFrameMs === null) {
    firstFrameDeadline()
    const ts = await nextFrame()
    const before = engine._q2l_frames_rendered()
    engine._q2l_frame(Math.floor(ts))
    const state = demoState()
    if (state === DEMO_ERROR || state === DEMO_ENDED)
      throw new Error(`first frame: demo state ${state} before the demo drew a frame`)
    if (state === DEMO_PLAYING && engine._q2l_frames_rendered() > before)
      firstFrameMs = performance.now() - firstFrameStart
  }

  // Time inside the frame call, never the animation-frame interval: that one is capped by vsync.
  // The rAF timestamps only measure how much real time of playback has been covered.
  const playback = { iterations: 0, idleIterations: 0, restarts: 0, playedMs: 0 }
  let busyMs = 0
  let wasPlaying = true
  let previousTs = null
  let playbackDeadline = deadline('playback')
  while (playback.playedMs < config.playbackMs) {
    if (!wasPlaying) playbackDeadline()
    const ts = await nextFrame()
    const before = engine._q2l_frames_rendered()
    const start = performance.now()
    engine._q2l_frame(Math.floor(ts))
    const inside = performance.now() - start
    const rendered = engine._q2l_frames_rendered() - before
    const state = demoState()
    if (state === DEMO_ERROR) throw new Error('playback: the demo ended in an engine error')
    // Map loads after a restart and the held last frame are not playback.
    if (wasPlaying && state === DEMO_PLAYING) {
      if (previousTs !== null) playback.playedMs += ts - previousTs
      if (rendered > 0) {
        busyMs += inside
        playback.iterations++
      } else playback.idleIterations++
    }
    previousTs = ts
    wasPlaying = state === DEMO_PLAYING
    // The demo is shorter than the playback window; it restarts until the window is covered.
    if (state === DEMO_ENDED || state === DEMO_NONE) {
      playDemo()
      playback.restarts++
      wasPlaying = false
      previousTs = null
      playbackDeadline = deadline('playback restart')
    }
  }
  if (playback.iterations === 0) throw new Error('playback: no iteration rendered a frame')
  playback.playedMs = Math.round(playback.playedMs)

  // No frame loop runs from here on: the steps are the only frames.
  canvas.width = config.stepWidth
  canvas.height = config.stepHeight
  engine._q2l_resize()
  if (gl.drawingBufferWidth !== config.stepWidth || gl.drawingBufferHeight !== config.stepHeight)
    throw new Error(
      `step: drawing buffer is ${gl.drawingBufferWidth}x${gl.drawingBufferHeight}, not ${config.stepWidth}x${config.stepHeight}`,
    )
  // Restarted so the counted steps never reach the end of the demo.
  playDemo()
  let streak = 0
  for (let warmup = 0; streak < WARMUP_STREAK; warmup++) {
    if (warmup >= WARMUP_CAP) throw new Error(`step: no steady rendering after ${WARMUP_CAP} steps`)
    const before = engine._q2l_frames_rendered()
    engine._q2l_step(stepMs60(warmup))
    const steady = engine._q2l_frames_rendered() - before === 1 && demoState() === DEMO_PLAYING
    streak = steady ? streak + 1 : 0
  }
  gl.finish()
  let stepMs = 0
  for (let i = 0; i < config.steps; i++) {
    const before = engine._q2l_frames_rendered()
    const start = performance.now()
    engine._q2l_step(stepMs60(i))
    // Without it the time would cover only submitting the commands, not drawing them.
    gl.finish()
    stepMs += performance.now() - start
    const rendered = engine._q2l_frames_rendered() - before
    const state = demoState()
    if (rendered !== 1 || state !== DEMO_PLAYING)
      throw new Error(`step ${i}: rendered ${rendered} frames in demo state ${state}`)
  }

  report({
    type: 'done',
    measured: {
      startupMs: round2(startupMs),
      firstFrameMs: round2(firstFrameMs),
      meanFrameMs: round2(busyMs / playback.iterations),
      step1080pMs: round2(stepMs / config.steps),
      glRenderer,
      playback,
    },
  })
}

main().catch((error) =>
  report({ type: 'error', message: String(error && error.stack ? error.stack : error) }),
)
