// Spike Electron main: serves app/, the spike's engine build and the data files through the shared
// engine window, waits until q2l_state reports the MVD2 demo playing, plays on and writes
// results/frame.png, results/metrics.json and results/console.log. Always quits. (story 311)

import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { env, startEngineWindow } from '../lib/engine-window.mjs'

const SPIKE_DIR = dirname(fileURLToPath(import.meta.url))
const RESULTS_DIR = join(SPIKE_DIR, 'results')
const LAYOUT_FILE = join(SPIKE_DIR, '..', '..', 'engine', 'q2l_state_layout.json')
const SECONDS = Number(process.env.Q2L_SPIKE_SECONDS ?? '8')
const MODE = process.env.Q2L_SPIKE_MODE ?? 'play'
const FRAMES = Number(process.env.Q2L_SPIKE_FRAMES ?? '120')
const SEED = Number(process.env.Q2L_SPIKE_SEED ?? '1')
const NET_SERVER = process.env.Q2L_SPIKE_NET_SERVER === '1'

const HARD_TIMEOUT_MS = 60_000
const PLAYING_DEADLINE_MS = 20_000
const POLL_MS = 250
// Q2L_DEMO_* in engine/patches/0011-*, in enum order.
const DEMO_STATES = ['none', 'loading', 'playing', 'ended', 'error']
// A black or single-colour canvas has (near) zero luma spread and a handful of colours; any
// rendered Quake II view has far more of both.
const MIN_LUMA_STDDEV = 8
const MIN_DISTINCT_COLOURS = 64
// Printed by the NET_Config patch (patches/0102-*), which only SV_InitGame reaches: the line is
// the proof the local server was started, stubbed or not.
const SERVER_LINE = /^q2l: NET_Config\(NET_SERVER\)/

const consoleLines = []
const states = [] // { at, demo_state, frames_read, map } per poll
let engineStartAt = null
let engineError = null
const cspViolations = []
let firstPlaying = null
let finished = false

function onReport(msg) {
  if (msg.type === 'log') {
    consoleLines.push(msg.text)
    console.log(`[engine] ${msg.text}`)
  } else if (msg.type === 'engineStart') engineStartAt = Date.now()
  else if (msg.type === 'csp') cspViolations.push(msg)
  else if (msg.type === 'engineError') {
    engineError = msg.error
    void finish(`engine error: ${msg.error.name}: ${msg.error.message}`)
  }
}

/** Luma spread and distinct colours (5 bits per channel) of a BGRA bitmap. */
function pictureStats(bitmap) {
  const pixels = bitmap.length / 4
  const colours = new Set()
  let sum = 0
  let sumSq = 0
  for (let i = 0; i < bitmap.length; i += 4) {
    const [b, g, r] = [bitmap[i], bitmap[i + 1], bitmap[i + 2]]
    const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b
    sum += luma
    sumSq += luma * luma
    colours.add(((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3))
  }
  const mean = sum / pixels
  return {
    lumaMean: Math.round(mean * 10) / 10,
    lumaStddev: Math.round(Math.sqrt(Math.max(0, sumSq / pixels - mean * mean)) * 10) / 10,
    distinctColours: colours.size,
  }
}

const page = (js) => engineWindow.getWindow().webContents.executeJavaScript(js)
const readState = () => page('window.q2l ? window.q2l.state() : null')

let polling = false
async function poll() {
  if (polling || finished || engineStartAt === null) return
  polling = true
  try {
    const s = await readState()
    if (!s) return
    const name = DEMO_STATES[s.demo_state] ?? `unknown(${s.demo_state})`
    const last = states.at(-1)
    if (!last || last.demo_state !== name)
      console.log(`spike 311: demo_state ${name} (frames_read ${s.frames_read}, map ${s.map})`)
    states.push({ at: Date.now(), demo_state: name, frames_read: s.frames_read, map: s.map })
    if (name === 'playing' && !firstPlaying) {
      firstPlaying = { at: Date.now(), state: s }
      setTimeout(() => void MODES[MODE](), SECONDS * 1000)
    } else if (!firstPlaying && Date.now() - engineStartAt > PLAYING_DEADLINE_MS) {
      void finish(`demo_state never reported playing within ${PLAYING_DEADLINE_MS / 1000} s`)
    }
  } catch (error) {
    console.error(`poll failed: ${error.message}`)
  } finally {
    polling = false
  }
}

function writeResult(name, data) {
  mkdirSync(RESULTS_DIR, { recursive: true })
  writeFileSync(join(RESULTS_DIR, name), `${JSON.stringify(data, null, 2)}\n`)
}

// One handler per harness mode, run once the demo has played SECONDS; each ends in finish().
const MODES = {
  play: async () => {
    const image = await engineWindow.getWindow().webContents.capturePage()
    const picture = pictureStats(image.toBitmap())
    mkdirSync(RESULTS_DIR, { recursive: true })
    writeFileSync(join(RESULTS_DIR, 'frame.png'), image.toPNG())
    const failures = []
    if (picture.lumaStddev < MIN_LUMA_STDDEV || picture.distinctColours < MIN_DISTINCT_COLOURS)
      failures.push(`picture is uniform: ${JSON.stringify(picture)}`)
    const end = await readState()
    if (!(end.frames_read > firstPlaying.state.frames_read))
      failures.push(
        `frames_read did not advance while playing (${firstPlaying.state.frames_read} -> ${end.frames_read})`,
      )
    void finish(failures, { picture, endState: end })
  },
  // A measurement records its answer, negative or not; only a crash or timeout fails the run.
  probe: async () => {
    await page('window.q2l.stopLoop()')
    writeResult('probe.json', await page('window.q2l.probe()'))
    void finish([], { probe: 'results/probe.json' })
  },
  determinism: async () => {
    await page('window.q2l.stopLoop()')
    const m = await page(`window.q2l.determinism(${FRAMES}, ${SEED})`)
    const [a, b] = m.runs
    const equal = a.length === b.length && a.every((hash, i) => hash === b[i])
    writeResult('report.json', { ...m, equal })
    void finish([], { determinism: 'results/report.json', equal })
  },
}

/** extraFailure: a message or a list of them. */
async function finish(extraFailure, extra = {}) {
  if (finished) return
  finished = true
  const failures = [extraFailure ?? []].flat()
  try {
    mkdirSync(RESULTS_DIR, { recursive: true })
    const serverLines = consoleLines.filter((l) => SERVER_LINE.test(l))
    if (!firstPlaying && !failures.some((f) => f.includes('playing')))
      failures.push('demo_state never reported playing')
    if (serverLines.length === 0)
      failures.push('no NET_Config(NET_SERVER) line: the local MVD server was never started')
    if (cspViolations.length > 0) failures.push(`${cspViolations.length} CSP violation(s)`)
    const wasm = readFileSync(join(env.engineDir, 'q2pro.wasm'))
    const metrics = {
      mode: MODE,
      serverSockets: NET_SERVER ? 'opened' : 'stubbed',
      timeToPlayingMs: firstPlaying ? firstPlaying.at - engineStartAt : null,
      firstPlayingState: firstPlaying?.state ?? null,
      ...extra,
      serverLines,
      mvdLines: consoleLines.filter((l) => /mvd|loopback|connect/i.test(l)),
      demoStateTransitions: states.filter(
        (s, i) => i === 0 || states[i - 1].demo_state !== s.demo_state,
      ),
      engineError,
      cspViolations,
      wasmSha256: createHash('sha256').update(wasm).digest('hex'),
      wasmBytes: wasm.length,
      electronVersion: process.versions.electron,
      failures,
    }
    if (MODE === 'play')
      writeFileSync(join(RESULTS_DIR, 'metrics.json'), `${JSON.stringify(metrics, null, 2)}\n`)
    writeFileSync(join(RESULTS_DIR, 'console.log'), `${consoleLines.join('\n')}\n`)
  } catch (error) {
    failures.push(`could not write results: ${error.stack ?? error}`)
  }
  for (const f of failures) console.error(`spike 311 FAILED: ${f}`)
  if (failures.length === 0) console.log('spike 311: OK')
  engineWindow.exit(failures.length > 0 ? 1 : 0)
}

const engineWindow = startEngineWindow({
  spikeDir: SPIKE_DIR,
  hardTimeoutMs: HARD_TIMEOUT_MS,
  onHardTimeout: () => void finish(`hard timeout after ${HARD_TIMEOUT_MS / 1000} s`),
  onReport,
  onGone: (reason) => void finish(`renderer gone: ${reason}`),
  switches:
    MODE === 'determinism' ? [['use-angle', 'swiftshader'], ['enable-unsafe-swiftshader']] : [],
  jsonRoutes: {
    '/data/config.json': JSON.stringify({ mode: MODE, netServer: NET_SERVER }),
    '/data/q2l_state_layout.json': readFileSync(LAYOUT_FILE, 'utf8'),
  },
  window: { width: 1024, height: 768, focusable: false },
  onReady: () => setInterval(() => void poll(), POLL_MS),
})
