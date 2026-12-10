// Spike (throwaway, not imported by src/): plays an MVD2 demo in the spike's WebAssembly build
// (spikes/311-mvd2-wasm/build/, from build.mjs) in an Electron window with the launcher's security
// settings and checks that it shows a picture while q2l_state reports the demo playing.
// Run: node spikes/311-mvd2-wasm/harness.mjs --demo <path.mvd2> [--seconds <n>] [--net-server]
//   [--probe | --determinism [--frames N] [--seed N]]
// --net-server opens the server sockets the web build stubs, to observe the socket emulation.
// Exit 0 = picture and playing state seen, 1 = a check failed, 2 = usage/setup error. (story 311)

import { existsSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { REPO_ROOT } from '../../scripts/engine/data.mjs'
import { launchElectron, makeFail, resolveEngineInputs } from '../lib/engine-launch.mjs'

const fail = makeFail('spike 311')

// Each mode is one check main.mjs and app/boot.js run on the playing demo; every mode needs a
// handler of the same name in main.mjs and boot.js.
const MODES = ['play', 'probe', 'determinism']

function parseArgs(argv) {
  const out = { demo: null, seconds: 8, netServer: false, mode: 'play', frames: 120, seed: 1 }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    const value = () => {
      const v = argv[++i]
      if (v === undefined) fail(`${arg} needs a value`)
      return v
    }
    if (arg === '--demo') out.demo = value()
    else if (arg === '--seconds') out.seconds = Number(value())
    else if (arg === '--probe') out.mode = 'probe'
    else if (arg === '--determinism') out.mode = 'determinism'
    else if (arg === '--frames') out.frames = Number(value())
    else if (arg === '--seed') out.seed = Number(value())
    else if (arg === '--net-server') out.netServer = true
    else fail(`unknown argument ${arg}`)
  }
  if (!out.demo) fail('--demo <path.mvd2> is required')
  if (!Number.isFinite(out.seconds) || out.seconds <= 0) fail('--seconds must be a positive number')
  if (!Number.isInteger(out.frames) || out.frames < 1) fail('--frames must be an integer >= 1')
  if (!Number.isInteger(out.seed) || out.seed < 0) fail('--seed must be an integer >= 0')
  if (!MODES.includes(out.mode)) fail(`unknown mode ${out.mode}`)
  return out
}

const args = parseArgs(process.argv.slice(2))
const engineDir = join(fileURLToPath(new URL('.', import.meta.url)), 'build')
if (!existsSync(join(engineDir, 'q2pro.wasm')))
  fail(`${engineDir} has no q2pro.wasm - run node spikes/311-mvd2-wasm/build.mjs`)
const { dataDir, paks } = resolveEngineInputs(fail, { engineDir })

const demoPath = resolve(REPO_ROOT, args.demo)
if (!existsSync(demoPath)) fail(`demo not found: ${demoPath}`)
if (!demoPath.toLowerCase().endsWith('.mvd2')) fail(`demo must be an .mvd2 file: ${demoPath}`)

console.log(
  `spike 311: data=${dataDir} demo=${basename(demoPath)} mode=${args.mode} server sockets=${args.netServer ? 'opened' : 'stubbed'}`,
)
launchElectron(
  new URL('./main.mjs', import.meta.url),
  {
    Q2L_SPIKE_ENGINE_DIR: engineDir,
    Q2L_SPIKE_PAKS: JSON.stringify(paks),
    Q2L_SPIKE_DEMO: demoPath,
    Q2L_SPIKE_SECONDS: String(args.seconds),
    Q2L_SPIKE_MODE: args.mode,
    Q2L_SPIKE_FRAMES: String(args.frames),
    Q2L_SPIKE_SEED: String(args.seed),
    Q2L_SPIKE_NET_SERVER: args.netServer ? '1' : '0',
  },
  fail,
)
