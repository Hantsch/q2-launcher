import { spawnSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, expect, test } from 'vitest'
import { installTempDir } from '../src/test-support/temp-dir.ts'
import { probeDocker, runDoctor } from './doctor.mjs'
import { REPO_ROOT, sha256File } from './engine/data.mjs'
import { engineInputKey, storeEngine } from './engine/engine-cache.mjs'
import { formatSourceInfo, sha256 } from './engine/source-info.mjs'

const ok = (detail = 'fine') => ({ ok: true, detail })
const missing = (detail = 'gone') => ({ ok: false, detail })
const run = (over) =>
  runDoctor({
    probes: { node: () => ok(), docker: () => ok(), data: () => ok(), engine: () => ok(), ...over },
  })

describe('doctor', () => {
  const work = installTempDir('q2l-doctor-')

  test('doctor prints one line per prerequisite: Node, Docker, shareware data, engine cache', () => {
    const { lines, exitCode } = run()
    expect(exitCode).toBe(0)
    expect(lines.map((l) => l.split(':')[0])).toEqual([
      'Node',
      'Docker daemon',
      'Shareware data',
      'Engine cache',
    ])
    expect(lines.every((l) => l.includes(': ok'))).toBe(true)
  })

  test('a Node off the pin or missing shareware data exits 1 and names it', () => {
    const node = run({
      node: () => ({ ...missing('running 20.0.0, pinned 24.22.1'), pinned: '24.22.1' }),
    })
    expect(node.exitCode).toBe(1)
    expect(node.lines[0]).toMatch(/^Node: MISSING.*20\.0\.0.*nvm.*fnm.*volta/)
    const data = run({ data: () => missing('C:/cache') })
    expect(data.exitCode).toBe(1)
    expect(data.lines[2]).toMatch(/^Shareware data: MISSING.*C:\/cache.*npm run engine:data/)
  })

  test('an engine cache miss without Docker exits 3 and names Docker', () => {
    const { lines, exitCode } = run({ docker: () => missing(), engine: () => missing('key abc') })
    expect(exitCode).toBe(3)
    expect(lines[1]).toMatch(/Docker daemon: MISSING.*engine rebuild.*verify:linux.*Docker Desktop/)
    expect(lines[3]).toMatch(/Engine cache: MISSING.*key abc.*npm run engine:build/)
  })

  test('Docker down is fine while the engine cache hits', () => {
    const { lines, exitCode } = run({ docker: () => missing() })
    expect(exitCode).toBe(0)
    expect(lines[1]).toContain('Docker daemon: MISSING')
  })

  test('the Docker probe is bounded by a timeout', () => {
    let seen
    const result = probeDocker((cmd, args, options) => {
      seen = { cmd, args, options }
      return { error: new Error('ETIMEDOUT'), status: null }
    })
    expect(seen.cmd).toBe('docker')
    expect(seen.options.timeout).toBeLessThanOrEqual(15000)
    expect(result.ok).toBe(false)
  })

  test('doctor runs under a write-denying permission model and never downloads', () => {
    const dir = work()
    const put = (path, data) => {
      mkdirSync(dirname(path), { recursive: true })
      writeFileSync(path, data)
    }
    // engine cache holding a valid entry for the repo's current inputs
    const cache = join(dir, 'engine-cache')
    const js = Buffer.from('js')
    const wasm = Buffer.from('wasm')
    const built = join(dir, 'built')
    put(join(built, 'q2pro.js'), js)
    put(join(built, 'q2pro.wasm'), wasm)
    put(
      join(built, 'SOURCE.txt'),
      formatSourceInfo({
        repo: 'r',
        commit: 'a'.repeat(40),
        patches: [],
        emsdk: 'e',
        artefacts: { 'q2pro.js': sha256(js), 'q2pro.wasm': sha256(wasm) },
      }),
    )
    put(join(dir, 'COPYING'), 'GPL')
    put(join(dir, 'git', 'HEAD'), 'ref')
    mkdirSync(cache)
    storeEngine(cache, engineInputKey(REPO_ROOT, 'O2'), {
      artefactDir: built,
      licenceFile: join(dir, 'COPYING'),
      upstreamGitDir: join(dir, 'git'),
    })
    // shareware data fixture and its lock
    const data = join(dir, 'data')
    put(join(data, 'baseq2', 'pak0.pak'), 'pak bytes')
    const lock = {
      archive: { url: 'https://example.invalid/a', sha256: 'a1' },
      pak0: { sha256: sha256(Buffer.from('pak bytes')) },
    }
    put(join(data, 'data.lock.json'), JSON.stringify(lock))
    const lockPath = join(dir, 'lock.json')
    put(lockPath, JSON.stringify(lock))
    expect(sha256File(join(data, 'baseq2', 'pak0.pak'))).toBe(lock.pak0.sha256)

    const result = spawnSync(
      process.execPath,
      ['--permission', '--allow-fs-read=*', '--allow-child-process', 'scripts/doctor.mjs'],
      {
        cwd: REPO_ROOT,
        encoding: 'utf8',
        env: {
          ...process.env,
          PATH: dirname(process.execPath),
          Q2L_ENGINE_CACHE: cache,
          Q2L_ENGINE_DATA: data,
          Q2L_ENGINE_DATA_LOCK: lockPath,
        },
      },
    )
    expect(result.stderr).not.toContain('ERR_ACCESS_DENIED')
    expect(result.stdout).toMatch(/Shareware data: ok/)
    expect(result.stdout).toMatch(/Engine cache: ok/)
    expect([0, 1]).toContain(result.status)
  })
})
