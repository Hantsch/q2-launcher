// Electron main for one tier of the `aac-tiers` case of `npm run test:engine`: serves the page and
// its bundled encoder, writes the exported MP4 to Q2L_AAC_OUT, or exits 0 with no file when the
// tier cannot run on this host. Started twice, once per tier, by scripts/engine/test-engine.mjs.
// (story 306)

import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { startEngineWindow } from '../../../spikes/lib/engine-window.mjs'
import { REPO_ROOT } from '../data.mjs'
import { GOLDEN_SETUP } from '../golden.mjs'

const PAGE_DIR = dirname(fileURLToPath(import.meta.url))
const {
  Q2L_AUDIO_DEMO: DEMO,
  Q2L_AAC_TIER: TIER,
  Q2L_AAC_OUT: OUT,
  Q2L_AAC_CODEC: CODEC,
} = process.env
const HARD_TIMEOUT_MS = 300_000

if (!DEMO || !/^[\w-]+$/.test(DEMO) || !['native', 'polyfill'].includes(TIER) || !OUT || !CODEC) {
  console.error('test:engine: start it through scripts/engine/test-engine.mjs')
  process.exit(2)
}

const layout = JSON.parse(readFileSync(join(REPO_ROOT, 'engine', 'q2l_state_layout.json'), 'utf8'))
const CONFIG = JSON.stringify({
  demo: DEMO,
  tier: TIER,
  demoStateOffset: layout.fields.demo_state.offset,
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
      finish(1, [`aac-tiers ${TIER}: CSP violation: ${msg.directive} ${msg.blockedURI}`])
      break
    case 'log':
      console.log(`[engine] ${msg.text}`)
      break
    case 'error':
      finish(1, [`aac-tiers ${TIER}: page error: ${msg.message}`])
      break
    case 'skip':
      console.log(`test:engine: aac-tiers ${TIER}: skipped - ${msg.reason}`)
      finish(0)
      break
    case 'file':
      writeFileSync(OUT, Buffer.from(msg.base64, 'base64'))
      finish(0)
      break
  }
}

const js = 'text/javascript; charset=utf-8'
const page = { path: join(PAGE_DIR, 'aac-tiers.html'), type: 'text/html; charset=utf-8' }
const engineWindow = startEngineWindow({
  spikeDir: PAGE_DIR,
  hardTimeoutMs: HARD_TIMEOUT_MS,
  onHardTimeout: () =>
    finish(1, [`aac-tiers ${TIER}: hard timeout after ${HARD_TIMEOUT_MS / 1000} s`]),
  onReport,
  onGone: (reason) => finish(1, [`aac-tiers ${TIER}: renderer gone: ${reason}`]),
  switches: [['use-angle', 'swiftshader'], ['enable-unsafe-swiftshader']],
  // The software encoder runs in a Worker started from a blob URL.
  extraCsp: "worker-src 'self' blob:",
  extraFiles: {
    '/': page,
    '/index.html': page,
    '/boot.js': { path: join(PAGE_DIR, 'aac-tiers.js'), type: js },
    '/codec.js': { path: CODEC, type: js },
    '/engine-page.js': { path: join(PAGE_DIR, 'engine-page.js'), type: js },
  },
  jsonRoutes: { '/config.json': CONFIG },
  window: { width: GOLDEN_SETUP.width, height: GOLDEN_SETUP.height, focusable: true, focus: true },
})
