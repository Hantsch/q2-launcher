import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { resolveEngineInputs } from '../../spikes/lib/engine-launch.mjs'
import { installTempDir } from '../../src/test-support/temp-dir.ts'

const fail = (message) => {
  throw new Error(message)
}

function withPak(dir) {
  mkdirSync(join(dir, 'baseq2'), { recursive: true })
  writeFileSync(join(dir, 'baseq2', 'pak0.pak'), 'PACK')
  return dir
}

describe('engine inputs', () => {
  const tempDir = installTempDir('q2l-engine-inputs-')
  let root
  let engineDir
  let cacheDir

  beforeEach(() => {
    root = tempDir()
    engineDir = join(root, 'engine')
    cacheDir = join(root, 'cache')
    mkdirSync(engineDir)
    mkdirSync(cacheDir)
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  const withEngine = () => {
    for (const file of ['q2pro.js', 'q2pro.wasm']) writeFileSync(join(engineDir, file), '')
  }

  test('a missing engine artefact fails with a pointer to npm run engine:build', () => {
    withPak(cacheDir)

    expect(() => resolveEngineInputs(fail, { allowRetail: false, engineDir, cacheDir })).toThrow(
      /q2pro\.js is missing - run npm run engine:build/,
    )
  })

  test('a missing shareware cache fails with a pointer to npm run engine:data', () => {
    withEngine()

    expect(() => resolveEngineInputs(fail, { allowRetail: false, engineDir, cacheDir })).toThrow(
      /no shareware cache at .* - run npm run engine:data/,
    )
  })

  test('without retail data the shareware cache is used even when Q2L_SPIKE_Q2DIR is set', () => {
    withEngine()
    withPak(cacheDir)
    vi.stubEnv('Q2L_SPIKE_Q2DIR', withPak(join(root, 'retail')))

    const inputs = resolveEngineInputs(fail, { allowRetail: false, engineDir, cacheDir })

    expect(inputs.retailDir).toBeNull()
    expect(inputs.dataDir).toBe(cacheDir)
    expect(inputs.paks).toEqual([join(cacheDir, 'baseq2', 'pak0.pak')])
  })
})
