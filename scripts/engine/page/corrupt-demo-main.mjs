// Electron main for the `corrupt-demo` case of `npm run test:engine`: serves
// scripts/engine/page/corrupt-demo.js through the engine spikes' window and writes the engine's
// error text to .engine-test/corrupt-demo/error.json. Started by scripts/engine/test-engine.mjs. (story 312)

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { startEngineWindow } from '../../../spikes/lib/engine-window.mjs'
import { REPO_ROOT } from '../data.mjs'
import { GOLDEN_SETUP } from '../golden.mjs'

const PAGE_DIR = dirname(fileURLToPath(import.meta.url))
const DEMO = process.env.Q2L_CORRUPT_DEMO
const HARD_TIMEOUT_MS = 300_000

if (!DEMO || !/^[\w-]+$/.test(DEMO)) {
  console.error('test:engine: start it through scripts/engine/test-engine.mjs')
  process.exit(2)
}

const layout = JSON.parse(readFileSync(join(REPO_ROOT, 'engine', 'q2l_state_layout.json'), 'utf8'))
const CONFIG = JSON.stringify({
  demo: DEMO,
  demoStateOffset: layout.fields.demo_state.offset,
  canvasWidth: GOLDEN_SETUP.width,
  canvasHeight: GOLDEN_SETUP.height,
  seed: GOLDEN_SETUP.seed,
  errorSeqOffset: layout.fields.error_seq.offset,
  errorOffset: layout.fields.error.offset,
  errorSize: layout.fields.error.count,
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
      finish(1, [`corrupt-demo: CSP violation: ${msg.directive} ${msg.blockedURI}`])
      break
    case 'log':
      console.log(`[engine] ${msg.text}`)
      break
    case 'error':
      finish(1, [`corrupt-demo: page error: ${msg.message}`])
      break
    case 'done': {
      const dir = join(REPO_ROOT, '.engine-test', 'corrupt-demo')
      mkdirSync(dir, { recursive: true })
      writeFileSync(join(dir, 'error.json'), JSON.stringify(msg.result))
      finish(0)
      break
    }
  }
}

const js = 'text/javascript; charset=utf-8'
const page = { path: join(PAGE_DIR, 'corrupt-demo.html'), type: 'text/html; charset=utf-8' }
const engineWindow = startEngineWindow({
  spikeDir: PAGE_DIR,
  hardTimeoutMs: HARD_TIMEOUT_MS,
  onHardTimeout: () => finish(1, [`corrupt-demo: hard timeout after ${HARD_TIMEOUT_MS / 1000} s`]),
  onReport,
  onGone: (reason) => finish(1, [`corrupt-demo: renderer gone: ${reason}`]),
  switches: [['use-angle', 'swiftshader'], ['enable-unsafe-swiftshader']],
  extraFiles: {
    '/': page,
    '/index.html': page,
    '/boot.js': { path: join(PAGE_DIR, 'corrupt-demo.js'), type: js },
    '/engine-page.js': { path: join(PAGE_DIR, 'engine-page.js'), type: js },
  },
  jsonRoutes: { '/config.json': CONFIG },
  // Focused like the golden run: the warm-up needs the engine to render at full rate.
  window: { width: GOLDEN_SETUP.width, height: GOLDEN_SETUP.height, focusable: true, focus: true },
})
