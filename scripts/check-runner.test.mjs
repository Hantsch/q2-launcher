import { realpathSync } from 'node:fs'
import { join } from 'node:path'
import * as prettier from 'prettier'
import { describe, expect, it } from 'vitest'
import { makeTempDirSync, removeTempDir } from '../src/test-support/temp-dir.ts'
import { CHECK_RUNNER_STEPS, checkRunnerDrift } from './lib/check-runner-plan.mjs'
import { REPO_ROOT } from './lib/paths.mjs'
import { runnerEnv } from './lib/runner-env.mjs'
import { loadWorkflow } from './lib/workflow-yaml.mjs'
import { exitCodeFor, runChecks } from './check-runner.mjs'

const ciDoc = (runs) => ({
  on: { pull_request: {} },
  jobs: { unit: { steps: runs.map((run) => ({ run })) } },
})
const labels = CHECK_RUNNER_STEPS.map((step) => step.label)

describe('check:runner', () => {
  it("check:runner runs exactly the blocking steps of ci.yml in ci.yml's order", () => {
    expect(checkRunnerDrift(loadWorkflow('ci.yml'), CHECK_RUNNER_STEPS)).toEqual({
      ciOnly: [],
      localOnly: [],
      sameOrder: true,
    })
  })

  it('a step added to ci.yml and missing from check:runner is reported', () => {
    const added = checkRunnerDrift(ciDoc([...labels, 'npm run brand-new-gate']), CHECK_RUNNER_STEPS)
    expect(added.ciOnly).toEqual(['npm run brand-new-gate'])
    const removed = checkRunnerDrift(ciDoc(labels.slice(1)), CHECK_RUNNER_STEPS)
    expect(removed.localOnly).toEqual([labels[0]])
  })

  it('every step runs from the canonical repo root with the runner environment', async () => {
    const scratch = makeTempDirSync('check-runner-')
    try {
      const env = runnerEnv(scratch)
      const calls = []
      runChecks({
        steps: CHECK_RUNNER_STEPS,
        env,
        cwd: realpathSync.native(REPO_ROOT),
        spawnNpm: (args, opts) => (calls.push({ args, ...opts }), 0),
        log: () => {},
      })
      expect(calls).toHaveLength(CHECK_RUNNER_STEPS.length)
      for (const call of calls) {
        expect(call.cwd).toBe(realpathSync.native(REPO_ROOT))
        expect(call.env).toBe(env)
        expect(call.env).toMatchObject({ CI: 'true', TZ: 'UTC' })
      }
      if (process.platform === 'win32') expect(env.TEMP).toBe(env.TMP)
    } finally {
      await removeTempDir(scratch)
    }
  })

  it('a red step fails check:runner and the remaining steps still run', () => {
    const run = (failing) =>
      runChecks({
        steps: CHECK_RUNNER_STEPS,
        env: {},
        cwd: REPO_ROOT,
        spawnNpm: (args) => (failing && args.join(' ') === 'run format:check' ? 1 : 0),
        log: () => {},
      })
    const results = run(true)
    expect(results.map((r) => r.status)).toEqual(['passed', 'FAILED', 'passed', 'passed', 'passed'])
    expect(exitCodeFor(results)).toBe(1)
    expect(exitCodeFor(run(false))).toBe(0)
  })

  it("an unformatted story file fails check:runner's format step", async () => {
    const filepath = join(REPO_ROOT, 'docs/requirements/999-probe.md')
    const config = await prettier.resolveConfig(filepath)
    const info = await prettier.getFileInfo(filepath, {
      ignorePath: join(REPO_ROOT, '.prettierignore'),
    })
    expect(info.ignored).toBe(false)
    expect(await prettier.check('#  Probe\n\n\n* a\n', { ...config, filepath })).toBe(false)
  })
})
