import { execFileSync } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from 'node:fs'
import { dirname, join } from 'node:path'
import { beforeEach, describe, expect, test } from 'vitest'
import { installTempDir } from '../../src/test-support/temp-dir.ts'
import { checkEngineArtifacts } from './assert-artifacts.mjs'
import {
  defaultCacheDir,
  engineInputKey,
  lookupEngine,
  pruneEngineCache,
  restoreEngine,
  storeEngine,
} from './engine-cache.mjs'
import { buildSourceTarball } from './source-tarball.mjs'
import { formatSourceInfo, sha256 } from './source-info.mjs'

const COMMIT = 'a'.repeat(40)
const INPUT_FILES = {
  'engine/UPSTREAM': `https://example.invalid/q2pro.git\n${COMMIT}\n`,
  'engine/patches/0001-a.patch': 'patch one',
  'engine/docker/Dockerfile': 'FROM x',
  'engine/docker/build.sh': '#!/bin/sh',
  'engine/cross/emscripten.ini': '[binaries]',
  'scripts/engine/build.mjs': 'build',
  'scripts/engine/lib.mjs': 'lib',
  'scripts/engine/source-info.mjs': 'source-info',
  'scripts/engine/engine-cache.mjs': 'engine-cache',
}

const put = (root, rel, text) => {
  mkdirSync(dirname(join(root, rel)), { recursive: true })
  writeFileSync(join(root, rel), text)
}

describe('engine cache', () => {
  const tempDir = installTempDir('q2l-engine-cache-')
  let root
  let cacheDir

  beforeEach(() => {
    root = tempDir()
    cacheDir = join(root, 'cache')
    mkdirSync(cacheDir)
    for (const [rel, text] of Object.entries(INPUT_FILES)) put(root, rel, text)
  })

  const seedBuild = (git = join(root, 'seed-git')) => {
    const js = Buffer.from('js')
    const wasm = Buffer.from('wasm')
    const artefactDir = join(root, 'built')
    put(artefactDir, 'q2pro.js', js)
    put(artefactDir, 'q2pro.wasm', wasm)
    put(
      artefactDir,
      'SOURCE.txt',
      formatSourceInfo({
        repo: 'r',
        commit: COMMIT,
        patches: [],
        emsdk: 'e',
        artefacts: { 'q2pro.js': sha256(js), 'q2pro.wasm': sha256(wasm) },
      }),
    )
    const licenceFile = join(root, 'COPYING')
    writeFileSync(licenceFile, 'GPL')
    mkdirSync(git, { recursive: true })
    if (!existsSync(join(git, 'HEAD'))) writeFileSync(join(git, 'HEAD'), 'ref')
    return { artefactDir, licenceFile, upstreamGitDir: git }
  }

  test.each([
    ['UPSTREAM', (r) => put(r, 'engine/UPSTREAM', `other\n${COMMIT}\n`)],
    ['patch edited', (r) => put(r, 'engine/patches/0001-a.patch', 'changed')],
    ['patch added', (r) => put(r, 'engine/patches/0002-b.patch', 'new')],
    ['Dockerfile', (r) => put(r, 'engine/docker/Dockerfile', 'FROM y')],
    ['build.sh', (r) => put(r, 'engine/docker/build.sh', '#!/bin/bash')],
    ['cross ini', (r) => put(r, 'engine/cross/emscripten.ini', '[x]')],
    ['build.mjs', (r) => put(r, 'scripts/engine/build.mjs', 'b2')],
    ['lib.mjs', (r) => put(r, 'scripts/engine/lib.mjs', 'l2')],
    ['source-info.mjs', (r) => put(r, 'scripts/engine/source-info.mjs', 's2')],
    ['engine-cache.mjs', (r) => put(r, 'scripts/engine/engine-cache.mjs', 'c2')],
  ])('changing any engine input changes the key: %s', (_name, change) => {
    const before = engineInputKey(root, 'O2')
    change(root)
    expect(engineInputKey(root, 'O2')).not.toBe(before)
  })

  test('changing any engine input changes the key: opt', () => {
    expect(engineInputKey(root, 'O2')).not.toBe(engineInputKey(root, 'O3'))
  })

  test('an unchanged tree keeps its key', () => {
    expect(engineInputKey(root, 'O2')).toBe(engineInputKey(root, 'O2'))
  })

  test('a missing required input throws', () => {
    rmSync(join(root, 'engine/docker/build.sh'))
    expect(() => engineInputKey(root, 'O2')).toThrow(/build\.sh/)
  })

  test('the cache dir follows the override, then the platform convention', () => {
    expect(defaultCacheDir({ Q2L_ENGINE_CACHE: '/c' }, 'win32')).toBe('/c')
    expect(defaultCacheDir({ LOCALAPPDATA: join('/l') }, 'win32')).toBe(
      join('/l', 'q2-launcher/engine-cache'),
    )
    expect(defaultCacheDir({ XDG_CACHE_HOME: '/x' }, 'linux')).toBe(
      join('/x', 'q2-launcher/engine-cache'),
    )
  })

  test('a stored engine is a hit', () => {
    storeEngine(cacheDir, 'k', seedBuild())
    expect(lookupEngine(cacheDir, 'k')).toBe(join(cacheDir, 'k'))
  })

  test('a lookup without touch leaves the entry mtime unchanged', () => {
    const entry = storeEngine(cacheDir, 'k', seedBuild())
    const old = new Date('2020-01-01T00:00:00Z')
    utimesSync(entry, old, old)
    expect(lookupEngine(cacheDir, 'k', { touch: false })).toBe(entry)
    expect(statSync(entry).mtimeMs).toBe(old.getTime())
  })

  test('a damaged entry is a miss', () => {
    const entry = storeEngine(cacheDir, 'k', seedBuild())
    const wasm = join(entry, 'q2pro.wasm')
    const bytes = readFileSync(wasm)
    bytes[0] ^= 0xff
    writeFileSync(wasm, bytes)
    expect(lookupEngine(cacheDir, 'k')).toBeNull()
  })

  test('a half-written tmp dir is never a hit', () => {
    mkdirSync(join(cacheDir, 'k.tmp-1'))
    expect(lookupEngine(cacheDir, 'k')).toBeNull()
  })

  test('prune keeps the 3 newest entries', () => {
    const base = 1_700_000_000
    for (let i = 0; i < 5; i++) {
      const dir = join(cacheDir, `e${i}`)
      mkdirSync(dir)
      utimesSync(dir, base + i, base + i)
    }
    pruneEngineCache(cacheDir)
    expect(readdirSync(cacheDir).sort()).toEqual(['e2', 'e3', 'e4'])
  })

  test('prune spares a young tmp dir of another process', () => {
    const tmp = join(cacheDir, 'k.tmp-999999')
    mkdirSync(tmp)
    pruneEngineCache(cacheDir, 0)
    expect(existsSync(tmp)).toBe(true)
  })

  test('a restored engine passes the artefact check and packs its source in a fresh checkout', async () => {
    const seed = join(root, 'seed-repo')
    mkdirSync(seed)
    const git = (...args) =>
      execFileSync('git', ['-C', seed, ...args], { encoding: 'utf8', stdio: 'pipe' })
    git('init', '-q')
    writeFileSync(join(seed, 'a.txt'), 'a')
    git('add', '.')
    git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'one')
    const commit = git('rev-parse', 'HEAD').trim()
    put(root, 'engine/UPSTREAM', `https://example.invalid/q2pro.git\n${commit}\n`)

    storeEngine(cacheDir, 'k', seedBuild(join(seed, '.git')))
    const fresh = join(root, 'fresh')
    put(fresh, 'engine/UPSTREAM', `https://example.invalid/q2pro.git\n${commit}\n`)
    for (const rel of ['scripts/engine/build.mjs', 'scripts/engine/lib.mjs']) put(fresh, rel, 'x')
    restoreEngine(lookupEngine(cacheDir, 'k'), fresh)

    expect(
      checkEngineArtifacts(
        join(fresh, 'resources/engine'),
        undefined,
        join(fresh, 'resources/licenses/q2pro/COPYING'),
      ).ok,
    ).toBe(true)
    const out = await buildSourceTarball({
      root: fresh,
      version: '0.0.0',
      outDir: join(fresh, 'o'),
    })
    expect(existsSync(out)).toBe(true)
  })
})
