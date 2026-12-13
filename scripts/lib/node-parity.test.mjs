import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { REPO_ROOT } from './paths.mjs'
import { readPinnedNode, refuseOnNodeMismatch, warnOnNodeMismatch } from './node-parity.mjs'

const pinned = readPinnedNode(REPO_ROOT)
const major = Number(pinned.split('.')[0])
const otherMajor = `${major + 2}.1.0`
const [maj, min, pat] = pinned.split('.')
const patchPlusOne = `${maj}.${min}.${Number(pat) + 1}`

describe('Node major parity', () => {
  it('a different local major warns with both versions', () => {
    const lines = []
    warnOnNodeMismatch({ root: REPO_ROOT, actual: otherMajor, warn: (m) => lines.push(m) })
    expect(lines).toHaveLength(1)
    expect(lines[0]).toContain(pinned)
    expect(lines[0]).toContain(otherMajor)
  })

  it('a gate refuses Electron run as Node even when its Node version matches the pin', () => {
    const lines = []
    const ok = refuseOnNodeMismatch({
      root: REPO_ROOT,
      actual: pinned,
      electron: '43.8.4',
      error: (m) => lines.push(m),
    })
    expect(ok).toBe(false)
    expect(lines).toHaveLength(1)
    expect(lines[0]).toContain('Electron 43.8.4')
  })

  it('a gate refuses a patch-level mismatch', () => {
    const lines = []
    const ok = refuseOnNodeMismatch({
      root: REPO_ROOT,
      actual: patchPlusOne,
      error: (m) => lines.push(m),
    })
    expect(ok).toBe(false)
    expect(lines.join('\n')).toContain(patchPlusOne)
    expect(lines.join('\n')).toContain(pinned)
  })

  it('plain vitest stays silent on a patch-level mismatch', () => {
    const lines = []
    warnOnNodeMismatch({ root: REPO_ROOT, actual: patchPlusOne, warn: (m) => lines.push(m) })
    expect(lines).toEqual([])
  })

  it('a refusal names nvm, fnm and volta', () => {
    const lines = []
    refuseOnNodeMismatch({ root: REPO_ROOT, actual: otherMajor, error: (m) => lines.push(m) })
    const text = lines.join('\n')
    expect(text).toContain(`nvm install ${pinned} && nvm use ${pinned}`)
    expect(text).toContain(`fnm install ${pinned} && fnm use ${pinned}`)
    expect(text).toContain(`volta install node@${pinned}`)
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
      const afterRefuse = body.slice(refuse)
      const exitAt = afterRefuse.indexOf('process.exitCode = 1')
      expect(exitAt, `${name}: a false return sets process.exitCode = 1`).toBeGreaterThan(-1)
      expect(
        exitAt < afterRefuse.indexOf('return'),
        `${name}: process.exitCode = 1 comes before the early return`,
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
