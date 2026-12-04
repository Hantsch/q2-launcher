import { readFileSync } from 'node:fs'
import yaml from 'js-yaml'
import { describe, expect, test } from 'vitest'
import { buildLinuxWorkflowText } from './lib/build-linux-workflow.mjs'

const SHA = 'a'.repeat(40)
const release = readFileSync('.github/workflows/release.yml', 'utf-8')

describe('buildLinuxWorkflowText', () => {
  test('substitutes the planned version and the checked sha; no needs. is left', () => {
    const text = buildLinuxWorkflowText(release, '9.9.9', SHA)
    expect(text).toContain(`GUARDED_SHA: ${SHA}`)
    expect(text).toContain('release/9.9.9/')
    expect(text).not.toContain('needs.')
  })

  test('the AppImage build runs after the engine build it downloads from, both on the local tree', () => {
    const { jobs } = yaml.load(buildLinuxWorkflowText(release, '9.9.9', SHA))
    expect(Object.keys(jobs)).toEqual(['build-engine', 'build-linux'])
    expect(jobs['build-engine'].needs).toBeUndefined()
    expect(jobs['build-linux'].needs).toEqual(['build-engine'])
    for (const [name, job] of Object.entries(jobs)) {
      expect(job.if, name).toBeUndefined()
      const checkout = job.steps.find((s) => s.uses?.startsWith('actions/checkout@'))
      expect(checkout.with?.ref, name).toBeUndefined()
    }
    const upload = jobs['build-engine'].steps.find((s) => s.with?.name === 'engine')
    expect(upload.with.path).toContain('release/9.9.9/q2pro-engine-source-9.9.9.tar.gz')
  })

  test('any other needs. reference still throws', () => {
    const other = release.replace('needs.plan.outputs.sha', 'needs.plan.outputs.other')
    expect(() => buildLinuxWorkflowText(other, '9.9.9', SHA)).toThrow(/besides the version and sha/)
  })
})
