// `npm run check:runner` - ci.yml's blocking checks, run under the environment GitHub's runner gives
// them (CI, TZ, a TEMP that is not its own realpath), so a PR's red unit step shows up before the push.
import { realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { CHECK_RUNNER_STEPS } from './lib/check-runner-plan.mjs'
import { refuseOnNodeMismatch } from './lib/node-parity.mjs'
import { REPO_ROOT } from './lib/paths.mjs'
import { runnerEnv, runNpm } from './lib/runner-env.mjs'
import { runPhase } from './lib/verify-release-plan.mjs'

export function runChecks({ steps, env, cwd, spawnNpm, log = console.log }) {
  return runPhase('check:runner', steps, (step) => spawnNpm(step.args, { cwd, env }) === 0, {
    log,
    title: 'check:runner',
  })
}

export function exitCodeFor(results) {
  return results.some((result) => result.status !== 'passed') ? 1 : 0
}

function main() {
  if (!refuseOnNodeMismatch({ root: REPO_ROOT })) {
    process.exitCode = 1
    return
  }
  const env = runnerEnv(join(tmpdir(), 'q2-launcher-check-runner'))
  const cwd = realpathSync.native(REPO_ROOT)
  const results = runChecks({ steps: CHECK_RUNNER_STEPS, env, cwd, spawnNpm: runNpm })
  console.log('\ncheck:runner summary')
  for (const { label, status, seconds } of results) {
    console.log(`  ${status.padEnd(7)} ${label}${seconds === undefined ? '' : ` (${seconds}s)`}`)
  }
  process.exitCode = exitCodeFor(results)
}

if (
  process.argv[1] &&
  realpathSync.native(process.argv[1]) === realpathSync.native(fileURLToPath(import.meta.url))
) {
  main()
}
