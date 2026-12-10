// Spike (throwaway, not imported by src/): boots the WebAssembly engine in an Electron window with
// the launcher's security settings, plays a demo and measures it. Run: npm run engine:smoke
// [-- --no-wasm-csp] [--pad-mb <n>] [--demo <relpath>] [--label <name>] [--seconds <n>] [--bridge]
// [--capture <W>x<H> [--frames <n>] [--dump-wav]]   (stories 284, 294, 301)
// --capture renders <n> (default 5) stepped pictures at WxH through q2l_capture_begin into
// .engine-test/capture-<W>x<H>-<i>.png and checks the buffer, the HUD scale and the letterbox.

import { existsSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { REPO_ROOT } from '../../scripts/engine/data.mjs'
import { launchElectron, makeFail, resolveEngineInputs } from '../lib/engine-launch.mjs'
import { parseCaptureSize } from './capture.mjs'

const fail = makeFail('engine:smoke')

function parseArgs(argv) {
  const out = {
    wasmCsp: true,
    demo: null,
    label: null,
    seconds: 10,
    padMb: 0,
    bridge: false,
    dumpWav: false,
    capture: null,
    frames: 5,
  }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    const value = () => {
      const v = argv[++i]
      if (v === undefined) fail(`${arg} needs a value`)
      return v
    }
    if (arg === '--no-wasm-csp') out.wasmCsp = false
    else if (arg === '--bridge') out.bridge = true
    else if (arg === '--dump-wav') out.dumpWav = true
    else if (arg === '--demo') out.demo = value()
    else if (arg === '--label') out.label = value()
    else if (arg === '--pad-mb') out.padMb = Number(value())
    else if (arg === '--seconds') out.seconds = Number(value())
    else if (arg === '--capture') {
      const text = value()
      out.capture = parseCaptureSize(text)
      if (!out.capture) fail(`--capture must be <W>x<H> (1..8192), got ${text}`)
    } else if (arg === '--frames') out.frames = Number(value())
    else fail(`unknown argument ${arg}`)
  }
  if (!Number.isFinite(out.seconds) || out.seconds <= 0) fail('--seconds must be a positive number')
  if (!Number.isFinite(out.padMb) || out.padMb < 0) fail('--pad-mb must be a number >= 0')
  if (!Number.isInteger(out.frames) || out.frames < 1) fail('--frames must be a positive integer')
  if (out.dumpWav && !out.capture) fail('--dump-wav needs --capture')
  if (out.capture && out.bridge) fail('--capture runs in the plain smoke, not with --bridge')
  if (out.label !== null && !/^[\w.-]+$/.test(out.label)) fail(`invalid --label: ${out.label}`)
  return out
}

const args = parseArgs(process.argv.slice(2))

const { engineDir, retailDir, dataDir, paks } = resolveEngineInputs(fail)

const DEFAULT_DEMO = join(REPO_ROOT, 'tests', 'engine', 'demos', 'move-fire.dm2')
const demoPath = args.demo ? resolve(retailDir ?? REPO_ROOT, args.demo) : DEFAULT_DEMO
if (!existsSync(demoPath)) fail(`demo not found: ${demoPath}`)
if (!demoPath.toLowerCase().endsWith('.dm2')) fail(`demo must be a .dm2 file: ${demoPath}`)

const label = args.label ?? (retailDir ? 'retail' : 'shareware')

const env = {
  Q2L_SPIKE_ENGINE_DIR: engineDir,
  Q2L_SPIKE_PAKS: JSON.stringify(paks),
  Q2L_SPIKE_DEMO: demoPath,
  Q2L_SPIKE_LABEL: label,
  Q2L_SPIKE_PAD_MB: String(args.padMb),
  Q2L_SPIKE_SECONDS: String(args.seconds),
  Q2L_SPIKE_WASM_CSP: args.wasmCsp ? '1' : '0',
  Q2L_SPIKE_CAPTURE: args.capture ? `${args.capture.width}x${args.capture.height}` : '',
  Q2L_SPIKE_DUMP_WAV: args.dumpWav ? '1' : '',
  Q2L_SPIKE_FRAMES: String(args.frames),
}

console.log(
  `engine:smoke: label=${label} data=${dataDir} demo=${basename(demoPath)} csp=${args.wasmCsp ? 'wasm-unsafe-eval' : 'no-wasm'}${args.capture ? ` capture=${args.capture.width}x${args.capture.height}x${args.frames}` : ''}`,
)
launchElectron(
  new URL(args.bridge ? './bridge-main.mjs' : './main.mjs', import.meta.url),
  env,
  fail,
)
