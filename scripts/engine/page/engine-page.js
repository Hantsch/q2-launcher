// Browser module shared by the engine's measuring and capturing pages (served as /engine-page.js):
// boots one engine instance on the page canvas and steps it deterministically with `_q2l_step`.
// (story 298)

import { loadData, report } from './lib/page.js'

// Q2L_DEMO_* in engine/patches/0011-web-q2l-bridge-commands-and-state.patch.
export const DEMO_NONE = 0
export const DEMO_PLAYING = 2
export const DEMO_ENDED = 3
export const DEMO_ERROR = 4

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

// Integer steps that keep exact demo time at `fps`, as _q2l_step takes whole ms (16/17/17 at 60).
export const stepMsAt = (i, fps) =>
  Math.round(((i + 1) * 1000) / fps) - Math.round((i * 1000) / fps)

const toHex = (buffer) =>
  Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, '0')).join('')

/**
 * Creates the canvas, boots the engine and returns its handles. `startupMs` covers the factory and
 * `callMain`, not the copy of the game data into MEMFS, which is the host's cost.
 */
export async function bootEngine(config, { extraArgs = [], extraExports = [] } = {}) {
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
  const missing = [...REQUIRED_EXPORTS, ...extraExports].filter(
    (name) => typeof engine[name] !== 'function',
  )
  if (missing.length > 0)
    throw new Error(`the engine build lacks ${missing.join(', ')} - run npm run engine:build`)
  for (const dir of ['/q2/baseq2/demos', '/q2home']) engine.FS.mkdirTree(dir)
  for (const { vpath, bytes } of files) {
    engine.FS.mkdirTree(`/q2/${vpath.slice(0, vpath.lastIndexOf('/'))}`)
    engine.FS.writeFile(`/q2/${vpath}`, bytes)
  }
  const mainStart = performance.now()
  engine.callMain([
    ...['+set', 'basedir', '/q2', '+set', 'homedir', '/q2home', '+set', 's_enable', '0'],
    ...['+set', 'cl_autopause', '0', '+set', 'scr_showpause', '0', '+set', 'cl_demowait', '1'],
    ...['+set', 'con_notifylines', '0', '+set', 'scr_demobar', '0'],
    // The default is fullscreen: a granted request stretches the canvas to the display.
    ...['+set', 'vid_fullscreen', '0'],
    ...['+set', 'cl_async', '1', '+set', 'r_maxfps', '0'],
    ...extraArgs,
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

  return { engine, canvas, gl, glRenderer, startupMs, demoState, playDemo }
}

/**
 * The spikes/285-deterministic-step method: after a parity warm-up, steps the engine one rendered
 * frame at a time and reads the RGBA drawing buffer on every `hashEvery`-th frame (frame = counted
 * step + 1). The read happens in the same task as the step because the buffer is cleared on
 * composite. Stops after `maxSteps` steps or, with `untilEnded`, when the demo leaves playing;
 * with `untilEnded`, reaching `maxSteps` while the demo still plays throws (hang guard) unless
 * `capIsEnd` says the cap is the intended end of a long demo.
 * `transform(pixels, frame)`, when given, may change the read pixels in place before they are
 * hashed. Returns the number of counted steps.
 */
export async function stepFrames(
  engine,
  gl,
  {
    fps,
    hashEvery,
    maxSteps,
    untilEnded = false,
    capIsEnd = false,
    demoState,
    onSample,
    transform,
  },
) {
  let streak = 0
  for (let warmup = 0; streak < WARMUP_STREAK; warmup++) {
    if (warmup >= WARMUP_CAP)
      throw new Error(`parity: no steady rendering after ${WARMUP_CAP} steps`)
    const before = engine._q2l_frames_rendered()
    engine._q2l_step(stepMsAt(warmup, fps))
    const steady = engine._q2l_frames_rendered() - before === 1 && demoState() === DEMO_PLAYING
    streak = steady ? streak + 1 : 0
  }
  const width = gl.drawingBufferWidth
  const height = gl.drawingBufferHeight
  const pixels = new Uint8Array(width * height * 4)
  const hashes = new Set()
  let steps = 0
  let ended = false
  for (let i = 0; i < maxSteps; i++) {
    const before = engine._q2l_frames_rendered()
    engine._q2l_step(stepMsAt(i, fps))
    const rendered = engine._q2l_frames_rendered() - before
    if (untilEnded) {
      const state = demoState()
      if (state === DEMO_ERROR) throw new Error(`parity: step ${i} ended in an engine error`)
      if (state !== DEMO_PLAYING) {
        ended = true
        break
      }
    }
    if (rendered !== 1) throw new Error(`parity: step ${i} rendered ${rendered} frames`)
    steps++
    const frame = i + 1
    if (frame % hashEvery !== 0) continue
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
    transform?.(pixels, frame)
    const sha256 = toHex(await crypto.subtle.digest('SHA-256', pixels))
    hashes.add(sha256)
    await onSample({ frame, sha256, pixels })
  }
  if (untilEnded && !ended && !capIsEnd)
    throw new Error(`parity: demo still playing after maxSteps (${maxSteps}) steps`)
  if (hashes.size < 2)
    throw new Error('parity: every sampled frame hashes the same - nothing was drawn')
  return steps
}
