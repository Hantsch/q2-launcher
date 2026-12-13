// Decides whether a change needs the engine lane and whether the lane's jobs add up to a pass, so
// the workflow's required rollup stays green for a PR that never touched the engine. (story 387)
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

export const ENGINE_LANE_PATHS = [
  'engine/',
  'scripts/engine/',
  'tests/engine/',
  '.github/workflows/engine.yml',
]

export function touchesEngine(files) {
  return files.some((file) =>
    ENGINE_LANE_PATHS.some((p) => (p.endsWith('/') ? file.startsWith(p) : file === p)),
  )
}

export function laneVerdict({ changes, changed, build, test }) {
  if (changes !== 'success') return { ok: false, reason: `changes job did not pass: ${changes}` }
  if (changed === 'false')
    return { ok: true, reason: 'engine lane skipped: no engine paths changed' }
  for (const [job, result] of [
    ['build', build],
    ['test', test],
  ]) {
    if (result !== 'success') return { ok: false, reason: `${job} job did not pass: ${result}` }
  }
  return { ok: true, reason: 'engine lane green' }
}

function main(argv, env) {
  const [command, base, head] = argv
  if (command === 'changed') {
    const out = execFileSync('git', ['diff', '--name-only', `${base}...${head}`], {
      encoding: 'utf8',
    })
    const files = out.split('\n').filter(Boolean)
    console.log(`engine=${touchesEngine(files)}`)
    return 0
  }
  if (command === 'verdict') {
    const { ok, reason } = laneVerdict({
      changes: env.CHANGES_RESULT,
      changed: env.ENGINE_CHANGED,
      build: env.BUILD_RESULT,
      test: env.TEST_RESULT,
    })
    console.log(reason)
    return ok ? 0 : 1
  }
  console.error('usage: lane-ci.mjs changed <base> <head> | verdict')
  return 2
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  process.exit(main(process.argv.slice(2), process.env))
}
