// `npm run engine:build [-- --opt=O0|O1|O2 --debug --check-config --patches-dir=<dir>]`: builds the pinned
// Q2PRO upstream (engine/UPSTREAM + engine/patches) as WebAssembly inside a pinned Docker image
// and copies q2pro.js / q2pro.wasm to resources/engine/ (resources/engine/debug/ with --debug) and,
// for a release build, Q2PRO's licence text to resources/licenses/q2pro/COPYING. (story 281)
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { isAbsolute, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { configReport, orderPatches, parseArgs, readUpstream } from './lib.mjs'
import { ARTEFACTS, formatSourceInfo, readEmsdkImage, sha256 } from './source-info.mjs'

export const fwd = (p) => p.split(String.fromCharCode(92)).join('/')
export const trimSlash = (p) =>
  p.endsWith('/') || p.endsWith(String.fromCharCode(92)) ? p.slice(0, -1) : p
const ROOT = trimSlash(fileURLToPath(new URL('../..', import.meta.url)))

// The image is keyed on the Dockerfile, so a toolchain change rebuilds it and nothing else does.
export const engineImageTag = (root) =>
  `q2launcher-engine:${createHash('sha256')
    .update(readFileSync(join(root, 'engine/docker/Dockerfile')))
    .digest('hex')
    .slice(0, 12)}`

/**
 * `path` as the Docker daemon resolves a bind-mount source. A process inside a container that
 * drives the host's daemon (act's job container on Docker Desktop sees this checkout at /mnt/c/...,
 * a path the daemon cannot resolve) names the checkout's daemon-side root in `hostRoot`.
 */
export function daemonPath(path, root, hostRoot) {
  const rel = relative(root, path)
  if (!hostRoot || rel.startsWith('..') || isAbsolute(rel)) return fwd(path)
  return rel ? `${trimSlash(fwd(hostRoot))}/${fwd(rel)}` : trimSlash(fwd(hostRoot))
}

function docker(args, opts = {}) {
  // MSYS_NO_PATHCONV stops Git Bash from rewriting the /engine-* container paths.
  return spawnSync('docker', args, {
    encoding: 'utf8',
    maxBuffer: 1 << 28,
    env: { ...process.env, MSYS_NO_PATHCONV: '1' },
    ...opts,
  })
}

export function runEngineBuild(argv) {
  const args = parseArgs(argv)
  const started = Date.now()
  if (docker(['--version']).error)
    throw new Error('docker not found on PATH; install Docker to build the engine')

  const { repo, commit } = readUpstream(readFileSync(join(ROOT, 'engine/UPSTREAM'), 'utf8'))
  const patchesDir = resolve(ROOT, args.patchesDir ?? 'engine/patches')
  const patchOrder = orderPatches(
    existsSync(patchesDir) ? readdirSync(patchesDir).filter((f) => f.endsWith('.patch')) : [],
  )

  const dockerDir = join(ROOT, 'engine/docker')
  const tag = engineImageTag(ROOT)
  const built = docker(['build', '-t', tag, fwd(dockerDir)], {
    stdio: ['ignore', 'inherit', 'inherit'],
  })
  if (built.status !== 0) throw new Error('docker build failed')

  const work = join(ROOT, '.engine-build')
  const outName = args.debug ? 'out-debug' : 'out'
  rmSync(join(work, outName), { recursive: true, force: true })
  mkdirSync(work, { recursive: true })
  const mount = (path) => daemonPath(path, ROOT, process.env.ENGINE_DOCKER_HOST_ROOT)
  const run = docker(
    [
      'run',
      '--rm',
      '-v',
      `${mount(work)}:/engine-build`,
      '-v',
      `${mount(patchesDir)}:/engine-patches:ro`,
      '-v',
      `${mount(join(ROOT, 'engine/cross'))}:/engine/cross:ro`,
      '-v',
      `${mount(join(dockerDir, 'build.sh'))}:/engine/build.sh:ro`,
      '-e',
      `REPO=${repo}`,
      '-e',
      `COMMIT=${commit}`,
      '-e',
      `PATCH_ORDER=${patchOrder.join(String.fromCharCode(10))}`,
      tag,
      'bash',
      '/engine/build.sh',
      args.opt,
      args.checkConfig ? '--check-config' : '-',
      ...(args.debug ? ['--debug'] : []),
    ],
    { stdio: args.checkConfig ? ['ignore', 'pipe', 'inherit'] : ['ignore', 'inherit', 'inherit'] },
  )
  if (run.status !== 0 && run.stdout) process.stdout.write(run.stdout)
  if (run.status !== 0) throw new Error(`engine build failed (exit ${run.status})`)

  if (args.checkConfig) {
    const section = (name, next) => {
      const from = run.stdout.indexOf(`@@${name}@@`)
      const to = next ? run.stdout.indexOf(`@@${next}@@`) : run.stdout.length
      return JSON.parse(run.stdout.slice(from + name.length + 4, to))
    }
    const lines = configReport(section('BUILDOPTIONS', 'TARGETS'), section('TARGETS'))
    console.log(lines.join('\n'))
    return { lines }
  }

  const dest = join(ROOT, args.debug ? 'resources/engine/debug' : 'resources/engine')
  mkdirSync(dest, { recursive: true })
  for (const f of ARTEFACTS) copyFileSync(join(work, outName, f), join(dest, f))
  if (!args.debug) {
    const licenceDir = join(ROOT, 'resources/licenses/q2pro')
    mkdirSync(licenceDir, { recursive: true })
    copyFileSync(join(work, outName, 'COPYING'), join(licenceDir, 'COPYING'))
    const hashOf = (path) => sha256(readFileSync(path))
    writeFileSync(
      join(dest, 'SOURCE.txt'),
      formatSourceInfo({
        repo,
        commit,
        patches: patchOrder.map((name) => ({ name, sha256: hashOf(join(patchesDir, name)) })),
        emsdk: readEmsdkImage(readFileSync(join(dockerDir, 'Dockerfile'), 'utf8')),
        artefacts: Object.fromEntries(ARTEFACTS.map((f) => [f, hashOf(join(dest, f))])),
      }),
    )
  }
  const wasmBytes = statSync(join(dest, 'q2pro.wasm')).size
  const elapsed = ((Date.now() - started) / 1000).toFixed(0)
  console.log(`wasm bytes: ${wasmBytes}\nelapsed: ${elapsed}s`)
  return { wasmBytes, elapsed: Number(elapsed) }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    runEngineBuild(process.argv.slice(2))
  } catch (e) {
    console.error(`engine:build: ${e.message}`)
    process.exit(1)
  }
}
