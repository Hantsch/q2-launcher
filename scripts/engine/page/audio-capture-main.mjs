// Electron main for the `audio-capture` case of `npm run test:engine`: serves
// scripts/engine/page/audio-capture.js through the engine spikes' window, prints its summary and
// exits 1 on any frame-count mismatch. Started by scripts/engine/test-engine.mjs. (story 305)

import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { startEngineWindow } from '../../../spikes/lib/engine-window.mjs'
import { REPO_ROOT } from '../data.mjs'
import { GOLDEN_SETUP } from '../golden.mjs'

const PAGE_DIR = dirname(fileURLToPath(import.meta.url))
const DEMO = process.env.Q2L_AUDIO_DEMO
const LIMITER = process.env.Q2L_AUDIO_LIMITER
const HARD_TIMEOUT_MS = 300_000

if (!DEMO || !LIMITER || !/^[\w-]+(\.mvd2)?$/.test(DEMO)) {
  console.error('test:engine: start it through scripts/engine/test-engine.mjs')
  process.exit(2)
}

const layout = JSON.parse(readFileSync(join(REPO_ROOT, 'engine', 'q2l_state_layout.json'), 'utf8'))
const CONFIG = JSON.stringify({
  demo: DEMO,
  demoStateOffset: layout.fields.demo_state.offset,
  positionMsOffset: layout.fields.position_ms.offset,
  canvasWidth: GOLDEN_SETUP.width,
  canvasHeight: GOLDEN_SETUP.height,
  seed: GOLDEN_SETUP.seed,
})

let finished = false
function finish(code, lines = []) {
  if (finished) return
  finished = true
  for (const line of lines) console.error(`test:engine: ${line}`)
  engineWindow.exit(code)
}

function onReport(msg) {
  switch (msg.type) {
    case 'csp':
      finish(1, [`audio-capture: CSP violation: ${msg.directive} ${msg.blockedURI}`])
      break
    case 'log':
      console.log(`[engine] ${msg.text}`)
      break
    case 'error':
      finish(1, [`audio-capture: page error: ${msg.message}`])
      break
    case 'done': {
      const { failures, summary } = msg.result
      console.log(`test:engine: ${summary}`)
      finish(
        failures.length === 0 ? 0 : 1,
        failures.map((f) => `audio-capture: ${f}`),
      )
      break
    }
  }
}

const js = 'text/javascript; charset=utf-8'
const page = { path: join(PAGE_DIR, 'audio-capture.html'), type: 'text/html; charset=utf-8' }
const engineWindow = startEngineWindow({
  spikeDir: PAGE_DIR,
  hardTimeoutMs: HARD_TIMEOUT_MS,
  onHardTimeout: () => finish(1, [`audio-capture: hard timeout after ${HARD_TIMEOUT_MS / 1000} s`]),
  onReport,
  onGone: (reason) => finish(1, [`audio-capture: renderer gone: ${reason}`]),
  switches: [['use-angle', 'swiftshader'], ['enable-unsafe-swiftshader']],
  extraFiles: {
    '/': page,
    '/index.html': page,
    '/boot.js': { path: join(PAGE_DIR, 'audio-capture.js'), type: js },
    '/audio-limiter.js': { path: LIMITER, type: js },
    '/engine-page.js': { path: join(PAGE_DIR, 'engine-page.js'), type: js },
  },
  jsonRoutes: { '/config.json': CONFIG },
  // Focused like the golden run: the warm-up needs the engine to render at full rate.
  window: { width: GOLDEN_SETUP.width, height: GOLDEN_SETUP.height, focusable: true, focus: true },
})
