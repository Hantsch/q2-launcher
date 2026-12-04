// Spike page: loads the data files into MEMFS, starts the engine, issues `demo <name>` for the
// MVD2 demo and drives one engine frame per animation frame. window.q2l is the surface main.mjs
// drives the page through (executeJavaScript); every harness mode is a method on it. (story 311)

import { loadData, report, sleep, toHex, watchCsp } from './lib/page.js'

// No inline styles under the production CSP; CSSOM writes are not governed by style-src.
Object.assign(document.documentElement.style, { margin: '0', height: '100%', overflow: 'hidden' })
Object.assign(document.body.style, { margin: '0', height: '100%', background: '#000' })
const canvas = document.getElementById('q2l-engine-canvas')
Object.assign(canvas.style, { display: 'block', width: '100vw', height: '100vh' })

watchCsp()
let engineError = null
function reportEngineError(error) {
  if (engineError) return
  engineError = {
    name: error && error.name ? String(error.name) : 'Error',
    message: error && error.message ? String(error.message) : String(error),
  }
  report({ type: 'engineError', error: engineError })
}
window.addEventListener('error', (e) => reportEngineError(e.error ?? e.message))
window.addEventListener('unhandledrejection', (e) => reportEngineError(e.reason))

// Emscripten keeps the print function it is created with; a reader taps it through this instead.
let printTap = null
const moduleOptions = {
  canvas,
  print: (text) => {
    if (printTap) printTap(text)
    report({ type: 'log', text })
  },
  printErr: (text) => report({ type: 'log', text }),
}

const SCALAR = {
  u32: (v, at) => v.getUint32(at, true),
  i32: (v, at) => v.getInt32(at, true),
  f32: (v, at) => v.getFloat32(at, true),
  i16: (v, at) => v.getInt16(at, true),
}
const SCALAR_BYTES = { u32: 4, i32: 4, f32: 4, i16: 2 }

/** Decodes q2l_state through engine/q2l_state_layout.json, so no offset is restated here. */
function stateReader(engine, layout) {
  const decoder = new TextDecoder()
  return () => {
    const base = engine._q2l_state()
    // Re-read per call: a heap growth detaches the old buffer.
    const view = new DataView(engine.HEAPU8.buffer)
    const out = {}
    for (const [name, { offset, type, count }] of Object.entries(layout.fields)) {
      const at = base + offset
      if (type === 'char') {
        const bytes = engine.HEAPU8.subarray(at, at + count)
        const end = bytes.indexOf(0)
        out[name] = decoder.decode(bytes.subarray(0, end < 0 ? count : end))
      } else {
        const values = Array.from({ length: count }, (_, i) =>
          SCALAR[type](view, at + i * SCALAR_BYTES[type]),
        )
        out[name] = count === 1 ? values[0] : values
      }
    }
    return out
  }
}

/** Runs console text and returns what it printed; a trailing echo flushes the last line. */
function consoleRunner(engine) {
  return (text) => {
    const lines = []
    printTap = (line) => lines.push(line)
    try {
      engine.ccall('q2l_console', null, ['string'], [text])
      engine.ccall('q2l_console', null, ['string'], ['echo'])
    } finally {
      printTap = null
    }
    return lines
  }
}

const STEP_MS = 100
const SETTLE_STEPS = 10
// Absolute mvdseek target (seconds from the first frame) both determinism runs start from.
const START_SECONDS = 10

const cadenceMs = (fps, i) => Math.round(((i + 1) * 1000) / fps) - Math.round((i * 1000) / fps)

/** The probe and determinism measurements; each returns plain data and never throws on a negative. */
function measurements({ engine, console: run, state }, canvas, demoName) {
  const step = (ms = STEP_MS) => engine._q2l_step(ms)
  const steps = (n) => Array.from({ length: n }, () => (step(), state().position_ms))
  const snap = () => {
    const { position_ms, frames_read, paused, seeking, pov_client, pov_name, demo_state } = state()
    return { position_ms, frames_read, paused, seeking, pov_client, pov_name, demo_state }
  }
  /** One command, then position/pov right after it and after 5 and SETTLE_STEPS * 2 steps. */
  const trial = (command) => {
    const before = snap()
    const lines = run(command)
    const samples = { after0: snap() }
    steps(5)
    samples.after5 = snap()
    steps(SETTLE_STEPS * 2 - 5)
    samples.after20 = snap()
    return { command, before, lines, ...samples }
  }

  async function probe() {
    const seek = [trial('mvdseek +30'), trial('mvdseek -20')]
    /** `mvdpause` toggles; 30 steps after it say which way it went. */
    const togglePause = () => {
      const from = snap().position_ms
      const lines = run('mvdpause')
      const positions = steps(30)
      return { lines, positions, advanceMs: positions.at(-1) - from }
    }
    const paused = togglePause()
    const resumed = togglePause()

    // Console output of `players` (forwarded to the MVD server) lists the ids `follow` takes.
    const players = run('players')
    const initial = snap()
    const candidates = [
      ...players.map((l) => /^\s*(\d+)\s/.exec(l)?.[1]).filter(Boolean),
      ...Array.from({ length: 32 }, (_, i) => String(i)),
    ]
    let follow = null
    const tried = []
    for (const id of [...new Set(candidates)]) {
      if (Number(id) === initial.pov_client) continue
      const t = trial(`follow ${id}`)
      tried.push(id)
      if (t.after20.pov_client !== initial.pov_client) {
        follow = t
        break
      }
    }
    const chase = trial('chase')
    return {
      unit: 'mvdseek takes seconds (Com_ParseTimespec: plain number = seconds, +/- relative); one demo frame = 100 ms',
      initial,
      seek,
      pause: { paused, resumed },
      pov: { playersLines: players, tried, follow, chase },
    }
  }

  const GL_FRAMES_CAP = 2000
  async function determinism(frames, seed) {
    const gl = canvas.getContext('webgl2')
    if (!gl) throw new Error('no WebGL2 context on the engine canvas')
    const { drawingBufferWidth: w, drawingBufferHeight: h } = gl
    const pixels = new Uint8Array(w * h * 4)
    const runs = []
    const positions = []
    const firstFrames = []
    const starts = []
    for (let r = 0; r < 2; r++) {
      run(`mvdseek ${START_SECONDS}`)
      steps(SETTLE_STEPS)
      starts.push(snap())
      engine._q2l_capture_begin(seed, 0, 0)
      const hashes = []
      const pos = []
      try {
        for (let i = 0; i < Math.min(frames, GL_FRAMES_CAP); i++) {
          step(cadenceMs(30, i))
          // Same task as the step: the drawing buffer is cleared once the page composites.
          gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
          hashes.push(toHex(await crypto.subtle.digest('SHA-256', pixels)))
          pos.push(state().position_ms)
          if (i === 0) firstFrames.push(pixels.slice())
        }
      } finally {
        engine._q2l_capture_end()
      }
      runs.push(hashes)
      positions.push(pos)
      await sleep(0)
    }
    // Where the first frames of the two runs differ: a bounding box and a count, not just a hash.
    const [fa, fb] = firstFrames
    let differing = 0
    let [x0, y0, x1, y1] = [w, h, -1, -1]
    for (let p = 0; p < w * h; p++) {
      const o = p * 4
      if (fa[o] === fb[o] && fa[o + 1] === fb[o + 1] && fa[o + 2] === fb[o + 2]) continue
      differing++
      const x = p % w
      const y = Math.floor(p / w)
      x0 = Math.min(x0, x)
      x1 = Math.max(x1, x)
      y0 = Math.min(y0, y)
      y1 = Math.max(y1, y)
    }
    const firstFrameDiff = {
      differingPixels: differing,
      totalPixels: w * h,
      bbox: differing ? [x0, y0, x1, y1] : null,
    }
    return { demo: demoName, frames, seed, size: [w, h], starts, runs, positions, firstFrameDiff }
  }
  return { probe, determinism }
}

async function main() {
  const [files, config, layout] = await Promise.all([
    loadData(),
    fetch('data/config.json').then((r) => r.json()),
    fetch('data/q2l_state_layout.json').then((r) => r.json()),
  ])
  const demo = files.find((f) => f.vpath.startsWith('baseq2/demos/'))
  const demoName = demo.vpath.slice('baseq2/demos/'.length)

  moduleOptions.arguments = [
    ...['+set', 'basedir', '/q2', '+set', 'homedir', '/q2home', '+set', 's_enable', '0'],
    ...['+set', 'cl_autopause', '0', '+set', 'scr_showpause', '0'],
    ...['+set', 'q2l_net_server', config.netServer ? '1' : '0'],
  ]
  moduleOptions.preRun = [
    (module) => {
      for (const dir of ['/q2', '/q2/baseq2', '/q2/baseq2/demos', '/q2home']) module.FS.mkdir(dir)
      for (const { vpath, bytes } of files) module.FS.writeFile(`/q2/${vpath}`, bytes)
    },
  ]

  const { default: createEngine } = await import('./engine/q2pro.js')
  const engine = await createEngine(moduleOptions)
  // INVOKE_RUN=0: the host starts the engine and owns the frame loop.
  engine.callMain(moduleOptions.arguments)
  // The measuring modes step the engine themselves; the real-time loop would interleave frames.
  let looping = true
  const drive = (ts) => {
    if (!looping) return
    engine._q2l_frame(Math.floor(ts))
    requestAnimationFrame(drive)
  }
  requestAnimationFrame(drive)

  const q2l = { engine, console: consoleRunner(engine), state: stateReader(engine, layout) }
  q2l.stopLoop = () => {
    looping = false
  }
  Object.assign(q2l, measurements(q2l, canvas, demoName))
  window.q2l = q2l
  window.q2l.console(`demo "${demoName}"`)
  report({ type: 'engineStart', mode: config.mode, demo: demoName })
}

main().catch(reportEngineError)
