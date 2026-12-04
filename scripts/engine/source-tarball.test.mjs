import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { chmodSync, mkdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeEach, describe, expect, test } from 'vitest'
import { entries } from 'tar'
import { gunzipSync } from 'node:zlib'
import { installTempDir } from '../../src/test-support/temp-dir.ts'
import { buildSourceTarball } from './source-tarball.mjs'

const tempDir = installTempDir('q2-src-tarball-')
let root
let commit

const put = (rel, text) => {
  const p = join(root, rel)
  mkdirSync(join(p, '..'), { recursive: true })
  writeFileSync(p, text)
  return p
}
const git = (cwd, ...a) => execFileSync('git', ['-C', cwd, ...a], { encoding: 'utf8' }).trim()
const sha = (f) => createHash('sha256').update(readFileSync(f)).digest('hex')

beforeEach(async () => {
  root = tempDir()
  const src = join(root, '.engine-build/src')
  mkdirSync(src, { recursive: true })
  git(src, 'init', '-q')
  writeFileSync(join(src, 'upstream.c'), 'pinned\n')
  git(src, '-c', 'user.name=t', '-c', 'user.email=t@t', 'add', '.')
  git(src, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'pin')
  commit = git(src, 'rev-parse', 'HEAD')
  writeFileSync(join(src, 'upstream.c'), 'patched work tree\n')
  put('engine/UPSTREAM', `https://example.invalid/q2pro.git\n${commit}\n`)
  put('engine/patches/0001-x.patch', 'diff\n')
  chmodSync(put('engine/docker/build.sh', '#!/bin/sh\n'), 0o755)
  put('scripts/engine/build.mjs', 'build\n')
  put('scripts/engine/lib.mjs', 'lib\n')
})

const pack = (name) => buildSourceTarball({ root, version: '1.0.0', outDir: join(root, name) })

describe('buildSourceTarball', () => {
  test('two runs give the same SHA-256', async () => {
    expect(sha(await pack('a'))).toBe(sha(await pack('b')))
  })

  test('a touched file mtime does not change the tarball', async () => {
    const first = sha(await pack('a'))
    const old = new Date(2020, 1, 1)
    utimesSync(join(root, 'engine/patches/0001-x.patch'), old, old)
    expect(sha(await pack('b'))).toBe(first)
  })

  test('the tarball holds the pinned upstream tree, the patches and the build scripts', async () => {
    const file = await pack('a')
    const files = new Map()
    const meta = new Map()
    const p = 'q2pro-engine-source-1.0.0/'
    for await (const e of entries(new Uint8Array(gunzipSync(readFileSync(file))))) {
      files.set(e.path, await e.text())
      meta.set(e.path, e)
    }
    for (const e of meta.values()) {
      expect(e.mtime?.toISOString()).toBe('2000-01-01T00:00:00.000Z')
      expect([e.uid ?? 0, e.gid ?? 0]).toEqual([0, 0])
    }
    expect(meta.get(`${p}engine/patches/0001-x.patch`)?.mode & 0o777).toBe(0o644)
    // Windows file modes carry no executable bit.
    if (process.platform !== 'win32')
      expect(meta.get(`${p}engine/docker/build.sh`)?.mode & 0o777).toBe(0o755)
    expect(files.get(`${p}upstream/upstream.c`)?.trim()).toBe('pinned')
    expect(files.has(`${p}engine/patches/0001-x.patch`)).toBe(true)
    expect(files.has(`${p}scripts/engine/build.mjs`)).toBe(true)
    expect(files.has(`${p}scripts/engine/lib.mjs`)).toBe(true)
  })

  test('a missing upstream checkout is refused with the engine:build hint', async () => {
    rmSync(join(root, '.engine-build'), { recursive: true, force: true })
    await expect(pack('a')).rejects.toThrow('npm run engine:build')
  })
})
