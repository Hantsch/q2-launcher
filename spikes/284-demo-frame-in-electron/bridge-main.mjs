// Spike Electron main for `engine:smoke -- --bridge`: serves bridge/app/ plus the engine and data
// under the production CSP, takes the screenshots the page asks for, checks the wasm's exports and
// writes results/bridge.json. Always quits. (story 294)

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { env, startEngineWindow } from '../lib/engine-window.mjs'

const SPIKE_DIR = dirname(fileURLToPath(import.meta.url))
const RESULTS_DIR = join(SPIKE_DIR, 'results')
const REPO_ROOT = join(SPIKE_DIR, '..', '..')
const HARD_TIMEOUT_MS = 120_000

const REQUIRED_EXPORTS = [
  'q2l_init',
  'q2l_frame',
  'q2l_console',
  'q2l_play_demo',
  'q2l_set_paused',
  'q2l_seek',
  'q2l_set_speed',
  'q2l_set_volume',
  'q2l_set_cvar',
  'q2l_state',
]
// Same per-pixel rule as main.mjs: summed |dR|+|dG|+|dB| above this counts as changed.
const CHANGED_THRESHOLD = 24
const MIN_PAUSE_CHANGE = 0.005
const MAX_RESTORE_CHANGE = 0.001

const layout = readFileSync(join(REPO_ROOT, 'engine', 'q2l_state_layout.json'), 'utf8')

let engineError = null
let cspViolations = 0
const cspSamples = []
const captures = new Map()
let finished = false

function changedShare(a, b) {
  if (a.length !== b.length) return 1
  let changed = 0
  for (let i = 0; i < a.length; i += 4) {
    if (
      Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) >
      CHANGED_THRESHOLD
    )
      changed++
  }
  return changed / (a.length / 4)
}

function ac1() {
  const wasm = readFileSync(join(env.engineDir, 'q2pro.wasm'))
  const names = WebAssembly.Module.exports(new WebAssembly.Module(wasm))
    .map((e) => e.name.replace(/^_/, ''))
    .filter((name) => name.startsWith('q2l_'))
  const missing = REQUIRED_EXPORTS.filter((name) => !names.includes(name))
  return { pass: names.length >= 10 && missing.length === 0, exports: names, missing }
}

async function capture(label) {
  const image = await engineWindow.getWindow().webContents.capturePage()
  captures.set(label, image.toBitmap())
  await engineWindow
    .getWindow()
    .webContents.executeJavaScript(`window.__captured(${JSON.stringify(label)})`)
}

function onReport(msg) {
  switch (msg.type) {
    case 'csp':
      cspViolations += 1
      if (cspSamples.length < 5) cspSamples.push(msg.violation)
      console.error(`[csp] ${JSON.stringify(msg.violation)}`)
      break
    case 'engineError':
      engineError = msg.error
      console.error(`[engine error] ${msg.error.name}: ${msg.error.message}`)
      void finish()
      break
    case 'log':
      console.log(`[engine] ${msg.text}`)
      break
    case 'capture':
      void capture(msg.label).catch((error) => {
        console.error(`capture ${msg.label} failed: ${error.message}`)
        void finish(`capture ${msg.label} failed`)
      })
      break
    case 'bridgeDone':
      void finish(undefined, msg.checks)
      break
  }
}

async function finish(extraFailure, pageChecks = {}) {
  if (finished) return
  finished = true
  const failures = []
  if (extraFailure) failures.push(extraFailure)
  const checks = { ...pageChecks }
  try {
    checks.ac1 = ac1()
    const [a, b, c] = ['A', 'B', 'C'].map((label) => captures.get(label))
    if (a && b && c && checks.ac7) {
      const pauseChange = changedShare(a, b)
      const restoreChange = changedShare(a, c)
      checks.ac7 = {
        ...checks.ac7,
        pass:
          !checks.ac7.error &&
          pauseChange >= MIN_PAUSE_CHANGE &&
          restoreChange <= MAX_RESTORE_CHANGE,
        pauseChange,
        restoreChange,
      }
    }
    const gating = ['ac1', 'ac3', 'ac4', 'ac5', 'ac6', 'ac7', 'ac8', 'ac9', 'ac10', 'ac11', 'ac12']
    for (const name of gating) {
      if (!checks[name]?.pass) failures.push(`${name} failed: ${JSON.stringify(checks[name])}`)
    }
    if (engineError) failures.push(`engine error: ${engineError.name}: ${engineError.message}`)
    if (cspViolations > 0)
      failures.push(`${cspViolations} CSP violation(s), first: ${JSON.stringify(cspSamples[0])}`)
    mkdirSync(RESULTS_DIR, { recursive: true })
    const report = {
      ...checks,
      cspViolations,
      cspViolationSamples: cspSamples,
      engineError,
      failures,
    }
    writeFileSync(join(RESULTS_DIR, 'bridge.json'), `${JSON.stringify(report, null, 2)}\n`)
    console.log('engine:smoke: wrote bridge.json')
  } catch (error) {
    failures.push(`could not write results: ${error.stack ?? error}`)
  }
  for (const f of failures) console.error(`engine:smoke FAILED: ${f}`)
  if (failures.length === 0) console.log('engine:smoke: bridge OK')
  engineWindow.exit(failures.length > 0 ? 1 : 0)
}

const engineWindow = startEngineWindow({
  spikeDir: join(SPIKE_DIR, 'bridge'),
  hardTimeoutMs: HARD_TIMEOUT_MS,
  onHardTimeout: () => void finish(`hard timeout after ${HARD_TIMEOUT_MS / 1000} s`),
  onReport,
  onGone: (reason) => void finish(`renderer gone: ${reason}`),
  jsonRoutes: { '/layout.json': layout },
  window: { width: 1024, height: 768, focusable: false },
})
