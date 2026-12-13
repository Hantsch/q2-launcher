import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { REPO_ROOT } from './paths.mjs'

// Reads living docs, so it runs in the docs lane (`*.docs.test.*`), not the unit lane.
describe('Electron-as-Node workarounds', () => {
  it('no script or living doc runs the repo under Electron as Node', () => {
    const skipDirs = new Set(['node_modules', '.git'])
    const datedRecords = ['requirements', 'sprints', 'architecture', 'reviews', 'asks'].map(
      (d) => `docs/${d}/`,
    )
    // The guard itself names the variable; repo-hygiene measures Electron's bundled Node and runs no gate.
    const skipFiles = new Set(['scripts/lib/node-parity.mjs', 'scripts/lib/node-parity.test.mjs'])
    const allowed = new Set(['scripts/repo-hygiene.test.mjs'])
    const scriptExt = /\.(mjs|js|ts|cjs|ps1|sh|cmd)$/
    const bad = [/ELECTRON_RUN_AS_NODE\s*[=:]\s*['"]?1/, /\b(PATH|node)[ -]shim\b/i]
    const files = []
    const walk = (dir) => {
      for (const entry of readdirSync(join(REPO_ROOT, dir), { withFileTypes: true })) {
        if (skipDirs.has(entry.name)) continue
        const rel = `${dir}/${entry.name}`
        if (entry.isDirectory()) walk(rel)
        else if (
          dir.startsWith('scripts') ? scriptExt.test(entry.name) : entry.name.endsWith('.md')
        )
          files.push(rel)
      }
    }
    walk('scripts')
    walk('docs')
    const hits = []
    for (const rel of files) {
      if (skipFiles.has(rel) || allowed.has(rel) || datedRecords.some((p) => rel.startsWith(p)))
        continue
      readFileSync(join(REPO_ROOT, rel), 'utf8')
        .split(/\r?\n/)
        .forEach((line, i) => {
          if (bad.some((re) => re.test(line))) hits.push(`${rel}:${i + 1}: ${line.trim()}`)
        })
    }
    expect(hits, `a gate runs under the pinned Node, never a shim:\n${hits.join('\n')}`).toEqual([])
  })
})
