// Electron main for `npm run engine:budget`: serves the measuring page through the engine spikes'
// window, writes the page's measurement to .engine-test/budget.json (and baseline.json with
// --baseline) and decides the exit code. Started by scripts/engine/budget.mjs. (story 298)

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { app } from 'electron'
import { cpus } from 'node:os'
import { startEngineWindow } from '../../../spikes/lib/engine-window.mjs'
import { assertMeasured, buildReference, checkBudget } from '../budget-check.mjs'
import { REPO_ROOT } from '../data.mjs'

const BUDGET_DIR = dirname(fileURLToPath(import.meta.url))
const OUT_DIR = join(REPO_ROOT, '.engine-test')
const RENDERER = process.env.Q2L_BUDGET_RENDERER ?? 'swiftshader'
const MODE = process.env.Q2L_BUDGET_MODE ?? 'check'
const WASM_GZIP_BYTES = Number(process.env.Q2L_BUDGET_WASM_GZIP_BYTES)
const HARD_TIMEOUT_MS = 300_000

const layout = JSON.parse(readFileSync(join(REPO_ROOT, 'engine', 'q2l_state_layout.json'), 'utf8'))
const PARITY_LABEL = process.env.Q2L_BUDGET_PARITY_LABEL
const common = { demo: 'move-fire', demoStateOffset: layout.fields.demo_state.offset, steps: 300 }
const CONFIG = JSON.stringify(
  MODE === 'parity'
    ? {
        ...common,
        mode: 'parity',
        canvasWidth: 640,
        canvasHeight: 480,
        fps: 30,
        seed: 1,
        hashEvery: 15,
      }
    : {
        ...common,
        mode: 'measure',
        canvasWidth: 1024,
        canvasHeight: 768,
        playbackMs: 30_000,
        stepWidth: 1920,
        stepHeight: 1080,
      },
)

const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'))
const writeJson = (path, value) => writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`)

let finished = false

function finish(code, lines = []) {
  if (finished) return
  finished = true
  for (const line of lines) console.error(`engine:budget: ${line}`)
  engineWindow.exit(code)
}

function onParity(page) {
  mkdirSync(OUT_DIR, { recursive: true })
  writeJson(join(OUT_DIR, `parity-${PARITY_LABEL}.json`), page.hashes)
  console.log(`engine:budget: ${PARITY_LABEL} engine hashed ${page.hashes.length} frames`)
  finish(0)
}

// The device string of the adapter the run drew on; the GL string is the fallback when Chromium
// reports no basic GPU info.
async function gpuLabel(glRenderer) {
  const info = await app.getGPUInfo('basic')
  const device = info?.gpuDevice?.find((d) => d.active) ?? info?.gpuDevice?.[0]
  return device?.deviceString || glRenderer
}

async function onReference(measured) {
  const budgetsFile = join(REPO_ROOT, 'engine', 'budgets.json')
  const date = new Date().toISOString().slice(0, 10)
  // Throws before anything is written when the step misses 60 fps.
  const updated = buildReference(measured, readJson(budgetsFile), {
    cpu: cpus()[0].model,
    gpu: await gpuLabel(measured.glRenderer),
    date,
    origin: 'npm run engine:budget -- --renderer=gpu --reference',
  })
  writeJson(budgetsFile, updated)
  console.log(`engine:budget: wrote reference ${JSON.stringify(updated.reference)}`)
  finish(0)
}

function onMeasured(page) {
  const measured = {
    wasmGzipBytes: WASM_GZIP_BYTES,
    startupMs: page.startupMs,
    firstFrameMs: page.firstFrameMs,
    meanFrameMs: page.meanFrameMs,
    step1080pMs: page.step1080pMs,
    renderer: RENDERER,
    glRenderer: page.glRenderer,
    playback: page.playback,
    date: new Date().toISOString(),
  }
  // A broken measurement must never become the baseline or the budget.json that --pin reads.
  assertMeasured(measured)
  // A GPU reference run never replaces the budget.json that --pin reads.
  if (MODE === 'reference') {
    onReference(measured).catch((error) => finish(1, [`reference: ${error.message}`]))
    return
  }
  mkdirSync(OUT_DIR, { recursive: true })
  writeJson(join(OUT_DIR, 'budget.json'), measured)
  console.log(`engine:budget: ${JSON.stringify(measured)}`)
  if (MODE === 'baseline') {
    writeJson(join(OUT_DIR, 'baseline.json'), measured)
    console.log('engine:budget: wrote .engine-test/baseline.json')
    finish(0)
    return
  }
  const baselineFile = join(OUT_DIR, 'baseline.json')
  const baseline = existsSync(baselineFile) ? readJson(baselineFile) : null
  const problems = checkBudget(
    measured,
    baseline,
    readJson(join(REPO_ROOT, 'engine', 'budgets.json')),
  )
  if (problems.length === 0) console.log('engine:budget: within every budget')
  finish(
    problems.length > 0 ? 1 : 0,
    problems.map((p) => p.message),
  )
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
    case 'done':
      try {
        if (MODE === 'parity') onParity(msg.measured)
        else onMeasured(msg.measured)
      } catch (error) {
        finish(1, [`could not evaluate the measurement: ${error.stack ?? error}`])
      }
      break
  }
}

if (!Number.isInteger(WASM_GZIP_BYTES) || WASM_GZIP_BYTES <= 0) {
  console.error('engine:budget: start it through scripts/engine/budget.mjs')
  process.exit(1)
}

const page = { path: join(BUDGET_DIR, 'index.html'), type: 'text/html; charset=utf-8' }
const engineWindow = startEngineWindow({
  spikeDir: BUDGET_DIR,
  hardTimeoutMs: HARD_TIMEOUT_MS,
  onHardTimeout: () => finish(1, [`hard timeout after ${HARD_TIMEOUT_MS / 1000} s`]),
  onReport,
  onGone: (reason) => finish(1, [`renderer gone: ${reason}`]),
  switches:
    RENDERER === 'swiftshader' ? [['use-angle', 'swiftshader'], ['enable-unsafe-swiftshader']] : [],
  // The page is not laid out as a spike's app/ directory; these replace the fixed entries.
  extraFiles: {
    '/': page,
    '/index.html': page,
    '/boot.js': { path: join(BUDGET_DIR, 'page.js'), type: 'text/javascript; charset=utf-8' },
    '/engine-page.js': {
      path: join(BUDGET_DIR, '..', 'page', 'engine-page.js'),
      type: 'text/javascript; charset=utf-8',
    },
  },
  jsonRoutes: { '/config.json': CONFIG },
  // Focused: the engine only treats itself as active, and renders at full rate, with focus.
  window: { width: 1024, height: 768, focusable: true, focus: true },
})
