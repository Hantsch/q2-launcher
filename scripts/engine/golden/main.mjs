// Electron main for `npm run test:engine`: serves the golden page through the engine spikes'
// window on SwiftShader, writes the raw frames the page sends to .engine-test/<demo>/raw/ and the
// hashes of both runs to .engine-test/<demo>/run.json. Judging is scripts/engine/test-engine.mjs's
// job. Started by that launcher. (story 304)

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { startEngineWindow } from '../../../spikes/lib/engine-window.mjs'
import { REPO_ROOT } from '../data.mjs'
import { GOLDEN_SETUP, HASH_EVERY, parseSendFrom } from '../golden.mjs'

const GOLDEN_DIR = dirname(fileURLToPath(import.meta.url))
const ENGINE_DIR = dirname(GOLDEN_DIR)
const DEMO = process.env.Q2L_GOLDEN_DEMO
const GOLDEN_FILE = process.env.Q2L_GOLDEN_FILE
const BREAK_FRAME = process.env.Q2L_GOLDEN_BREAK_FRAME
  ? Number(process.env.Q2L_GOLDEN_BREAK_FRAME)
  : null
const UPDATE = process.env.Q2L_GOLDEN_UPDATE === '1'
// The export-options case plays with the HUD off and compares whole frames, so it keeps every one.
const HUD_OFF = process.env.Q2L_GOLDEN_HUD_OFF === '1'
const SEND_ALL = process.env.Q2L_GOLDEN_SEND_ALL === '1'
// A directory under .engine-test/ other than the demo's own, so one demo can be played two ways.
const OUT_NAME = process.env.Q2L_GOLDEN_OUT ?? DEMO
const HARD_TIMEOUT_MS = 600_000
const FRAME_BYTES = GOLDEN_SETUP.width * GOLDEN_SETUP.height * 4

if (!DEMO || !/^[\w-]+$/.test(DEMO) || !GOLDEN_FILE) {
  console.error('test:engine: start it through scripts/engine/test-engine.mjs')
  process.exit(2)
}

if (!/^[\w-]+$/.test(OUT_NAME)) {
  console.error('test:engine: start it through scripts/engine/test-engine.mjs')
  process.exit(2)
}
const OUT_DIR = join(REPO_ROOT, '.engine-test', OUT_NAME)
const RAW_DIR = join(OUT_DIR, 'raw')
const layout = JSON.parse(readFileSync(join(REPO_ROOT, 'engine', 'q2l_state_layout.json'), 'utf8'))
const golden = existsSync(GOLDEN_FILE) ? JSON.parse(readFileSync(GOLDEN_FILE, 'utf8')) : null

// The page config; `demo` is the name the engine's `demo` command gets (an MVD2 needs its extension).
const CONFIG = JSON.stringify({
  demo: process.env.Q2L_GOLDEN_PLAY ?? DEMO,
  extraArgs: JSON.parse(process.env.Q2L_GOLDEN_ARGS || '[]'),
  disconnectBeforeReplay: process.env.Q2L_GOLDEN_MVD === '1',
  demoStateOffset: layout.fields.demo_state.offset,
  canvasWidth: GOLDEN_SETUP.width,
  canvasHeight: GOLDEN_SETUP.height,
  fps: GOLDEN_SETUP.fps,
  seed: GOLDEN_SETUP.seed,
  hashEvery: HASH_EVERY,
  maxSteps: Number(process.env.Q2L_GOLDEN_MAX_STEPS || 3600),
  // A step cap given by the case is where it stops looking, not a hang.
  capIsEnd: Boolean(process.env.Q2L_GOLDEN_MAX_STEPS),
  povName: process.env.Q2L_GOLDEN_POV_NAME || null,
  povNameOffset: layout.fields.pov_name.offset,
  povNameCount: layout.fields.pov_name.count,
  breakFrame: BREAK_FRAME,
  update: UPDATE,
  hudOff: HUD_OFF,
  crosshair: JSON.parse(process.env.Q2L_GOLDEN_CROSSHAIR || 'null'),
  sendAll: SEND_ALL,
  sendFrom: parseSendFrom(process.env.Q2L_GOLDEN_SEND_FROM),
  goldenFrames: golden?.frames ?? null,
})

const raw = { 1: [], 2: [] }
let finished = false

function finish(code, lines = []) {
  if (finished) return
  finished = true
  for (const line of lines) console.error(`test:engine: ${DEMO}: ${line}`)
  engineWindow.exit(code)
}

// The frame number names a file: only a sampled frame index and a whole picture are accepted.
function onFrame({ run, frame, pixels }) {
  if (run !== 1 && run !== 2) throw new Error(`frame message for run ${run}`)
  if (!Number.isInteger(frame) || frame <= 0 || frame % HASH_EVERY !== 0)
    throw new Error(`frame message for frame ${frame}`)
  if (!(pixels instanceof Uint8Array) || pixels.length !== FRAME_BYTES)
    throw new Error(`frame ${frame}: ${pixels?.length} bytes, expected ${FRAME_BYTES}`)
  mkdirSync(RAW_DIR, { recursive: true })
  writeFileSync(join(RAW_DIR, `run${run}-${frame}.rgba`), pixels)
  raw[run].push(frame)
}

function onDone({ glRenderer, width, height, runs }) {
  mkdirSync(OUT_DIR, { recursive: true })
  const run = { glRenderer, width, height, runs, raw }
  writeFileSync(join(OUT_DIR, 'run.json'), `${JSON.stringify(run, null, 2)}\n`)
  console.log(
    `test:engine: ${DEMO}: ${runs[0].length} + ${runs[1].length} frames hashed on ${glRenderer}`,
  )
  finish(0)
}

function onReport(msg) {
  switch (msg.type) {
    case 'csp':
      finish(1, [`CSP violation: ${msg.directive} ${msg.blockedURI}`])
      break
    case 'log':
      console.log(`[engine] ${msg.text}`)
      break
    case 'error':
      finish(1, [`page error: ${msg.message}`])
      break
    case 'frame':
    case 'done':
      try {
        if (msg.type === 'frame') onFrame(msg)
        else onDone(msg.result)
      } catch (error) {
        finish(1, [`could not store the run: ${error.stack ?? error}`])
      }
      break
  }
}

const js = 'text/javascript; charset=utf-8'
const page = { path: join(GOLDEN_DIR, 'index.html'), type: 'text/html; charset=utf-8' }
const engineWindow = startEngineWindow({
  spikeDir: GOLDEN_DIR,
  hardTimeoutMs: HARD_TIMEOUT_MS,
  onHardTimeout: () => finish(1, [`hard timeout after ${HARD_TIMEOUT_MS / 1000} s`]),
  onReport,
  onGone: (reason) => finish(1, [`renderer gone: ${reason}`]),
  switches: [['use-angle', 'swiftshader'], ['enable-unsafe-swiftshader']],
  // The page is not laid out as a spike's app/ directory; these replace the fixed entries.
  extraFiles: {
    '/': page,
    '/index.html': page,
    '/boot.js': { path: join(GOLDEN_DIR, 'page.js'), type: js },
    '/engine-page.js': { path: join(ENGINE_DIR, 'page', 'engine-page.js'), type: js },
    // The page checks the renderer with the same function the Node side is tested with.
    '/golden.js': { path: join(ENGINE_DIR, 'golden.mjs'), type: js },
  },
  jsonRoutes: { '/config.json': CONFIG },
  // Focused: the engine only treats itself as active, and renders at full rate, with focus.
  window: { width: GOLDEN_SETUP.width, height: GOLDEN_SETUP.height, focusable: true, focus: true },
})
