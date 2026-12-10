import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { makeTempDirSync } from '../../src/test-support/temp-dir.ts'
import { BUILD_MODE_FILE, buildModePlugin, readBuildMode } from './build-mode.mjs'

const roots = []
const tempRoot = () => {
  const root = makeTempDirSync('build-mode-')
  roots.push(root)
  mkdirSync(join(root, 'out', 'main'), { recursive: true })
  return root
}

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

describe('build mode marker', () => {
  it('the build plugin writes the mode into build-mode.json', () => {
    const emitted = []
    buildModePlugin('development').generateBundle.call({ emitFile: (file) => emitted.push(file) })
    expect(emitted).toEqual([
      { type: 'asset', fileName: BUILD_MODE_FILE, source: '{"mode":"development"}' },
    ])
  })

  it('readBuildMode reads the marker back and is null without one', () => {
    const root = tempRoot()
    expect(readBuildMode(root)).toBeNull()
    writeFileSync(join(root, 'out', 'main', BUILD_MODE_FILE), '{"mode":"production"}')
    expect(readBuildMode(root)).toBe('production')
    writeFileSync(join(root, 'out', 'main', BUILD_MODE_FILE), '{nope')
    expect(readBuildMode(root)).toBeNull()
  })
})
