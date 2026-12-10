// Spike page: one engine instance, loop-less (the host calls q2l_frame / q2l_step). It reaches the
// demo start through the bridge commands, then runs captures of N steps with every WebGL frame
// hashed, a cadence check and, on request, a minimised-window timing. State comes from q2l_state().

import { loadData, report, sleep, toHex, watchCsp } from './lib/page.js'

const WIDTH = 640
const HEIGHT = 480
const START_MS = 2000
const DEMO = 'move-fire'
const SEEK_ABSOLUTE = 1
const DEMO_PLAYING = 2
const FRAME_CAP = 900
const MINIMISED_STEPS = 120
// q2l_state_t offsets (patch 0011): frame_seq 4, demo_state 8, position_ms 12, seeking 28.
const OFFSET = { frameSeq: 4, demoState: 8, positionMs: 12, seeking: 28 }
// What q2l_capture_begin forces, and the engine's start values it must restore at the end.
const FORCED = { cl_async: '1', r_maxfps: '0', cl_flares: '0', cl_paused: '0', sv_paused: '0' }
const STARTED = { cl_async: '0', r_maxfps: '30', cl_flares: '1' }

Object.assign(document.documentElement.style, { margin: '0', background: '#000' })
Object.assign(document.body.style, { margin: '0', background: '#000' })

watchCsp()

const canvas = document.createElement('canvas')
// The engine's video driver binds to this id (patch 0009).
canvas.id = 'q2l-engine-canvas'
canvas.width = WIDTH
canvas.height = HEIGHT
Object.assign(canvas.style, { display: 'block', width: `${WIDTH}px`, height: `${HEIGHT}px` })
document.body.append(canvas)

// The main process minimises / restores the window, then resumes the page through this hook.
let resume = null
window.__q2lResume = () => resume?.()
function hostPhase(name) {
  return new Promise((resolve) => {
    resume = resolve
    report({ type: 'phase', name })
  })
}

function isSingleColour(pixels) {
  for (let i = 4; i < pixels.length; i += 4)
    if (
      pixels[i] !== pixels[0] ||
      pixels[i + 1] !== pixels[1] ||
      pixels[i + 2] !== pixels[2] ||
      pixels[i + 3] !== pixels[3]
    )
      return false
  return true
}

const cadenceMs = (fps, i) => Math.round(((i + 1) * 1000) / fps) - Math.round((i * 1000) / fps)

async function main() {
  const config = await (await fetch('config.json')).json()
  const files = await loadData()
  const { default: createEngine } = await import('./engine/q2pro.js')
  // Typing a cvar name prints `"name" is "value"`; the last value seen per name is kept.
  const printed = new Map()
  const log = (text) => {
    const m = /^"(\w+)" is "([^"]*)"/.exec(text)
    if (m) printed.set(m[1], m[2])
    report({ type: 'log', text })
  }
  const engine = await createEngine({ canvas, noInitialRun: true, print: log, printErr: log })
  const required = ['q2l_frame', 'q2l_play_demo', 'q2l_seek', 'q2l_state', 'q2l_step']
  required.push('q2l_capture_begin', 'q2l_capture_end', 'q2l_frames_rendered')
  required.push('q2l_console', 'q2l_set_paused')
  const missing = required.filter((name) => typeof engine[`_${name}`] !== 'function')
  if (missing.length > 0)
    throw new Error(`the engine build lacks ${missing.join(', ')} - run npm run engine:build`)
  for (const dir of ['/q2/baseq2/demos', '/q2home']) engine.FS.mkdirTree(dir)
  for (const { vpath, bytes } of files) engine.FS.writeFile(`/q2/${vpath}`, bytes)
  engine.callMain([
    ...['+set', 'basedir', '/q2', '+set', 'homedir', '/q2home', '+set', 's_enable', '0'],
    ...['+set', 'cl_autopause', '0', '+set', 'scr_showpause', '0', '+set', 'cl_demowait', '1'],
    // The opposite of what q2l_capture_begin forces: a begin that forced nothing fails the run.
    ...Object.entries(STARTED).flatMap(([name, value]) => ['+set', name, value]),
  ])

  const gl = canvas.getContext('webgl2')
  if (!gl) throw new Error('no WebGL2 context on the engine canvas')
  const debugInfo = gl.getExtension('WEBGL_debug_renderer_info')
  const glRenderer = debugInfo
    ? gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL)
    : String(gl.getParameter(gl.RENDERER))

  // HEAPU8 is replaced when the wasm memory grows: the view is made per read.
  const state = () => {
    const view = new DataView(engine.HEAPU8.buffer)
    const base = engine._q2l_state()
    return {
      frameSeq: view.getUint32(base + OFFSET.frameSeq, true),
      demoState: view.getInt32(base + OFFSET.demoState, true),
      positionMs: view.getInt32(base + OFFSET.positionMs, true),
      seeking: view.getInt32(base + OFFSET.seeking, true),
    }
  }

  let clock = 0
  const hostFrame = async () => {
    clock += 16
    engine._q2l_frame(clock)
    await sleep(0)
  }

  // Loading and the seek need host frames: a queued seek is applied one frame after the request.
  async function reachStart() {
    if (state().demoState !== DEMO_PLAYING) {
      engine.ccall('q2l_play_demo', null, ['string'], [DEMO])
      for (let i = 0; state().demoState !== DEMO_PLAYING; i++) {
        if (i >= FRAME_CAP) throw new Error('the demo never reached playing')
        await hostFrame()
      }
    }
    engine._q2l_seek(SEEK_ABSOLUTE, START_MS)
    for (let i = 0; i < FRAME_CAP; i++) {
      await hostFrame()
      if (i >= 1 && state().seeking === 0) return
    }
    throw new Error(`seek to ${START_MS} ms never completed`)
  }

  const pixels = new Uint8Array(WIDTH * HEIGHT * 4)
  const failures = []

  function expectCvars(label, expected) {
    for (const [name, value] of Object.entries(expected)) {
      printed.delete(name)
      engine.ccall('q2l_console', null, ['string'], [name])
      const got = printed.get(name)
      if (got !== value) failures.push(`${label}: ${name} is ${got}, expected ${value}`)
    }
  }
  const restored = (paused) => ({
    ...STARTED,
    cl_paused: paused ? '2' : '0',
    sv_paused: paused ? '1' : '0',
  })

  async function capture(runIndex) {
    await reachStart()
    engine._q2l_capture_begin(config.seed, 0, 0)
    expectCvars(`run ${runIndex} after begin`, FORCED)
    const hashes = []
    try {
      for (let i = 0; i < config.frames; i++) {
        const before = engine._q2l_frames_rendered()
        engine._q2l_step(cadenceMs(30, i))
        const rendered = engine._q2l_frames_rendered() - before
        if (rendered !== 1) failures.push(`run ${runIndex}: step ${i} rendered ${rendered} frames`)
        // Same task as the step: the drawing buffer is cleared once the page composites.
        gl.readPixels(0, 0, WIDTH, HEIGHT, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
        if (isSingleColour(pixels)) failures.push(`run ${runIndex}: frame ${i} is a single colour`)
        hashes.push(toHex(await crypto.subtle.digest('SHA-256', pixels)))
      }
    } finally {
      engine._q2l_capture_end()
    }
    expectCvars(`run ${runIndex} after end`, restored(false))
    return hashes
  }

  const runs = []
  for (let r = 0; r < config.runs; r++) runs.push(await capture(r))

  // The player pauses before an export: the capture must run unpaused and give the pause back.
  await reachStart()
  engine._q2l_set_paused(1)
  expectCvars('cadence before begin', restored(true))
  engine._q2l_capture_begin(1, 0, 0)
  expectCvars('cadence after begin', FORCED)
  const before = state()
  const renderedBefore = engine._q2l_frames_rendered()
  for (let i = 0; i < 60; i++) engine._q2l_step(cadenceMs(60, i))
  const after = state()
  const framesRenderedDelta = engine._q2l_frames_rendered() - renderedBefore
  engine._q2l_capture_end()
  expectCvars('cadence after end', restored(true))
  engine._q2l_set_paused(0)
  const cadence = {
    positionMsDelta: after.positionMs - before.positionMs,
    frameSeqDelta: after.frameSeq - before.frameSeq,
    framesRenderedDelta,
  }

  let minimised = null
  if (config.minimised) {
    await reachStart()
    engine._q2l_capture_begin(config.seed, 0, 0)
    const timeSteps = () => {
      const start = performance.now()
      for (let i = 0; i < MINIMISED_STEPS; i++) engine._q2l_step(cadenceMs(30, i))
      return performance.now() - start
    }
    await hostPhase('minimise')
    const minimisedMs = timeSteps()
    await hostPhase('restore')
    const restoredMs = timeSteps()
    engine._q2l_capture_end()
    minimised = { steps: MINIMISED_STEPS, minimisedMs, restoredMs }
  }

  report({ type: 'done', runs, failures, cadence, minimised, glRenderer })
}

main().catch((error) =>
  report({ type: 'error', message: String(error && error.stack ? error.stack : error) }),
)
