// The steps `npm run check:runner` runs and the drift check against ci.yml's blocking runs (story 345).
import { blockingRuns } from './verify-release-plan.mjs'

const COMMANDS = [
  'npm audit --audit-level=high',
  'npm run format:check',
  'npm run typecheck',
  'npm run lint',
  'npm test',
]

export const CHECK_RUNNER_STEPS = COMMANDS.map((command) => ({
  label: command,
  gate: false,
  kind: 'npm',
  args: command.replace(/^npm /, '').split(' '),
}))

/** ci.yml's blocking runs against the steps: what only CI runs, what only check:runner runs, and whether the shared ones agree on order. */
export function checkRunnerDrift(ciDoc, steps) {
  const ci = blockingRuns([{ file: 'ci.yml', doc: ciDoc }]).map(({ run }) => run)
  const local = steps.map((step) => step.label)
  const ciOnly = ci.filter((run) => !local.includes(run))
  const localOnly = local.filter((label) => !ci.includes(label))
  const sameOrder =
    JSON.stringify(ci.filter((run) => local.includes(run))) ===
    JSON.stringify(local.filter((label) => ci.includes(label)))
  return { ciOnly, localOnly, sameOrder }
}
