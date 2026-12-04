import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { licenceManifestSchema } from '../shared/licences'
import { REPO_ROOT } from '../test-support/source-tree'

const read = (rel: string): string => readFileSync(join(REPO_ROOT, rel), 'utf-8')

const DOC = 'docs/licensing/integrated-player.md'
const STATUSES = ['cleared', 'open', 'not applicable']
const POINTS = ['L1', 'L2', 'L3', 'L4', 'L5', 'L6', 'L7', 'L8']

const manifest = licenceManifestSchema.parse(JSON.parse(read('resources/licenses/MANIFEST.json')))

const statusRows = (): Map<string, string[]> => {
  const rows = new Map<string, string[]>()
  for (const line of read(DOC).split('\n')) {
    const cells = line.split('|').map((c) => c.trim())
    if (/^L[1-8]$/.test(cells[1] ?? ''))
      rows.set(cells[1], [...(rows.get(cells[1]) ?? []), cells[2]])
  }
  return rows
}

describe('licensing doc', () => {
  it('gives every point L1–L8 a status', () => {
    const rows = statusRows()
    for (const point of POINTS) {
      const found = rows.get(point) ?? []
      expect(found, point).toHaveLength(1)
      expect(STATUSES, point).toContain(found[0])
    }
  })

  it('is named by every manifest clearance reference', () => {
    const doc = read(DOC)
    for (const entry of manifest) {
      const match = /^(.+)#(l[1-8])$/.exec(entry.clearedRef)
      expect(match, entry.id).not.toBeNull()
      expect(match?.[1]).toBe(DOC)
      expect(doc, entry.id).toContain(`<a id="${match?.[2]}"></a>`)
    }
  })

  it('clears a component only when its point is cleared', () => {
    const rows = statusRows()
    for (const entry of manifest.filter((e) => e.cleared)) {
      const point = entry.clearedRef.split('#')[1].toUpperCase()
      expect(rows.get(point)?.[0], entry.id).toBe('cleared')
    }
  })

  it('has the README point to the engine source archive', () => {
    const readme = read('README.md')
    expect(readme).toContain('q2pro-engine-source-')
    expect(readme).toContain(DOC)
  })
})
