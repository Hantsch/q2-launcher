// Spike page: loads the data files into MEMFS and starts the engine on a demo, reporting what main
// needs to measure through the preload bridge. (story 284)

const spike = window.spike

// No inline styles under the production CSP; CSSOM writes are not governed by style-src.
Object.assign(document.documentElement.style, { margin: '0', height: '100%', overflow: 'hidden' })
Object.assign(document.body.style, { margin: '0', height: '100%', background: '#000' })
const canvas = document.getElementById('q2l-engine-canvas')
Object.assign(canvas.style, { display: 'block', width: '100vw', height: '100vh' })

// Instrumentation goes in before the engine module is imported, so nothing it does is missed.
window.addEventListener('securitypolicyviolation', (e) => {
  spike.report({
    type: 'csp',
    violation: {
      directive: e.effectiveDirective,
      blockedURI: e.blockedURI,
      sample: e.sample,
      sourceFile: e.sourceFile,
    },
  })
})

// Every entry is reported on the page's own performance.now() timeline, the same one the heartbeat
// and the engine-start mark use, so main never mixes clocks.
new PerformanceObserver((list) => {
  for (const entry of list.getEntries())
    spike.report({ type: 'longtask', start: entry.startTime, duration: entry.duration })
}).observe({ type: 'longtask', buffered: true })

// Independent of the 50 ms long-task threshold: the largest gap between 5 ms timer ticks is the
// longest stretch the main thread could not run a timer. Only gaps above 10 ms are sent.
const HEARTBEAT_MS = 5
let lastBeat = performance.now()
setInterval(() => {
  const now = performance.now()
  if (now - lastBeat > 10) spike.report({ type: 'gap', start: lastBeat, gap: now - lastBeat })
  lastBeat = now
}, HEARTBEAT_MS)

// Positive control: a task known to exceed the 50 ms long-task threshold must show up as an entry.
async function longTaskControl() {
  await new Promise((resolve) => setTimeout(resolve, 0))
  const start = performance.now()
  while (performance.now() - start < 120);
  const end = performance.now()
  await new Promise((resolve) => setTimeout(resolve, 200))
  spike.report({ type: 'longTaskControl', start, end })
}

let rafCount = 0
const nativeRaf = window.requestAnimationFrame.bind(window)
window.requestAnimationFrame = (callback) =>
  nativeRaf((time) => {
    rafCount++
    callback(time)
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

// Emscripten keeps the print function it is created with; a reader taps it through this instead.
let printTap = null
const moduleOptions = {
  canvas,
  print: (text) => {
    if (printTap) printTap(text)
    spike.report({ type: 'log', text })
  },
  printErr: (text) => spike.report({ type: 'log', text }),
}

setInterval(async () => {
  const mem = await spike.memory()
  spike.report({
    type: 'tick',
    at: Date.now(),
    rafCount,
    heapBytes: moduleOptions.HEAPU8 ? moduleOptions.HEAPU8.length : null,
    mem,
  })
}, 250)

// { width, height, frames, background } when the smoke runs with --capture. (story 301)
let captureConfig = null

async function loadData() {
  const memBefore = await spike.memory()
  const started = performance.now()
  const { files: manifest, padMb, capture } = await (await fetch('data/manifest.json')).json()
  captureConfig = capture ?? null
  const files = await Promise.all(
    manifest.map(async ({ index, vpath }) => {
      const response = await fetch(`data/${index}`)
      if (!response.ok) throw new Error(`data/${index} (${vpath}): HTTP ${response.status}`)
      return { vpath, bytes: new Uint8Array(await response.arrayBuffer()) }
    }),
  )
  const dataLoadMs = Math.round(performance.now() - started)
  const dataBytes = files.reduce((sum, f) => sum + f.bytes.length, 0)
  // Zero-filled stand-in for retail data the machine does not have; generated here, never fetched,
  // and named so the engine does not mount it as a pak.
  const padBytes = padMb * 1024 * 1024
  if (padBytes > 0) files.push({ vpath: 'baseq2/pad.bin', bytes: new Uint8Array(padBytes) })
  spike.report({ type: 'dataLoaded', memBefore, dataLoadMs, dataBytes, padBytes })
  return files
}

async function main() {
  const files = await loadData()
  if (captureConfig) applyCaptureStyle()
  const demo = files.find((f) => f.vpath.startsWith('baseq2/demos/'))
  const demoName = demo.vpath.slice('baseq2/demos/'.length)

  moduleOptions.arguments = [
    ...['+set', 'basedir', '/q2', '+set', 'homedir', '/q2home'],
    ...(captureConfig?.dumpWav
      ? ['+set', 's_enable', '1', '+set', 's_driver', 'web', '+set', 's_khz', '48']
      : ['+set', 's_enable', '0']),
    ...['+set', 'cl_autopause', '0', '+set', 'scr_showpause', '0'],
    ...['+set', 'cl_demowait', '1', '+demo', demoName],
  ]
  moduleOptions.preRun = [
    (module) => {
      const fs = module.FS
      for (const dir of ['/q2', '/q2/baseq2', '/q2/baseq2/demos', '/q2home']) fs.mkdir(dir)
      const writeStart = performance.now()
      for (const { vpath, bytes } of files) fs.writeFile(`/q2/${vpath}`, bytes)
      spike.report({ type: 'fsWrite', ms: performance.now() - writeStart })
    },
  ]

  await longTaskControl()
  const importStart = performance.now()
  spike.report({ type: 'engineStart', at: Date.now(), perf: importStart })
  const { default: createEngine } = await import('./engine/q2pro.js')
  const callStart = performance.now()
  const pending = createEngine(moduleOptions)
  const callMs = performance.now() - callStart
  const engine = await pending
  // INVOKE_RUN=0: the host starts the engine.
  engine.callMain(moduleOptions.arguments)
  // The engine has no loop of its own: the host drives one frame per animation frame.
  let driving = true
  const drive = (ts) => {
    if (!driving) return
    engine._q2l_frame(Math.floor(ts))
    requestAnimationFrame(drive)
  }
  requestAnimationFrame(drive)
  if (captureConfig)
    installCapture(engine, {
      pause: () => (driving = false),
      resume: () => {
        driving = true
        requestAnimationFrame(drive)
      },
    })
  spike.report({
    type: 'factory',
    importMs: callStart - importStart,
    callMs,
    resolveMs: performance.now() - callStart,
  })
}

// Capture mode: the canvas is previewed in an 800x600 CSS box with object-fit: contain over a
// page background no picture uses, so main can check the letterbox in a screenshot.
function applyCaptureStyle() {
  const { r, g, b } = captureConfig.background
  document.body.style.background = `rgb(${r}, ${g}, ${b})`
  Object.assign(canvas.style, { width: '800px', height: '600px', objectFit: 'contain' })
}

// The web driver's ring (RING_FRAMES in engine/patches/0008-*): a take never returns more.
const RING_FRAMES = 0x8000

// Takes everything a step painted. HEAP16 is re-read per take: a heap growth detaches the old view.
function takeAudio(engine, audio) {
  for (;;) {
    const got = engine._q2l_audio_take(audio.scratch, RING_FRAMES)
    const start = audio.scratch / 2
    audio.chunks.push(engine.HEAP16.slice(start, start + got * 2))
    if (got < RING_FRAMES) return
  }
}

// Main calls these through executeJavaScript after the first picture; each returns its failures.
function installCapture(engine, loop) {
  const { width: W, height: H, frames } = captureConfig
  const run = (text) => engine.ccall('q2l_console', null, ['string'], [text])
  // The cvar's printout arrives through print; the trailing echo flushes its line.
  const readScale = () => {
    const lines = []
    printTap = (text) => lines.push(text)
    try {
      run('scr_scale')
      run('echo')
    } finally {
      printTap = null
    }
    const match = /"scr_scale" is "([^"]*)"/.exec(lines.join('\n'))
    return match ? match[1] : null
  }
  let scaleBefore = null
  let bufferBefore = null

  window.spikeCaptureBegin = () => {
    const failures = []
    loop.pause()
    scaleBefore = readScale()
    bufferBefore = { width: canvas.width, height: canvas.height }
    engine._q2l_capture_begin(1, W, H)

    if (canvas.width !== W || canvas.height !== H)
      failures.push(`buffer ${canvas.width}x${canvas.height}, expected ${W}x${H}`)
    const size = engine._q2l_render_size()
    const [rw, rh] = [size >>> 16, size & 0xffff]
    if (rw !== W || rh !== H) failures.push(`engine ${rw}x${rh}, expected ${W}x${H}`)
    const rect = canvas.getBoundingClientRect()
    if (rect.width !== 800 || rect.height !== 600)
      failures.push(`CSS ${rect.width}x${rect.height}, expected 800x600`)
    const scale = readScale()
    const expected = Math.max(1, H / 480)
    if (scale === null || Math.abs(Number(scale) - expected) > 1e-3)
      failures.push(`scr_scale ${scale}, expected ${expected}`)

    const pictures = []
    const audio = captureConfig.dumpWav
      ? { chunks: [], ms: 0, scratch: engine._malloc(RING_FRAMES * 4) }
      : null
    for (let i = 0; i < frames; i++) {
      const ms = audio ? Math.round(((i + 1) * 1000) / 60) - Math.round((i * 1000) / 60) : 17
      engine._q2l_step(ms)
      if (audio) {
        audio.ms += ms
        takeAudio(engine, audio)
      }
      // Same task as the step: the WebGL drawing buffer is not preserved past it.
      pictures.push(canvas.toDataURL('image/png'))
    }
    const rectOut = { x: Math.round(rect.x), y: Math.round(rect.y) }
    if (!audio) return { failures, frames: pictures, rect: rectOut }
    engine._free(audio.scratch)
    const pcm = new Int16Array(audio.chunks.reduce((n, c) => n + c.length, 0))
    let at = 0
    for (const chunk of audio.chunks) {
      pcm.set(chunk, at)
      at += chunk.length
    }
    return { failures, frames: pictures, rect: rectOut, audio: pcm, audioMs: audio.ms }
  }

  window.spikeCaptureEnd = () => {
    const failures = []
    engine._q2l_capture_end()
    const scale = readScale()
    if (scale !== scaleBefore)
      failures.push(`scr_scale restored to ${scale}, expected ${scaleBefore}`)
    // Outside a capture the host owns the buffer: it restores the size and resumes the loop.
    canvas.width = bufferBefore.width
    canvas.height = bufferBefore.height
    engine._q2l_resize()
    loop.resume()
    return { failures }
  }
}

main().catch(reportEngineError)
