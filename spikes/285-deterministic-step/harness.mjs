// Spike (throwaway, not imported by src/): the capture harness. In one Electron window and one
// engine instance it runs R captures of N steps and checks that every frame hash repeats, checks
// the 60 fps cadence against q2l_state(), and can time steps with the window minimised. Origin:
// spikes/284-demo-frame-in-electron/harness.mjs. Run:
// node spikes/285-deterministic-step/harness.mjs [--frames N] [--runs R] [--seed N]
// [--renderer=swiftshader|gpu] [--minimised]

import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { REPO_ROOT } from '../../scripts/engine/data.mjs'
import { launchElectron, makeFail, resolveEngineInputs } from '../lib/engine-launch.mjs'

const fail = makeFail('spike 285')

function parseArgs(argv) {
  const out = { frames: 120, runs: 2, seed: 1, renderer: 'swiftshader', minimised: false }
  const int = (name, text, min) => {
    const n = Number(text)
    if (text === undefined || !Number.isInteger(n) || n < min)
      fail(`--${name} must be an integer >= ${min}`)
    return n
  }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (!arg.startsWith('--')) fail(`unknown argument ${arg}`)
    const [key, inline] = arg.slice(2).split(/=(.*)/s)
    // Value flags take `--flag value` or `--flag=value`.
    const value = () => inline ?? argv[++i]
    if (key === 'minimised' && inline === undefined) out.minimised = true
    else if (key === 'frames') out.frames = int(key, value(), 1)
    else if (key === 'runs') out.runs = int(key, value(), 2)
    else if (key === 'seed') out.seed = int(key, value(), 0)
    else if (key === 'renderer') {
      const renderer = value()
      if (renderer !== 'swiftshader' && renderer !== 'gpu')
        fail('--renderer must be swiftshader or gpu')
      out.renderer = renderer
    } else fail(`unknown argument ${arg}`)
  }
  return out
}

const args = parseArgs(process.argv.slice(2))

const { engineDir, dataDir, paks } = resolveEngineInputs(fail)

const demoPath = join(REPO_ROOT, 'tests', 'engine', 'demos', 'move-fire.dm2')
if (!existsSync(demoPath)) fail(`demo not found: ${demoPath}`)

const env = {
  Q2L_SPIKE_ENGINE_DIR: engineDir,
  Q2L_SPIKE_PAKS: JSON.stringify(paks),
  Q2L_SPIKE_DEMO: demoPath,
  Q2L_SPIKE_RENDERER: args.renderer,
  Q2L_SPIKE_SEED: String(args.seed),
  Q2L_SPIKE_RUNS: String(args.runs),
  Q2L_SPIKE_FRAMES: String(args.frames),
  Q2L_SPIKE_MINIMISED: args.minimised ? '1' : '0',
}

console.log(
  `spike 285: renderer=${args.renderer} runs=${args.runs} frames=${args.frames} seed=${args.seed} minimised=${args.minimised} data=${dataDir}`,
)
launchElectron(new URL('./main.mjs', import.meta.url), env, fail)
