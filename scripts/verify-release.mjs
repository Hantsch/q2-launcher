// `npm run verify:release` - the local gate that answers "will the PR into main go green, and will
// the release run once it is merged?" before anything is pushed.
//
// Why a plain `npm test && npm run package:*` never answered that (both failed PR runs of
// 2026-09-26 were green locally):
//   1. GitHub runs a PR's checks on the MERGE of the PR branch into main, not on the branch. When
//      main has moved on (e.g. the `release: x.y.z` commit the release job pushes), the branch
//      alone is a different tree - and `release.mjs --print-plan` refuses on it outright
//      ("tag vX already exists"), because the branch still carries the old version.
//   2. The PR and the release run more than unit tests: `ui:verify`'s axe-core gate, the
//      core-journey flows and a launch smoke of the packaged app.
//
// So this script: computes the PR's merge tree (`git merge-tree --write-tree`, no commit, no ref,
// no index touched), checks it out into a throwaway snapshot folder and runs in it (.gitattributes'
// `eol=lf` makes it LF whatever core.autocrlf says; the pin below only keeps the checkout matching
// the runner's git). What is verified is the working tree as `git add -A` would commit it (HEAD
// plus uncommitted and untracked, non-ignored files), captured through a throwaway index into an
// unreferenced snapshot object - no branch, ref or index of yours is touched. When that differs
// from HEAD a warning says so: commit exactly that, or the PR runs on a different tree.
//
// First, before the fetch, the snapshot and npm ci, the doctor (scripts/doctor.mjs) checks Node, the
// shareware data and the engine cache within seconds: red exits 1, and a cache miss without Docker
// exits 3 and prints UNVERIFIED (CI's engine lane proves it); neither writes last-run.json. A failing
// `engine:build` inside the run stays red.
//
// In the snapshot it runs every blocking step of the PR workflows and the release job, in the
// order of hostSteps() in scripts/lib/verify-release-plan.mjs: npm ci and `npm run check` first
// (format, typecheck, lint, unit tests), then `engine:build` (all three are gates: a failure
// skips the rest, and a missing or unreachable Docker is that failure, never a skip), then the
// audit, the release plan, `engine:source` at the planned version, the Electron binary, the Windows UI verify (fetch:7za, build:dev, ui:verify and
// every flow ui-flows.yml's windows-verify job runs, read from the snapshot), the packaged launch
// smoke (package:dir:smoke, ui:seed, then about-release-notes and packaged-engine against the
// unpacked app), `release.mjs --dry-run` at the planned version (the release job's own code minus commit,
// tag and publish) and last `test:engine`. Missing engine data is an error, not a skip, and this
// script never runs `engine:data`. After the two
// gates a failing step is reported and the run goes on, so one run names every red step. A test (scripts/verify-release.test.mjs) fails when a blocking CI step has
// no local step here and no stated reason. Linux is not part of this gate: `npm run verify:linux`
// runs every Linux check under act + Docker. Exit code 0 means every step passed.
//
// The steps run as GitHub's Windows runner would, not as this machine does (see scripts/lib/runner-env.mjs):
// CI/GITHUB_ACTIONS set, TZ=UTC, and a TEMP that is not its own realpath - the runner's tmpdir() is
// an 8.3 short path (C:\Users\RUNNER~1\...), which on 2026-09-30 failed tests that were green here.
// The checkout pins core.autocrlf=true like the runner's git does.
//
// Run it by hand once dev is in the state you want to release - it is not wired into any git hook
// on purpose: a push to dev is not a release.
//
// Every run that got as far as the merge tree leaves .verify-release/last-run.json (green or red);
// `--status` fetches, compares it with HEAD's tree and the base the run merged into, and exits 0 only when it still holds
// (2 without a record) - it runs nothing else.
//
// Takes the machine-wide run lock (scripts/lib/run-lock.mjs) shared with ui:flows and verify:linux.
//
// Usage: npm run verify:release [-- --base=origin/main] | [-- --status]
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { runDoctor } from './doctor.mjs'
import { refuseOnNodeMismatch } from './lib/node-parity.mjs'
import { REPO_ROOT } from './lib/paths.mjs'
import { acquireRunLock } from './lib/run-lock.mjs'
import { runnerEnv, runNpm } from './lib/runner-env.mjs'
import { checkoutTree, snapshotWorkingTree } from './lib/snapshot.mjs'
import { buildRecord, statusVerdict } from './lib/verify-release-record.mjs'
import {
  hostSteps,
  PACKAGED_APP,
  preflightOutcome,
  runPhase,
  verdict,
} from './lib/verify-release-plan.mjs'
import { loadWorkflow } from './lib/workflow-yaml.mjs'

const IS_WIN = process.platform === 'win32'
const SNAPSHOT_ROOT = join(tmpdir(), 'q2-launcher-verify-release')
const HOST_DIR = join(SNAPSHOT_ROOT, 'host')
const RECORD_PATH =
  process.env.VERIFY_RELEASE_RECORD || join(REPO_ROOT, '.verify-release', 'last-run.json')

/** Runs a command with inherited stdio; returns its exit status (`null` on spawn failure). */
function run(command, args, { cwd = REPO_ROOT, env, shell = false } = {}) {
  const result = spawnSync(command, args, {
    cwd,
    stdio: 'inherit',
    env: env ? { ...process.env, ...env } : process.env,
    shell,
  })
  if (result.error)
    console.error(`verify:release - could not start ${command}: ${result.error.message}`)
  return result.status
}

/** Runs a command and returns its trimmed stdout, or `null` if it failed. */
function capture(command, args, { cwd = REPO_ROOT, env } = {}) {
  const result = spawnSync(command, args, {
    cwd,
    encoding: 'utf-8',
    env: env ? { ...process.env, ...env } : process.env,
  })
  return result.status === 0 ? result.stdout.trim() : null
}

function parseBase(argv) {
  const flag = argv.find((arg) => arg.startsWith('--base='))
  return flag ? flag.slice('--base='.length) : 'origin/main'
}

function status() {
  if (!existsSync(RECORD_PATH)) {
    console.error(`verify:release - no verify:release record at ${RECORD_PATH}; run it first.`)
    return 2
  }
  let record
  try {
    record = JSON.parse(readFileSync(RECORD_PATH, 'utf-8'))
  } catch {
    record = null
  }
  if (typeof record?.base !== 'string' || !record.base) {
    console.error(
      `verify:release - unreadable verify:release record at ${RECORD_PATH}; run it again.`,
    )
    return 2
  }
  const base = record.base
  const remote = base.includes('/') ? base.slice(0, base.indexOf('/')) : null
  const fetchFailed = remote !== null && capture('git', ['fetch', '--quiet', remote]) === null
  const verdict = statusVerdict(record, {
    headTree: capture('git', ['rev-parse', 'HEAD^{tree}']),
    headSha: capture('git', ['rev-parse', 'HEAD']),
    baseSha: fetchFailed ? null : capture('git', ['rev-parse', base]),
    fetchFailed,
  })
  for (const line of verdict.lines) console.log(`verify:release - ${line}`)
  return verdict.exitCode
}

async function main() {
  if (process.argv.includes('--status')) {
    process.exitCode = status()
    return
  }
  await acquireRunLock({ command: 'npm run verify:release' })
  if (!refuseOnNodeMismatch({ root: REPO_ROOT })) {
    process.exitCode = 1
    return
  }
  const doctor = runDoctor()
  for (const text of doctor.lines) console.log(text)
  const outcome = preflightOutcome(doctor.exitCode)
  if (outcome !== 'go') {
    const missing = doctor.lines.filter((text) => text.includes('MISSING')).join('; ')
    if (outcome === 'unverified') {
      console.error(
        `verify:release: UNVERIFIED - ${missing} - the engine lane on CI proves it (story 387); start Docker to verify locally`,
      )
      process.exitCode = 3
    } else {
      console.error(`verify:release: RED - ${missing}`)
      process.exitCode = 1
    }
    return
  }
  const base = parseBase(process.argv.slice(2))
  const results = []

  mkdirSync(SNAPSHOT_ROOT, { recursive: true })

  // --- the working tree, as it would be committed -------------------------------
  const snap = snapshotWorkingTree(join(SNAPSHOT_ROOT, 'work.index'))
  if (!snap) {
    console.error('verify:release - could not snapshot the working tree')
    process.exitCode = 1
    return
  }
  const { subject } = snap
  let subjectLabel = `HEAD ${capture('git', ['rev-parse', 'HEAD']).slice(0, 7)}`
  if (snap.changed) {
    subjectLabel += ' + uncommitted changes'
    console.warn(
      '\nverify:release - WARNING: verifying uncommitted changes too:\n' +
        `${capture('git', ['status', '--short'])}\n` +
        'Commit exactly these (and nothing else) before the PR, or it runs on a different tree.\n',
    )
  }

  // --- the PR's merge tree ---------------------------------------------------
  const remote = base.includes('/') ? base.slice(0, base.indexOf('/')) : null
  if (remote && run('git', ['fetch', '--quiet', remote]) !== 0) {
    console.error(`verify:release - git fetch ${remote} failed`)
    process.exitCode = 1
    return
  }
  // Changes on main since the branch point - usually the `release: x.y.z` commit. Merged in by the
  // PR instead of by you, git can file your new changelog entries under the released version and
  // leave `## Unreleased` empty. (A bare PR merge commit carries no changes and does not count.)
  if (run('git', ['diff', '--quiet', `${subject}...${base}`]) !== 0) {
    console.error(
      `verify:release - ${base} has changes your branch does not (e.g. a release commit):\n` +
        `${capture('git', ['log', '--oneline', '--no-merges', `${subject}..${base}`])}\n` +
        `Bring it up to date first: git merge ${base} - then check that your entries are still ` +
        'under "## Unreleased" in CHANGELOG.md.',
    )
    process.exitCode = 1
    return
  }
  const tree = capture('git', ['merge-tree', '--write-tree', base, subject])
  if (!tree || !/^[0-9a-f]{40}$/.test(tree)) {
    console.error(
      `verify:release - ${subjectLabel} does not merge cleanly into ${base}; the PR would conflict.`,
    )
    process.exitCode = 1
    return
  }
  const baseSha = capture('git', ['rev-parse', '--short', base])
  const baseFullSha = capture('git', ['rev-parse', base])
  console.log(`verify:release - verifying ${subjectLabel} merged into ${base} ${baseSha}`)

  if (
    !checkoutTree(
      tree,
      HOST_DIR,
      IS_WIN ? ['-c', 'core.autocrlf=true'] : [],
      join(SNAPSHOT_ROOT, 'host.index'),
    )
  ) {
    console.error('verify:release - could not check the merge tree out into the snapshot folder')
    process.exitCode = 1
    return
  }

  // --- the steps ----------------------------------------------------------------
  const H = HOST_DIR
  const R = runnerEnv(SNAPSHOT_ROOT)
  // The release.mjs calls read the tags from this repo's .git, which the snapshot has none of.
  const releaseEnv = { ...R, GIT_DIR: join(REPO_ROOT, '.git') }
  let plannedVersion = null
  const execute = (step) => {
    const env = { ...R, ...step.env }
    switch (step.kind) {
      case 'npm':
        return runNpm(step.args, { cwd: H, env }) === 0
      case 'node':
        return run(process.execPath, step.args, { cwd: H, env }) === 0
      case 'release-plan': {
        const result = spawnSync(process.execPath, ['scripts/release.mjs', '--print-plan'], {
          cwd: H,
          env: { ...process.env, ...releaseEnv },
          encoding: 'utf-8',
          stdio: ['ignore', 'pipe', 'inherit'],
        })
        if (result.status !== 0) return false
        plannedVersion = JSON.parse(result.stdout).version
        console.log(`planned version: ${plannedVersion}`)
        return true
      }
      case 'engine-source':
        return (
          plannedVersion !== null &&
          runNpm(['run', 'engine:source', '--', '--version', plannedVersion], { cwd: H, env }) === 0
        )
      case 'release-dry-run':
        return (
          plannedVersion !== null &&
          run(process.execPath, ['scripts/release.mjs', '--dry-run', '--version', plannedVersion], {
            cwd: H,
            env: { ...releaseEnv, CSC_IDENTITY_AUTO_DISCOVERY: 'false' },
          }) === 0
        )
      default:
        throw new Error(`verify:release - unknown step kind ${step.kind}`)
    }
  }
  const steps = hostSteps({
    uiFlows: loadWorkflow('ui-flows.yml', H),
    packagedApp: join(H, PACKAGED_APP),
  })
  results.push(...runPhase('host', steps, execute))

  // --- summary -----------------------------------------------------------------
  console.log(`\nverify:release summary - ${subjectLabel} merged into ${base} ${baseSha}`)
  for (const { label, status, seconds, reason } of results) {
    const suffix = reason ? ` - ${reason}` : seconds === undefined ? '' : ` (${seconds}s)`
    console.log(`  ${status.padEnd(7)} ${label}${suffix}`)
  }
  const ok = verdict(results)
  console.log(
    ok
      ? '\nverify:release: GREEN - the PR checks and the release should pass.'
      : '\nverify:release: RED - fix the failed step(s) above before opening the PR.',
  )
  mkdirSync(dirname(RECORD_PATH), { recursive: true })
  writeFileSync(
    RECORD_PATH,
    `${JSON.stringify(
      buildRecord({
        headSha: capture('git', ['rev-parse', 'HEAD']),
        verifiedTree: capture('git', ['rev-parse', `${subject}^{tree}`]),
        includedUncommitted: snap.changed,
        base,
        baseSha: baseFullSha,
        failed: results
          .filter((r) => r.status === 'FAILED' || (r.status === 'skipped' && !r.reason))
          .map((r) => r.label),
        finishedAt: new Date().toISOString(),
      }),
      null,
      2,
    )}
`,
  )
  console.log(`snapshots (kept for debugging): ${SNAPSHOT_ROOT}`)
  process.exitCode = ok ? 0 : 1
}

await main()
