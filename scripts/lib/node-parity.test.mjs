import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { REPO_ROOT } from './paths.mjs'
import { readPinnedNode, refuseOnNodeMismatch, warnOnNodeMismatch } from './node-parity.mjs'

const pinned = readPinnedNode(REPO_ROOT)
const major = Number(pinned.split('.')[0])
const otherMajor = `${major + 2}.1.0`
const sameMajor = `${major}.0.1`

describe('Node major parity', () => {
  it('a different local major warns with both versions', () => {
    const lines = []
    warnOnNodeMismatch({ root: REPO_ROOT, actual: otherMajor, warn: (m) => lines.push(m) })
    expect(lines).toHaveLength(1)
    expect(lines[0]).toContain(pinned)
    expect(lines[0]).toContain(otherMajor)
  })

  it('the same major with another minor passes silently', () => {
    const lines = []
    warnOnNodeMismatch({ root: REPO_ROOT, actual: sameMajor, warn: (m) => lines.push(m) })
    expect(lines).toEqual([])
    expect(
      refuseOnNodeMismatch({ root: REPO_ROOT, actual: sameMajor, error: (m) => lines.push(m) }),
    ).toBe(true)
    expect(lines).toEqual([])
  })

  it('a gate refuses a different local major and names the fix', () => {
    const lines = []
    const ok = refuseOnNodeMismatch({
      root: REPO_ROOT,
      actual: otherMajor,
      error: (m) => lines.push(m),
    })
    expect(ok).toBe(false)
    expect(lines.join('\n')).toContain(`nvm install ${pinned}`)
    expect(lines.join('\n')).toContain(`nvm use ${pinned}`)
  })

  it('every gate script and the test config call the parity check', () => {
    const scripts = JSON.parse(
      readFileSync(new URL('../../package.json', import.meta.url), 'utf8'),
    ).scripts
    for (const name of ['verify:release', 'check:runner']) {
      if (!scripts[name]) continue
      const file = /scripts\/[\w./-]+\.mjs/.exec(scripts[name])?.[0]
      expect(file, `${name} runs a scripts/*.mjs file`).toBeTruthy()
      const source = readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8')
      expect(source, `${name} imports node-parity.mjs`).toMatch(/from '\.\/lib\/node-parity\.mjs'/)
      expect(source, `${name} refuses on mismatch`).toContain('refuseOnNodeMismatch(')
      // A gate that refuses only after its first step has already run on the wrong Node; a
      // later gate script (check:runner) must call it before its first step too.
      const body = source.slice(source.indexOf('function main('))
      const refuse = body.indexOf('refuseOnNodeMismatch(')
      const firstStep = Math.min(
        ...['parseBase(', 'mkdirSync(', 'snapshotWorkingTree(', 'runnerEnv(', 'runChecks(']
          .map((step) => body.indexOf(step))
          .filter((i) => i >= 0),
      )
      expect(refuse, `${name}: main() calls refuseOnNodeMismatch`).toBeGreaterThan(-1)
      expect(
        refuse < firstStep,
        `${name}: refuseOnNodeMismatch must run in main() before its first step (a new gate script must do the same)`,
      ).toBe(true)
      const statusAt = body.indexOf("'--status'")
      if (statusAt >= 0) {
        expect(refuse, `${name}: refuse comes after the --status branch`).toBeGreaterThan(statusAt)
      }
    }
    const config = readFileSync(new URL('../../vitest.config.ts', import.meta.url), 'utf8')
    expect(config).toContain('warnOnNodeMismatch(')
  })
})
