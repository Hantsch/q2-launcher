import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { load } from 'js-yaml'
import { describe, expect, it } from 'vitest'
import { REPO_ROOT } from '../test-support/source-tree'

interface BuilderConfig {
  extends?: string
  files?: unknown
  extraResources?: { from: string; to: string; filter?: string[] }[]
}

const readConfig = (file: string): BuilderConfig =>
  load(readFileSync(join(REPO_ROOT, file), 'utf-8')) as BuilderConfig

/** extraResources as electron-builder resolves them: a config without its own inherits `extends`. */
const resolveExtraResources = (file: string): NonNullable<BuilderConfig['extraResources']> => {
  const config = readConfig(file)
  if (config.extraResources) return config.extraResources
  return config.extends ? resolveExtraResources(config.extends.replace(/^\.\//, '')) : []
}

describe('engine packaging', () => {
  it('the package carries the engine beside app.asar: three files, no debug build', () => {
    const files = readdirSync(REPO_ROOT).filter((f) => /^electron-builder.*\.yml$/.test(f))
    expect(files.length).toBeGreaterThan(0)
    for (const file of files) {
      const engine = resolveExtraResources(file).filter((e) =>
        e.from.startsWith('resources/engine'),
      )
      expect(engine, file).toEqual([
        {
          from: 'resources/engine',
          to: 'engine',
          filter: ['q2pro.js', 'q2pro.wasm', 'SOURCE.txt'],
        },
      ])
      expect(JSON.stringify(readConfig(file).files ?? []), file).not.toContain('resources/engine')
    }
    expect(existsSync(join(REPO_ROOT, 'electron-builder.yml'))).toBe(true)
  })
})
