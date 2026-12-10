// Spike Electron main: serves app/, the engine and a fixed list of data files over q2spike://app/
// under the launcher's production CSP, lets the page run the stepped engine, then judges its
// report (hash equality across runs, 60 fps cadence) and prints the result. Always quits.

import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { startEngineWindow } from '../lib/engine-window.mjs'

const SPIKE_DIR = dirname(fileURLToPath(import.meta.url))
const RENDERER = process.env.Q2L_SPIKE_RENDERER ?? 'swiftshader'
const SEED = Number(process.env.Q2L_SPIKE_SEED ?? '1')
const RUNS = Number(process.env.Q2L_SPIKE_RUNS ?? '2')
const FRAMES = Number(process.env.Q2L_SPIKE_FRAMES ?? '120')
const MINIMISED = process.env.Q2L_SPIKE_MINIMISED === '1'
const HARD_TIMEOUT_MS = 540_000
// Lets the window manager finish the minimise / restore before the page times its steps.
const SETTLE_MS = 1500

const CONFIG = JSON.stringify({ runs: RUNS, seed: SEED, frames: FRAMES, minimised: MINIMISED })

let finished = false
const failures = []

function judge(msg) {
  failures.push(...msg.failures)
  // Pairwise equality against the first run; each frame index counts once.
  let equal = 0
  for (let i = 0; i < FRAMES; i++)
    if (msg.runs.every((run) => run[i] !== undefined && run[i] === msg.runs[0][i])) equal++
  console.log(`hashes equal: ${equal}/${FRAMES}`)
  if (equal !== FRAMES) failures.push(`only ${equal} of ${FRAMES} frames are equal across runs`)

  const { positionMsDelta, frameSeqDelta, framesRenderedDelta } = msg.cadence
  console.log(
    `cadence 60 steps at 60 fps: position_ms +${positionMsDelta}, frame_seq +${frameSeqDelta}, ` +
      `frames rendered +${framesRenderedDelta}`,
  )
  if (positionMsDelta !== 1000 || frameSeqDelta !== 60 || framesRenderedDelta !== 60)
    failures.push(
      `cadence: expected +1000 ms, +60 frame_seq and +60 frames rendered, got ` +
        `+${positionMsDelta} / +${frameSeqDelta} / +${framesRenderedDelta}`,
    )

  if (msg.minimised) {
    const { steps, minimisedMs, restoredMs } = msg.minimised
    console.log(
      `minimised: ${steps} steps ${minimisedMs.toFixed(0)} ms, restored: ${steps} steps ` +
        `${restoredMs.toFixed(0)} ms, ratio minimised/restored ${(minimisedMs / restoredMs).toFixed(2)}`,
    )
  }
  console.log(`gl renderer: ${msg.glRenderer}`)
}

function finish(msg) {
  if (finished) return
  finished = true
  try {
    if (msg) judge(msg)
  } catch (error) {
    failures.push(`could not judge the report: ${error.stack ?? error}`)
  }
  for (const f of failures) console.error(`spike 285 FAILED: ${f}`)
  const code = failures.length > 0 ? 1 : 0
  if (code === 0) console.log('spike 285: OK')
  engineWindow.exit(code)
}

function onPhase(name) {
  const win = engineWindow.getWindow()
  if (name === 'minimise') win.minimize()
  else {
    win.restore()
    win.show()
    win.focus()
    win.webContents.focus()
  }
  setTimeout(() => void win.webContents.executeJavaScript('window.__q2lResume()'), SETTLE_MS)
}

function onReport(msg) {
  switch (msg.type) {
    case 'csp':
      failures.push(`CSP violation: ${msg.directive} ${msg.blockedURI}`)
      break
    case 'log':
      console.log(`[engine] ${msg.text}`)
      break
    case 'phase':
      onPhase(msg.name)
      break
    case 'error':
      failures.push(`page error: ${msg.message}`)
      finish(null)
      break
    case 'done':
      finish(msg)
      break
  }
}

const engineWindow = startEngineWindow({
  spikeDir: SPIKE_DIR,
  hardTimeoutMs: HARD_TIMEOUT_MS,
  onHardTimeout: () => {
    failures.push(`hard timeout after ${HARD_TIMEOUT_MS / 1000} s`)
    finish(null)
  },
  onReport,
  onGone: (reason) => {
    failures.push(`renderer gone: ${reason}`)
    finish(null)
  },
  switches:
    RENDERER === 'swiftshader' ? [['use-angle', 'swiftshader'], ['enable-unsafe-swiftshader']] : [],
  jsonRoutes: { '/config.json': CONFIG },
  // Focusable, unlike 284: the engine only treats itself as active while the window has focus.
  window: { width: 800, height: 600, focusable: true, focus: true },
})
