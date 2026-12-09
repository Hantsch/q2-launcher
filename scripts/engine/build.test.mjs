import { mkdirSync, mkdtempSync, existsSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, test, vi } from 'vitest'
import { daemonPath, runEngineBuild } from './build.mjs'
import { engineInputKey, storeEngine } from './engine-cache.mjs'
import { ARTEFACTS, formatSourceInfo, sha256 } from './source-info.mjs'

const write = (path, text) => {
  mkdirSync(join(path, '..'), { recursive: true })
  writeFileSync(path, text)
}

function fakeRoot() {
  const root = mkdtempSync(join(tmpdir(), 'engine-build-root-'))
  write(join(root, 'engine/UPSTREAM'), 'repo https://example.invalid/q2pro.git\ncommit abc\n')
  write(join(root, 'engine/docker/Dockerfile'), `FROM emsdk@sha256:${'0'.repeat(64)}\n`)
  write(join(root, 'engine/docker/build.sh'), 'true\n')
  return root
}

function seedEntry(cacheDir, key) {
  const src = mkdtempSync(join(tmpdir(), 'engine-build-src-'))
  for (const f of ARTEFACTS) write(join(src, f), `bytes of ${f}`)
  write(
    join(src, 'SOURCE.txt'),
    formatSourceInfo({
      repo: 'r',
      commit: 'c',
      patches: [],
      emsdk: `emsdk@sha256:${'0'.repeat(64)}`,
      artefacts: Object.fromEntries(ARTEFACTS.map((f) => [f, sha256(`bytes of ${f}`)])),
    }),
  )
  write(join(src, 'COPYING'), 'licence')
  write(join(src, 'git/HEAD'), 'ref')
  storeEngine(cacheDir, key, {
    artefactDir: src,
    licenceFile: join(src, 'COPYING'),
    upstreamGitDir: join(src, 'git'),
  })
}

describe('engine build cache', () => {
  test('a matching cache entry restores the engine without calling docker', () => {
    const root = fakeRoot()
    const cacheDir = mkdtempSync(join(tmpdir(), 'engine-build-cache-'))
    seedEntry(cacheDir, engineInputKey(root, 'O2'))
    const docker = vi.fn()
    const result = runEngineBuild(['--opt=O2'], { root, docker, cacheDir })
    expect(result.restored).toBe(true)
    expect(docker).not.toHaveBeenCalled()
    expect(existsSync(join(root, 'resources/engine/q2pro.wasm'))).toBe(true)
  })

  test('a cache miss with Docker unreachable fails naming Docker and writes no engine', () => {
    const root = fakeRoot()
    const cacheDir = mkdtempSync(join(tmpdir(), 'engine-build-cache-'))
    const docker = vi.fn(() => ({ status: 1 }))
    expect(() => runEngineBuild(['--opt=O2'], { root, docker, cacheDir })).toThrow(/Docker/)
    expect(docker.mock.calls.map((c) => c[0])).toEqual([['info']])
    expect(existsSync(join(root, 'resources/engine/q2pro.wasm'))).toBe(false)
  })

  test('a debug build ignores a seeded entry and still checks Docker', () => {
    const root = fakeRoot()
    const cacheDir = mkdtempSync(join(tmpdir(), 'engine-build-cache-'))
    seedEntry(cacheDir, engineInputKey(root, 'O2'))
    const docker = vi.fn(() => ({ status: 1 }))
    expect(() => runEngineBuild(['--opt=O0', '--debug'], { root, docker, cacheDir })).toThrow(
      /Docker/,
    )
    expect(docker).toHaveBeenCalledWith(['info'])
  })
})

describe('engine build bind mounts', () => {
  test('without a daemon-side root a bind source is the local path', () => {
    expect(daemonPath('/mnt/c/repo/.engine-build', '/mnt/c/repo', undefined)).toBe(
      '/mnt/c/repo/.engine-build',
    )
  })

  test('a path inside the checkout is rebased onto the daemon-side root', () => {
    expect(daemonPath('/mnt/c/repo/engine/cross', '/mnt/c/repo', '/c/repo/')).toBe(
      '/c/repo/engine/cross',
    )
    expect(daemonPath('/mnt/c/repo', '/mnt/c/repo', '/c/repo')).toBe('/c/repo')
  })

  test('a path outside the checkout is left alone', () => {
    expect(daemonPath('/mnt/c/patches', '/mnt/c/repo', '/c/repo')).toBe('/mnt/c/patches')
  })
})
