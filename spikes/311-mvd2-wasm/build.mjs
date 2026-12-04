// Spike (throwaway, not imported by src/): builds the pinned Q2PRO upstream as WebAssembly with the
// MVD client and the spike's patches on top of engine/patches, into spikes/311-mvd2-wasm/build/.
// Never writes resources/engine/. Run: node spikes/311-mvd2-wasm/build.mjs [--opt=O0|O1|O2]
// (story 311)
import { spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { engineImageTag, fwd, trimSlash } from '../../scripts/engine/build.mjs'
import { orderPatches, parseArgs, readUpstream } from '../../scripts/engine/lib.mjs'

const ROOT = trimSlash(fileURLToPath(new URL('../..', import.meta.url)))
const SPIKE_DIR = join(ROOT, 'spikes', '311-mvd2-wasm')
const OUT_DIR = join(SPIKE_DIR, 'build')
const STAGED_PATCHES = join(OUT_DIR, 'patches')
const OUT_NAME = 'out-311'

function docker(args, opts = {}) {
  // MSYS_NO_PATHCONV stops Git Bash from rewriting the /engine-* container paths.
  return spawnSync('docker', args, {
    encoding: 'utf8',
    env: { ...process.env, MSYS_NO_PATHCONV: '1' },
    stdio: ['ignore', 'inherit', 'inherit'],
    ...opts,
  })
}

const patchesOf = (dir) => readdirSync(dir).filter((f) => f.endsWith('.patch'))

function main() {
  const args = parseArgs(process.argv.slice(2))
  if (args.debug || args.checkConfig) throw new Error('only --opt is supported here')
  const started = Date.now()
  const { repo, commit } = readUpstream(readFileSync(join(ROOT, 'engine/UPSTREAM'), 'utf8'))

  // One staged directory, so the container applies engine and spike patches in one validated order;
  // orderPatches rejects a spike prefix that collides with an engine patch.
  rmSync(STAGED_PATCHES, { recursive: true, force: true })
  mkdirSync(STAGED_PATCHES, { recursive: true })
  const sources = [
    [join(ROOT, 'engine', 'patches'), patchesOf(join(ROOT, 'engine', 'patches'))],
    [join(SPIKE_DIR, 'patches'), patchesOf(join(SPIKE_DIR, 'patches'))],
  ]
  for (const [dir, names] of sources)
    for (const name of names) copyFileSync(join(dir, name), join(STAGED_PATCHES, name))
  const patchOrder = orderPatches(sources.flatMap(([, names]) => names))

  const tag = engineImageTag(ROOT)
  if (docker(['build', '-t', tag, fwd(join(ROOT, 'engine', 'docker'))]).status !== 0)
    throw new Error('docker build failed')

  const work = join(ROOT, '.engine-build')
  rmSync(join(work, OUT_NAME), { recursive: true, force: true })
  const run = docker([
    'run',
    '--rm',
    '-v',
    `${fwd(work)}:/engine-build`,
    '-v',
    `${fwd(STAGED_PATCHES)}:/engine-patches:ro`,
    '-v',
    `${fwd(join(ROOT, 'engine', 'cross'))}:/engine/cross:ro`,
    '-v',
    `${fwd(join(SPIKE_DIR, 'build.sh'))}:/engine/build.sh:ro`,
    '-e',
    `REPO=${repo}`,
    '-e',
    `COMMIT=${commit}`,
    '-e',
    `PATCH_ORDER=${patchOrder.join('\n')}`,
    tag,
    'bash',
    '/engine/build.sh',
    args.opt,
    '-',
  ])
  if (run.status !== 0) throw new Error(`engine build failed (exit ${run.status})`)

  for (const f of ['q2pro.js', 'q2pro.wasm'])
    copyFileSync(join(work, OUT_NAME, f), join(OUT_DIR, f))
  const wasmBytes = statSync(join(OUT_DIR, 'q2pro.wasm')).size
  console.log(
    `spike 311 build: ${patchOrder.length} patches, wasm bytes ${wasmBytes}, ${((Date.now() - started) / 1000).toFixed(0)}s -> ${OUT_DIR}`,
  )
}

try {
  main()
} catch (e) {
  console.error(`spike 311 build: ${e.message}`)
  process.exit(1)
}
