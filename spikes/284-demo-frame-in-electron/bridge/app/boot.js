// Bridge page: boots the engine on the test demo, drives q2l_frame itself and runs the bridge checks
// against the real wasm, reporting each as a boolean plus the observed values. Screenshots are taken
// by main (the page cannot read a WebGL canvas back), so the page asks and waits. (story 294)

const spike = window.spike

Object.assign(document.documentElement.style, { margin: '0', height: '100%', overflow: 'hidden' })
Object.assign(document.body.style, { margin: '0', height: '100%', background: '#000' })
const canvas = document.getElementById('q2l-engine-canvas')
Object.assign(canvas.style, { display: 'block', width: '100vw', height: '100vh' })

window.addEventListener('securitypolicyviolation', (e) => {
  spike.report({
    type: 'csp',
    violation: { directive: e.effectiveDirective, blockedURI: e.blockedURI, sample: e.sample },
  })
})

let engineError = null
function reportEngineError(error) {
  if (engineError) return
  engineError = {
    name: error && error.name ? String(error.name) : 'Error',
    message: error && error.message ? String(error.message) : String(error),
  }
  spike.report({ type: 'engineError', error: engineError })
}
window.addEventListener('error', (e) => reportEngineError(e.error ?? e.message))
window.addEventListener('unhandledrejection', (e) => reportEngineError(e.reason))

const lines = []
const onLine = (text) => {
  lines.push(String(text))
  spike.report({ type: 'log', text: String(text) })
}

const captureWaiters = new Map()
window.__captured = (label) => {
  captureWaiters.get(label)?.()
  captureWaiters.delete(label)
}
function capture(label) {
  return new Promise((resolve) => {
    captureWaiters.set(label, resolve)
    spike.report({ type: 'capture', label })
  })
}

let engine = null
let layout = null

function readState() {
  // The wasm memory can grow, which replaces its buffer; never keep a view across calls.
  const buffer = engine.HEAPU8.buffer
  const view = new DataView(buffer)
  const base = engine._q2l_state()
  const out = {}
  for (const [name, { offset, type, count }] of Object.entries(layout.fields)) {
    const at = base + offset
    const read = (i) => {
      switch (type) {
        case 'u32':
          return view.getUint32(at + i * 4, true)
        case 'i32':
          return view.getInt32(at + i * 4, true)
        case 'f32':
          return view.getFloat32(at + i * 4, true)
        case 'i16':
          return view.getInt16(at + i * 2, true)
        default:
          throw new Error(`unknown field type ${type}`)
      }
    }
    if (type === 'char') {
      const bytes = new Uint8Array(buffer, at, count)
      const end = bytes.indexOf(0)
      out[name] = new TextDecoder().decode(bytes.subarray(0, end < 0 ? count : end))
    } else if (count === 1) out[name] = read(0)
    else out[name] = Array.from({ length: count }, (_, i) => read(i))
  }
  return out
}

// Strictly increasing integer milliseconds: q2l_frame takes an absolute clock.
let lastMs = 0
function frame() {
  return new Promise((resolve) =>
    requestAnimationFrame((ts) => {
      lastMs = Math.max(lastMs + 1, Math.floor(ts))
      engine._q2l_frame(lastMs)
      resolve(readState())
    }),
  )
}
async function frames(n) {
  let s = null
  for (let i = 0; i < n; i++) s = await frame()
  return s
}
/** Runs frames until `pred(state)` holds or `ms` real time passes; returns that state or null. */
async function until(pred, ms) {
  const end = performance.now() + ms
  for (;;) {
    const s = await frame()
    if (pred(s)) return s
    if (performance.now() > end) return null
  }
}
const ccall = (name, args) =>
  engine.ccall(
    name,
    null,
    args.map((a) => (typeof a === 'string' ? 'string' : 'number')),
    args,
  )
const near = (value, target, tol) => Math.abs(value - target) <= tol

/** After a seek call: frames until seeking was seen at 1 and is back at 0. */
async function settleSeek() {
  let sawSeeking = false
  for (let i = 0; i < 120; i++) {
    const s = await frame()
    if (s.seeking === 1) sawSeeking = true
    else if (sawSeeking) return { sawSeeking, settled: true, state: s }
  }
  return { sawSeeking, settled: false, state: readState() }
}

// A demo whose first message block is intact and whose second block's payload is all 0xFF.
function brokenDemo(bytes) {
  const out = bytes.slice()
  const view = new DataView(out.buffer)
  const first = view.getInt32(0, true)
  const secondAt = 4 + first
  const second = view.getInt32(secondAt, true)
  if (first <= 0 || second <= 0) throw new Error('demo has fewer than two message blocks')
  out.fill(0xff, secondAt + 4, secondAt + 4 + second)
  return out
}

const checks = {}
async function check(name, fn) {
  try {
    checks[name] = await fn()
  } catch (error) {
    checks[name] = { pass: false, error: String(error && error.stack ? error.stack : error) }
  }
}

async function runChecks(demoName, demoBytes) {
  await check('ac3', async () => {
    const seqs = []
    for (let i = 0; i < 60; i++) seqs.push((await frame()).frame_seq)
    const deltas = seqs.slice(1).map((v, i) => v - seqs[i])
    return { pass: deltas.every((d) => d === 1), first: seqs[0], last: seqs.at(-1) }
  })

  await check('ac4', async () => {
    const s = await until((x) => x.demo_state === 2 && x.position_ms > 0, 15000)
    if (!s) return { pass: false, state: readState() }
    const pass =
      s.position_ms > 0 &&
      s.frames_read > 0 &&
      (s.paused === 0 || s.paused === 1) &&
      (s.seeking === 0 || s.seeking === 1) &&
      s.speed === 1 &&
      s.map === 'demo1' &&
      s.pov_client >= 0 &&
      s.pov_name.length > 0 &&
      s.stats[0] > 0
    return { pass, state: s }
  })

  await check('ac5', async () => {
    const deviations = []
    const end = performance.now() + 10000
    let next = 0
    while (performance.now() < end) {
      const s = await frame()
      if (performance.now() >= next && s.demo_state === 2) {
        deviations.push(Math.abs(s.position_ms / 100 - s.frames_read))
        next = performance.now() + 250
      }
    }
    const max = Math.max(...deviations)
    return {
      pass: deviations.length > 0 && max <= 1,
      samples: deviations.length,
      maxDeviation: max,
    }
  })

  await check('ac6', async () => {
    ccall('q2l_set_paused', [1])
    const first = await frame()
    const positions = []
    let pausedAlways = first.paused === 1
    for (let i = 0; i < 10; i++) {
      const s = await frame()
      positions.push(s.position_ms)
      if (s.paused !== 1) pausedAlways = false
    }
    return {
      pass: pausedAlways && positions.every((p) => p === first.position_ms),
      position: first.position_ms,
      positions,
    }
  })

  // The pass is decided by main, which owns the captures.
  await check('ac7', async () => {
    await frames(3)
    await capture('A')
    ccall('q2l_set_cvar', ['scr_showpause', '1'])
    await frame()
    await capture('B')
    ccall('q2l_set_cvar', ['scr_showpause', '0'])
    await frame()
    await capture('C')
    ccall('q2l_set_paused', [0])
    await frame()
    return { pass: false }
  })

  // Seeks run paused: a running clock would add the in-frame offset and one frame's msec to the
  // landed position, which would exceed the +-100 tolerance.
  await check('ac8', async () => {
    ccall('q2l_set_paused', [1])
    await frames(2)
    ccall('q2l_seek', [1, 20000])
    const r = await settleSeek()
    return {
      pass: r.sawSeeking && r.settled && near(r.state.position_ms, 20000, 100),
      sawSeeking: r.sawSeeking,
      position: r.state.position_ms,
    }
  })

  await check('ac9', async () => {
    ccall('q2l_seek', [0, -5000])
    const rel = await settleSeek()
    ccall('q2l_seek', [2, 50])
    const pct = await settleSeek()
    ccall('q2l_set_paused', [0])
    await frame()
    return {
      pass:
        rel.sawSeeking &&
        near(rel.state.position_ms, 15000, 100) &&
        pct.sawSeeking &&
        near(pct.state.file_progress, 0.5, 0.02),
      relativePosition: rel.state.position_ms,
      percentPosition: pct.state.position_ms,
      percentProgress: pct.state.file_progress,
    }
  })

  // Recorded, not gating.
  await check('ac13', async () => {
    ccall('q2l_set_paused', [1])
    await frames(2)
    const base = readState()
    ccall('q2l_seek', [0, 100])
    const fwd = await settleSeek()
    ccall('q2l_seek', [0, -100])
    const back = await settleSeek()
    const forwardDelta = fwd.state.frames_read - base.frames_read
    const backDelta = back.state.frames_read - fwd.state.frames_read
    return {
      pass:
        forwardDelta === 1 && backDelta === -1 && fwd.state.paused === 1 && back.state.paused === 1,
      forwardDelta,
      backDelta,
      paused: [fwd.state.paused, back.state.paused],
    }
  })

  await check('ac10', async () => {
    ccall('q2l_set_paused', [0])
    await frame()
    engine.FS.writeFile('/q2/baseq2/demos/broken.dm2', brokenDemo(demoBytes))
    const before = readState().error_seq
    ccall('q2l_play_demo', ['broken.dm2'])
    const s = await until((x) => x.error_seq > before, 10000)
    return {
      pass: s !== null && s.error.length > 0 && s.demo_state === 4,
      error: s?.error ?? null,
      demo_state: s?.demo_state ?? null,
    }
  })

  await check('ac11', async () => {
    ccall('q2l_play_demo', [demoName])
    const playing = await until((x) => x.demo_state === 2 && x.frames_read > 0, 5000)
    if (!playing) return { pass: false, state: readState() }
    const later = await until((x) => x.frames_read > playing.frames_read, 5000)
    return { pass: later !== null, frames_read: [playing.frames_read, later?.frames_read ?? null] }
  })

  await check('ac12', async () => {
    const cvarValue = async (name) => {
      const mark = lines.length
      ccall('q2l_console', [`${name}\n`])
      await frames(3)
      const re = new RegExp(`"${name}" is "([^"]*)"`)
      const hit = lines
        .slice(mark)
        .map((l) => re.exec(l))
        .filter(Boolean)
        .at(-1)
      return hit ? hit[1] : null
    }
    const fovBefore = await cvarValue('fov')
    const mark = lines.length
    ccall('q2l_set_cvar', ['fov', '10'])
    await frames(3)
    const warning = lines.slice(mark).find((l) => l.includes('not settable by the host')) ?? null
    const fovAfter = await cvarValue('fov')
    const crosshairBefore = await cvarValue('crosshair')
    const wanted = crosshairBefore === '0' ? '1' : '0'
    ccall('q2l_set_cvar', ['crosshair', wanted])
    await frames(3)
    const crosshairAfter = await cvarValue('crosshair')
    return {
      pass:
        fovBefore !== null &&
        fovAfter === fovBefore &&
        warning !== null &&
        crosshairBefore !== null &&
        crosshairAfter === wanted,
      fov: [fovBefore, fovAfter],
      warning,
      crosshair: [crosshairBefore, crosshairAfter],
    }
  })
}

async function main() {
  layout = await (await fetch('layout.json')).json()
  const { files: manifest } = await (await fetch('data/manifest.json')).json()
  const files = await Promise.all(
    manifest.map(async ({ index, vpath }) => {
      const response = await fetch(`data/${index}`)
      if (!response.ok) throw new Error(`data/${index} (${vpath}): HTTP ${response.status}`)
      return { vpath, bytes: new Uint8Array(await response.arrayBuffer()) }
    }),
  )
  const demo = files.find((f) => f.vpath.startsWith('baseq2/demos/'))
  const demoName = demo.vpath.slice('baseq2/demos/'.length)

  const args = [
    ...['+set', 'basedir', '/q2', '+set', 'homedir', '/q2home'],
    ...['+set', 'scr_showpause', '0', '+set', 'cl_autopause', '0', '+set', 'cl_demowait', '1'],
    ...['+set', 's_enable', '0', '+demo', demoName],
  ]
  const options = {
    canvas,
    print: onLine,
    printErr: onLine,
    arguments: args,
    preRun: [
      (module) => {
        for (const dir of ['/q2', '/q2/baseq2', '/q2/baseq2/demos', '/q2home']) module.FS.mkdir(dir)
        for (const { vpath, bytes } of files) module.FS.writeFile(`/q2/${vpath}`, bytes)
      },
    ],
  }
  const { default: createEngine } = await import('./engine/q2pro.js')
  engine = await createEngine(options)
  engine.callMain(args)
  await runChecks(demoName, demo.bytes)
  spike.report({ type: 'bridgeDone', checks })
}

main().catch(reportEngineError)
