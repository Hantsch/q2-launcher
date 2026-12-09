// Runs every flow under scripts/flows/ once, each against a freshly seeded fixture, and exits 1 if
// any failed. This is the profile's `e2e-all` (.claude/ai-scrum.md): the sprint's regression gate.
// `ui:verify` only screenshots and audits screens; the flows are what caught S18's cross-story
// regression. Each flow runs in its own process, so one crash cannot take the rest down.
//
// Flows listed in scripts/flows/quarantine.json are expected to fail and do not break the run; see
// lib/flow-gate.mjs for the rules.
//
// Takes the machine-wide run lock (scripts/lib/run-lock.mjs) shared with verify:release and verify:linux.
//
// Usage: `npm run ui:flows [-- <flow>... --affected[=<ref>] --tier=smoke|full --shard=i/n --timeout=<seconds> --repeat=<n> --parallel=<n> --no-confirm]`
//   <flow>...         run only these flows; a name or a scripts/flows/<name>.mjs path
//   --affected[=<ref>] also run the flows the diff against <ref> (default HEAD) plus untracked
//                     files can break; with nothing named and nothing affected, nothing runs
//   --shard=i/n      run the i-th of n round-robin slices of the (selected) flows
//   --timeout=<s>    kill a flow that runs longer than s seconds (default 300) and count it failed
//   --tier=smoke|full run the smoke flows of scripts/flows/areas.json, or every flow; not with
//                    flow names or --affected, composes with the flags below
//   --repeat=<n>     run every selected flow n times in a row (default 1), each on a fresh seed
//   --no-confirm     skip the confirmation pass that re-runs only the failed flows once; a flow
//                    that then passes is reported as flaky and still fails the run (the pass
//                    is also skipped with --repeat > 1)
//   --parallel=<n>   split the selected flows over n child runs of this script, each with its own
//                    output root (<UI_VERIFY_ROOT>/shard-<i>), then run the pinned flows
//                    (lib/flow-parallel.mjs: fixed ports, window focus) serially here; the
//                    children's lines are prefixed `[<i>]` and their results merged into one summary
//
// Seam for the parallel runner, never set by hand: with Q2L_UI_FLOWS_REPORT=<file> the gate result
// is also written to that file as JSON, which is how a parent reads its children's outcomes.
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { createInterface } from 'node:readline'
import {
  confirmFailures,
  currentSprint,
  exitStatus,
  parseFlowArgs,
  planFlows,
  repeatFlows,
  runGate,
  selectShard,
  summaryLines,
} from './lib/flow-gate.mjs'
import {
  mergeResults,
  partitionFlows,
  planLines,
  shardRootName,
  unreportedResult,
} from './lib/flow-parallel.mjs'
import { ensureBuild, HarnessError } from './lib/harness.mjs'
import { acquireRunLock } from './lib/run-lock.mjs'
import { selectAffected, tierFlows, validateTiers } from './lib/flow-select.mjs'
import { loadFlowTree } from './lib/flow-tree.mjs'
import { REPO_ROOT, UI_VERIFY_ROOT } from './lib/paths.mjs'

function run(script, args) {
  return spawnSync(process.execPath, [join(REPO_ROOT, 'scripts', script), ...args], {
    cwd: REPO_ROOT,
    stdio: 'inherit',
  }).status
}

const DEFAULT_TIMEOUT_SECONDS = 300
const USAGE =
  'usage: npm run ui:flows [-- <flow|scripts/flows/<flow>.mjs>... --affected[=<ref>] --tier=smoke|full --shard=i/n --timeout=<seconds> --repeat=<n> --parallel=<n> --no-confirm]  (1 <= i <= n, timeout > 0, n >= 1)'

// A surviving Electron would make the next flow fail with "another instance is already running",
// so the whole tree goes, and the caller awaits it.
function killTree(child) {
  if (process.platform === 'win32') {
    return new Promise((resolve) => {
      spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' }).on(
        'close',
        resolve,
      )
    })
  }
  try {
    process.kill(-child.pid, 'SIGKILL')
  } catch {
    // already gone
  }
  return Promise.resolve()
}

/** Runs a script in its own process; resolves `{ status, timedOut }` once the whole tree is gone. */
function runTimed(script, args, timeoutSeconds) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [join(REPO_ROOT, 'scripts', script), ...args], {
      cwd: REPO_ROOT,
      stdio: 'inherit',
      detached: process.platform !== 'win32',
    })
    let timedOut = false
    const timer = setTimeout(async () => {
      timedOut = true
      await killTree(child)
    }, timeoutSeconds * 1000)
    child.on('error', () => {
      clearTimeout(timer)
      resolve({ status: 1, timedOut: false })
    })
    child.on('exit', (status) => {
      clearTimeout(timer)
      resolve({ status, timedOut })
    })
  })
}

function usageError(problems = []) {
  for (const problem of problems) console.error(problem)
  console.error(USAGE)
  process.exit(1)
}

function gitLines(args) {
  const result = spawnSync('git', args, { cwd: REPO_ROOT, encoding: 'utf8' })
  if (result.status !== 0) usageError([`git ${args.join(' ')} failed: ${result.stderr.trim()}`])
  return result.stdout.split(/\r?\n/).filter((line) => line !== '')
}

function listDirs(dir) {
  return existsSync(dir) ? readdirSync(dir) : []
}

/**
 * Runs one group of flows as a child of this script under its own output root; resolves the
 * child's gate result (read from its report) and exit status. Every output line is forwarded
 * with the shard index in front, so concurrent children stay tellable apart.
 */
function runChild(index, names, { timeoutSeconds, repeat }, suffix = '') {
  // Each pass has its own root and starts without a report, so a child that dies silently can
  // never be read as an earlier pass's result.
  const root = join(UI_VERIFY_ROOT, `${shardRootName(index)}${suffix}`)
  const report = join(root, 'flows-report.json')
  mkdirSync(root, { recursive: true })
  rmSync(report, { force: true })
  const label = `shard ${index}`
  return new Promise((resolve) => {
    const child = spawn(
      process.execPath,
      [
        join(REPO_ROOT, 'scripts', 'flows-all.mjs'),
        ...names,
        `--timeout=${timeoutSeconds}`,
        `--repeat=${repeat}`,
        '--no-confirm',
      ],
      {
        cwd: REPO_ROOT,
        env: { ...process.env, Q2L_UI_VERIFY_ROOT: root, Q2L_UI_FLOWS_REPORT: report },
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    )
    const forward = (stream, write) =>
      new Promise((done) =>
        createInterface({ input: stream, crlfDelay: Infinity })
          .on('line', (line) => write(`[${index}] ${line}`))
          .on('close', done),
      )
    const drained = Promise.all([
      forward(child.stdout, (line) => console.log(line)),
      forward(child.stderr, (line) => console.error(line)),
    ])
    const finish = (status) => {
      drained.then(() => {
        let result = null
        try {
          result = JSON.parse(readFileSync(report, 'utf8'))
        } catch {
          // no report: the child died before its summary
        }
        resolve({ status, result: result ?? unreportedResult(names, label, status) })
      })
    }
    child.on('error', () => finish(1))
    child.on('exit', (status) => finish(status))
  })
}

async function main() {
  const flowsDir = join(REPO_ROOT, 'scripts', 'flows')
  const known = readdirSync(flowsDir)
    .filter((file) => file.endsWith('.mjs'))
    .map((file) => file.slice(0, -'.mjs'.length))
    .sort()
  const parsed = parseFlowArgs(process.argv.slice(2), known, DEFAULT_TIMEOUT_SECONDS)
  if (parsed.errors.length > 0) usageError(parsed.errors)
  const { timeoutSeconds, repeat, shard, parallel } = parsed
  let picks = []
  let tierNames = []
  if (parsed.tier) {
    const { tiers } = loadFlowTree()
    const problems = validateTiers(tiers, known)
    if (problems.length > 0) usageError(problems)
    tierNames = tierFlows(tiers, parsed.tier, known)
  }
  if (parsed.affected) {
    const ref = parsed.affected.ref ?? 'HEAD'
    const changedFiles = [
      ...gitLines(['-c', 'core.quotepath=false', 'diff', '--name-only', '--no-renames', ref]),
      ...gitLines(['-c', 'core.quotepath=false', 'ls-files', '--others', '--exclude-standard']),
    ]
    const tree = loadFlowTree()
    picks = selectAffected({
      changedFiles,
      flows: tree.flows,
      rendererFiles: tree.rendererFiles,
      areas: tree.areas,
    })
  }
  const plan = planFlows({
    named: parsed.named,
    affected: parsed.affected,
    picks,
    known,
    tier: parsed.tier,
    tierNames,
  })
  for (const pick of plan.added) {
    console.log(`affected: ${pick.flow} (${pick.reasons.join('; ')})`)
  }
  if (plan.names.length === 0) {
    console.log(
      'no flows named and none affected by the change: nothing a flow can break, nothing to run (exit 0)',
    )
    return
  }
  const selected = shard ? selectShard(plan.names, shard.index, shard.count) : plan.names
  await acquireRunLock({ command: `npm run ui:flows ${process.argv.slice(2).join(' ')}`.trim() })
  // The build is repaired here, once, before any seed, flow or shard child starts; every process
  // spawned below inherits the flag and only checks, so no child rewrites out/ under another
  // child's running app. A shard child arrives with the flag already set and only checks too.
  try {
    ensureBuild()
  } catch (error) {
    if (!(error instanceof HarnessError)) throw error
    console.error(`ui:flows: ${error.message} (nothing was run)`)
    process.exitCode = 1
    return
  }
  process.env.Q2L_BUILD_ENSURED = '1'
  const entries = JSON.parse(readFileSync(join(flowsDir, 'quarantine.json'), 'utf8'))
  const sprintsDir = join(REPO_ROOT, 'docs', 'sprints')
  const current = currentSprint(listDirs(sprintsDir), listDirs(join(sprintsDir, 'done')))

  /** Seeds and runs `names` one after another in this process; resolves the gate result. */
  const runSerially = (names) =>
    runGate({
      names,
      entries,
      knownFlows: known,
      current,
      runFlow: async (name, index) => {
        console.log(`
[${index + 1}/${names.length}] ${name}`)
        const flowStart = Date.now()
        // Flows never reseed themselves and some mutate their fixture; reseeding is ~0.5s.
        const seeded = run('seed.mjs', []) === 0
        const outcome = seeded ? await runTimed('flow.mjs', [name], timeoutSeconds) : { status: 1 }
        const took = ((Date.now() - flowStart) / 1000).toFixed(1)
        const verdict = outcome.timedOut
          ? `timed out after ${timeoutSeconds}s`
          : outcome.status === 0
            ? 'passed'
            : 'failed'
        console.log(`  ${name}: ${verdict} (${took}s)`)
        return outcome.status === 0 && !outcome.timedOut
      },
    })

  const startedAt = Date.now()
  /** One pass over `names`: serially here, or in children plus the pinned flows here. */
  const runPass = async (names, suffix = '') => {
    if (parallel === null) {
      const flowNames = repeatFlows(names, repeat)
      return { ...(await runSerially(flowNames)), total: flowNames.length }
    }
    const partition = partitionFlows(names, parallel)
    for (const line of planLines(partition, parallel)) console.log(line)
    const children = await Promise.all(
      partition.groups.map((group, k) =>
        runChild(k + 1, group, { timeoutSeconds, repeat }, suffix),
      ),
    )
    const results = children.map((child) => child.result)
    if (partition.pinned.length > 0) {
      console.log(`
pinned flows, serially in the parent (${partition.pinned.length}):`)
      const flowNames = repeatFlows(partition.pinned, repeat)
      results.push({ ...(await runSerially(flowNames)), total: flowNames.length })
    }
    return mergeResults(results)
  }
  let result = await runPass(selected)
  if (parsed.confirm && repeat === 1) {
    result = await confirmFailures(result, (names) => {
      console.log(`
confirmation run of ${names.length} failed flow(s): ${names.join(', ')}`)
      return runPass(names, '-confirm')
    })
  }

  const seconds = Math.round((Date.now() - startedAt) / 1000)
  console.log('')
  for (const line of summaryLines(result, result.total, seconds)) console.log(line)
  const report = process.env.Q2L_UI_FLOWS_REPORT
  if (report) {
    mkdirSync(dirname(report), { recursive: true })
    writeFileSync(report, `${JSON.stringify({ ...result, seconds }, null, 2)}\n`)
  }
  process.exitCode = exitStatus(result)
}

await main()
