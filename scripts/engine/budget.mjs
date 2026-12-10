// `npm run engine:budget` measures the WebAssembly engine in Electron and checks it against
// engine/budgets.json: the gzipped wasm size absolutely, the times as factors of a recorded
// baseline. Exit 1 on any overrun or unusable input. (story 298)
//
//   npm run engine:budget [-- --renderer=swiftshader|gpu] [--baseline | --pin | --parity | --reference]
//
// --baseline records this run as the baseline the times are compared against; --pin writes
// engine/budgets.json from the last measurement without running the engine; --parity steps the
// release and the debug engine through the same demo and compares their frames; --reference
// (with --renderer=gpu) records the GPU step time into engine/budgets.json.

import { spawn } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import { launchElectron, resolveEngineInputs } from '../../spikes/lib/engine-launch.mjs'
import {
  BASELINE_COMMAND,
  PIN_COMMAND,
  compareHashes,
  formatParity,
  pinBudgets,
} from './budget-check.mjs'
import { REPO_ROOT } from './data.mjs'

const OUT_DIR = join(REPO_ROOT, '.engine-test')
const MEASURED_FILE = join(OUT_DIR, 'budget.json')
const BASELINE_FILE = join(OUT_DIR, 'baseline.json')
const BUDGETS_FILE = join(REPO_ROOT, 'engine', 'budgets.json')
const DEMO = join(REPO_ROOT, 'tests', 'engine', 'demos', 'move-fire.dm2')

function fail(message) {
  console.error(`engine:budget: ${message}`)
  process.exit(1)
}

function parseArgs(argv) {
  const out = { renderer: 'swiftshader', mode: 'check' }
  for (const arg of argv) {
    if (['--baseline', '--pin', '--parity', '--reference'].includes(arg)) {
      if (out.mode !== 'check')
        fail('--baseline, --pin, --parity and --reference exclude each other')
      out.mode = arg.slice(2)
    } else if (arg.startsWith('--renderer=')) {
      const value = arg.slice('--renderer='.length)
      if (value !== 'swiftshader' && value !== 'gpu') fail('--renderer must be swiftshader or gpu')
      out.renderer = value
    } else fail(`unknown argument ${arg}`)
  }
  if (out.mode === 'reference' && out.renderer !== 'gpu')
    fail('--reference records the GPU number: pass --renderer=gpu')
  return out
}

const args = parseArgs(process.argv.slice(2))

if (args.mode === 'pin') {
  if (!existsSync(MEASURED_FILE))
    fail(`${MEASURED_FILE} is missing - run npm run engine:budget first`)
  const measured = JSON.parse(readFileSync(MEASURED_FILE, 'utf8'))
  const existing = existsSync(BUDGETS_FILE) ? JSON.parse(readFileSync(BUDGETS_FILE, 'utf8')) : {}
  const date = new Date().toISOString().slice(0, 10)
  const pinned = pinBudgets(measured, existing, { date, origin: PIN_COMMAND })
  writeFileSync(BUDGETS_FILE, `${JSON.stringify(pinned, null, 2)}\n`)
  console.log(`engine:budget: pinned engine/budgets.json from ${MEASURED_FILE}`)
  process.exit(0)
}

// Without a baseline the times cannot be judged; fail before a minutes-long run, not after it.
if (args.mode === 'check' && !existsSync(BASELINE_FILE))
  fail(`no baseline at ${BASELINE_FILE} - record one with ${BASELINE_COMMAND}`)

// Exits 1 with a pointer to engine:build / engine:data when the engine or game data is missing.
const { engineDir, paks, dataDir } = resolveEngineInputs(fail)
if (!existsSync(DEMO)) fail(`demo not found: ${DEMO}`)

const gzipBytes = (dir) => gzipSync(readFileSync(join(dir, 'q2pro.wasm')), { level: 9 }).length
const engineEnv = (dir, mode, extra = {}) => ({
  Q2L_SPIKE_ENGINE_DIR: dir,
  Q2L_SPIKE_PAKS: JSON.stringify(paks),
  Q2L_SPIKE_DEMO: DEMO,
  Q2L_BUDGET_RENDERER: args.renderer,
  Q2L_BUDGET_MODE: mode,
  Q2L_BUDGET_WASM_GZIP_BYTES: String(gzipBytes(dir)),
  ...extra,
})
const MAIN = fileURLToPath(new URL('./budget/main.mjs', import.meta.url))

// Resolves with the exit code; launchElectron exits the process, which parity cannot use twice.
function runElectron(env) {
  const electronBinary = createRequire(import.meta.url)('electron')
  const childEnv = { ...process.env, ...env }
  delete childEnv.ELECTRON_RUN_AS_NODE
  return new Promise((resolve) => {
    const child = spawn(electronBinary, [MAIN], { stdio: 'inherit', env: childEnv })
    child.on('error', (e) => fail(`could not start electron: ${e.message}`))
    child.on('exit', (code) => resolve(code ?? 1))
  })
}

if (args.mode === 'parity') {
  const debugDir = join(engineDir, 'debug')
  for (const file of ['q2pro.js', 'q2pro.wasm'])
    if (!existsSync(join(debugDir, file)))
      fail(`resources/engine/debug/${file} is missing - run npm run engine:build -- --debug`)
  const runs = { release: engineDir, debug: debugDir }
  for (const [label, dir] of Object.entries(runs)) {
    console.log(`engine:budget: parity: ${label} engine, renderer=${args.renderer}`)
    const code = await runElectron(engineEnv(dir, 'parity', { Q2L_BUDGET_PARITY_LABEL: label }))
    if (code !== 0) fail(`the ${label} run failed (exit ${code})`)
  }
  const [release, debug] = Object.keys(runs).map((label) =>
    JSON.parse(readFileSync(join(OUT_DIR, `parity-${label}.json`), 'utf8')),
  )
  const result = compareHashes(release, debug)
  console.log(`engine:budget: ${formatParity(result)}`)
  process.exit(result.firstDifferentFrame === null ? 0 : 1)
}

console.log(
  `engine:budget: renderer=${args.renderer} mode=${args.mode} wasmGzipBytes=${gzipBytes(engineDir)} data=${dataDir}`,
)
launchElectron(new URL('./budget/main.mjs', import.meta.url), engineEnv(engineDir, args.mode), fail)
