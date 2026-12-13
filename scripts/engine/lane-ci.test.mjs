import { describe, expect, test } from 'vitest'
import { laneVerdict, touchesEngine } from './lane-ci.mjs'

describe('engine lane CI logic', () => {
  test('a PR touching engine or scripts/engine runs the lane, one touching only src does not', () => {
    expect(touchesEngine(['src/main/index.ts', 'engine/UPSTREAM'])).toBe(true)
    expect(touchesEngine(['scripts/engine/build.mjs'])).toBe(true)
    expect(touchesEngine(['tests/engine/smoke.test.ts'])).toBe(true)
    expect(touchesEngine(['.github/workflows/engine.yml'])).toBe(true)
    expect(touchesEngine(['src/main/index.ts', 'scripts/other.mjs', 'docs/engine/x.md'])).toBe(
      false,
    )
    expect(touchesEngine([])).toBe(false)
  })

  test('the rollup passes a skipped lane and a green lane only', () => {
    const skipped = { changes: 'success', changed: 'false', build: 'skipped', test: 'skipped' }
    expect(laneVerdict(skipped).ok).toBe(true)
    expect(laneVerdict({ ...skipped, changed: 'true', build: 'success', test: 'success' }).ok).toBe(
      true,
    )
    for (const bad of ['failure', 'cancelled', 'skipped']) {
      const ran = { changes: 'success', changed: 'true', build: 'success', test: 'success' }
      const build = laneVerdict({ ...ran, build: bad })
      expect(build.ok).toBe(false)
      expect(build.reason).toContain('build')
      const test = laneVerdict({ ...ran, test: bad })
      expect(test.ok).toBe(false)
      expect(test.reason).toContain('test')
    }
  })

  test('a failed changes job fails the rollup', () => {
    for (const changes of ['failure', 'cancelled', 'skipped']) {
      const verdict = laneVerdict({ changes, changed: 'false', build: 'skipped', test: 'skipped' })
      expect(verdict.ok).toBe(false)
      expect(verdict.reason).toContain('changes')
    }
  })
})
