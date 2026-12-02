// Measuring page for `npm run engine:budget` (served as /boot.js): one engine instance, timed from
// the factory call through real-time demo playback to stepped 1080p frames. The host owns the
// frame loop (`_q2l_frame` per animation frame); the engine has no loop of its own. (story 298)

import { loadData, report, watchCsp } from './lib/page.js'

// Q2L_DEMO_* in engine/patches/0011-web-q2l-bridge-commands-and-state.patch.
const DEMO_NONE = 0
const DEMO_PLAYING = 2
const DEMO_ENDED = 3
const DEMO_ERROR = 4

const PHASE_TIMEOUT_MS = 90_000
const WARMUP_CAP = 900
const WARMUP_STREAK = 3
// A build from before the host-owned frame loop lacks some of these; it cannot be measured.
const REQUIRED_EXPORTS = [
  '_q2l_frame',
  '_q2l_state',
  '_q2l_play_demo',
  '_q2l_step',
  '_q2l_frames_rendered',
  '_q2l_resize',
  'callMain',
  'ccall',
]

Object.assign(document.documentElement.style, { margin: '0', background: '#000' })
Object.assign(document.body.style, { margin: '0', background: '#000', overflow: 'hidden' })

watchCsp()

// Integer steps that keep exact demo time at `fps`, as _q2l_step takes whole ms (16/17/17 at 60).
const stepMsAt = (i, fps) => Math.round(((i + 1) * 1000) / fps) - Math.round((i * 1000) / fps)
const stepMs60 = (i) => stepMsAt(i, 60)
const toHex = (buffer) =>
  Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, '0')).join('')

// The spikes/285-deterministic-step method: SHA-256 of the RGBA drawing buffer every
// `hashEvery`-th step, read in the same task as the step because the buffer is cleared on composite.
async function stepAndHash(engine, gl, config, demoState) {
  let streak = 0
  for (let warmup = 0; streak < WARMUP_STREAK; warmup++) {
    if (warmup >= WARMUP_CAP)
      throw new Error(`parity: no steady rendering after ${WARMUP_CAP} steps`)
    const before = engine._q2l_frames_rendered()
    engine._q2l_step(stepMsAt(warmup, config.fps))
    const steady = engine._q2l_frames_rendered() - before === 1 && demoState() === DEMO_PLAYING
    streak = steady ? streak + 1 : 0
  }
  const width = gl.drawingBufferWidth
  const height = gl.drawingBufferHeight
  const pixels = new Uint8Array(width * height * 4)
  const hashes = []
  for (let i = 0; i < config.steps; i++) {
    const before = engine._q2l_frames_rendered()
    engine._q2l_step(stepMsAt(i, config.fps))
    const rendered = engine._q2l_frames_rendered() - before
    if (rendered !== 1) throw new Error(`parity: step ${i} rendered ${rendered} frames`)
    const frame = i + 1
    if (frame % config.hashEvery !== 0) continue
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
    hashes.push({ frame, sha256: toHex(await crypto.subtle.digest('SHA-256', pixels)) })
  }
  if (new Set(hashes.map((h) => h.sha256)).size < 2)
    throw new Error('parity: every sampled frame hashes the same - nothing was drawn')
  return hashes
}

const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve))
const round2 = (n) => Math.round(n * 100) / 100

async function main() {
  const config = await (await fetch('config.json')).json()
  const parity = config.mode === 'parity'
  const required = parity ? [...REQUIRED_EXPORTS, '_q2l_seed'] : REQUIRED_EXPORTS
  const files = await loadData()
  const { default: createEngine } = await import('./engine/q2pro.js')

  // The engine draws into this id (engine/patches/0009-*).
  const canvas = document.createElement('canvas')
  canvas.id = 'q2l-engine-canvas'
  canvas.width = config.canvasWidth
  canvas.height = config.canvasHeight
  Object.assign(canvas.style, {
    display: 'block',
    width: `${config.canvasWidth}px`,
    height: `${config.canvasHeight}px`,
  })
  document.body.append(canvas)

  const log = (text) => report({ type: 'log', text })
  const factoryStart = performance.now()
  const engine = await createEngine({ canvas, noInitialRun: true, print: log, printErr: log })
  const factoryMs = performance.now() - factoryStart
  const missing = required.filter((name) => typeof engine[name] !== 'function')
  if (missing.length > 0)
    throw new Error(`the engine build lacks ${missing.join(', ')} - run npm run engine:build`)
  // Copying the game data into MEMFS is the host's cost, not the engine's: it stays out of startupMs.
  for (const dir of ['/q2/baseq2/demos', '/q2home']) engine.FS.mkdirTree(dir)
  for (const { vpath, bytes } of files) engine.FS.writeFile(`/q2/${vpath}`, bytes)
  const mainStart = performance.now()
  engine.callMain([
    ...['+set', 'basedir', '/q2', '+set', 'homedir', '/q2home', '+set', 's_enable', '0'],
    ...['+set', 'cl_autopause', '0', '+set', 'scr_showpause', '0', '+set', 'cl_demowait', '1'],
    ...['+set', 'con_notifylines', '0', '+set', 'scr_demobar', '0'],
    ...['+set', 'cl_async', '1', '+set', 'r_maxfps', '0'],
  ])
  const startupMs = factoryMs + (performance.now() - mainStart)

  const gl = canvas.getContext('webgl2')
  if (!gl) throw new Error('no WebGL2 context on the engine canvas')
  const debugInfo = gl.getExtension('WEBGL_debug_renderer_info')
  const glRenderer = debugInfo
    ? gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL)
    : String(gl.getParameter(gl.RENDERER))

  // HEAPU8 is replaced when the wasm memory grows: read it at use.
  const demoState = () =>
    new DataView(engine.HEAPU8.buffer).getInt32(engine._q2l_state() + config.demoStateOffset, true)
  const playDemo = () => engine.ccall('q2l_play_demo', null, ['string'], [config.demo])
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
    const hashes = await stepAndHash(engine, gl, config, demoState)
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
