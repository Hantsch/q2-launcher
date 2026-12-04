// The corresponding source of the shipped engine (GPL): the pinned upstream tree, our patches and the
// build scripts, packed byte-reproducibly. (story 316)
import { execFileSync } from 'node:child_process'
import {
  chmodSync,
  lstatSync,
  createReadStream,
  createWriteStream,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { pipeline } from 'node:stream/promises'
import { gzipSync } from 'node:zlib'
import { create, extract } from 'tar'
import { readUpstream } from './lib.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const MTIME = new Date('2000-01-01T00:00:00Z')
const REBUILD = 'run npm run engine:build'

function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)],
  )
}

/** Packs `<outDir>/q2pro-engine-source-<version>.tar.gz`; returns its path. */
export async function buildSourceTarball({ root = ROOT, version, outDir }) {
  const { commit } = readUpstream(readFileSync(join(root, 'engine/UPSTREAM'), 'utf8'))
  const checkout = join(root, '.engine-build/src')
  // safe.directory: the build dir is root-owned on Linux runners.
  const git = (...args) =>
    execFileSync('git', ['-c', 'safe.directory=*', '-C', checkout, ...args], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    })
  const stage = mkdtempSync(join(tmpdir(), 'q2-engine-source-'))
  try {
    const prefix = `q2pro-engine-source-${version}`
    const top = join(stage, prefix)
    // The work tree has patches applied, so the pinned commit is exported instead of packing it.
    try {
      git('cat-file', '-e', `${commit}^{commit}`)
    } catch {
      throw new Error(`no checkout of upstream ${commit} in .engine-build/src: ${REBUILD}`)
    }
    mkdirSync(join(top, 'upstream'), { recursive: true })
    const archive = join(stage, 'upstream.tar')
    git('archive', '--format=tar', '-o', archive, commit)
    await extract({ file: archive, cwd: join(top, 'upstream') })
    rmSync(archive)

    const copies = [
      ...walk(join(root, 'engine')).map((f) => relative(root, f)),
      'scripts/engine/build.mjs',
      'scripts/engine/lib.mjs',
    ]
    for (const rel of copies) {
      const dest = join(top, rel)
      mkdirSync(dirname(dest), { recursive: true })
      await pipeline(createReadStream(join(root, rel)), createWriteStream(dest))
      chmodSync(dest, statSync(join(root, rel)).mode & 0o777)
    }

    const entries = walk(top)
      .map((f) => relative(stage, f).split(sep).join('/'))
      .sort()
    // Modes are normalised on disk: executable stays 0755, the rest 0644. Symlinks are packed as
    // links and never stat'ed or chmod'ed, so a dangling upstream link cannot throw.
    for (const f of entries) {
      const abs = join(stage, f)
      const st = lstatSync(abs)
      if (!st.isSymbolicLink()) chmodSync(abs, st.mode & 0o111 ? 0o755 : 0o644)
    }
    const outTar = join(stage, 'out.tar')
    await create({ file: outTar, cwd: stage, portable: true, noPax: true, mtime: MTIME }, entries)
    mkdirSync(outDir, { recursive: true })
    const out = join(outDir, `${prefix}.tar.gz`)
    const gz = gzipSync(readFileSync(outTar), { level: 9 })
    gz[9] = 3 // the header's OS byte follows the host zlib build; mtime is already 0
    writeFileSync(out, gz)
    return out
  } finally {
    rmSync(stage, { recursive: true, force: true })
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2)
  const opt = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined)
  const version = opt('--version')
  if (!version) {
    console.error('usage: source-tarball.mjs --version <v> [--out <dir>]')
    process.exit(2)
  }
  try {
    const out = await buildSourceTarball({
      root: ROOT,
      version,
      outDir: resolve(ROOT, opt('--out') ?? `release/${version}`),
    })
    console.log(out)
  } catch (e) {
    console.error(e.message)
    process.exit(1)
  }
}
