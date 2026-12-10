import { readFileSync, readdirSync } from 'node:fs'
import { builtinModules } from 'node:module'
import { join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, test } from 'vitest'

const ROOT = fileURLToPath(new URL('../..', import.meta.url))
const SCAN_DIRS = ['src/test-support', 'scripts']
const SOURCE = /\.(?:[cm]?[jt]s|tsx)$/
// These two carry import statements inside fixture strings, not real imports.
const FIXTURE_SOURCES = new Set([
  'scripts/lib/declared-imports.test.mjs',
  'src/test-support/source-tree.test.ts',
])
const BUILTINS = new Set(builtinModules.map((name) => name.replace(/^node:/, '')))
const ALIAS = /^@(?:shared|main|renderer)\//
const SPECIFIER =
  /(?:^\s*\}\s*from\s+|^\s*(?:import|export)\b[^'";]*?\bfrom\s+|\bimport\s*\(\s*|\brequire\(\s*|^\s*import\s+)(['"])([^'"\n]+)\1/gm

function* walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules') continue
    const full = join(dir, entry.name)
    if (entry.isDirectory()) yield* walk(full)
    else if (SOURCE.test(entry.name)) yield full
  }
}

function packageName(specifier) {
  const parts = specifier.split('/')
  return specifier.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0]
}

describe('test support imports', () => {
  test('every package the test support imports is declared in package.json', () => {
    const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'))
    const declared = new Set([
      ...Object.keys(pkg.dependencies ?? {}),
      ...Object.keys(pkg.devDependencies ?? {}),
    ])
    const undeclared = new Set()
    for (const dir of SCAN_DIRS) {
      for (const file of walk(join(ROOT, dir))) {
        const rel = relative(ROOT, file).split(sep).join('/')
        if (FIXTURE_SOURCES.has(rel)) continue
        for (const [, , specifier] of readFileSync(file, 'utf8').matchAll(SPECIFIER)) {
          if (specifier.startsWith('.') || specifier.startsWith('node:') || ALIAS.test(specifier))
            continue
          const name = packageName(specifier)
          if (BUILTINS.has(name) || declared.has(name)) continue
          undeclared.add(`${name} (${rel})`)
        }
      }
    }
    expect([...undeclared]).toEqual([])
  })
})
