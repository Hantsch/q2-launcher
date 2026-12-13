import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, test } from 'vitest'
import { tierFlows } from './lib/flow-select.mjs'
import { loadFlowTree } from './lib/flow-tree.mjs'
import { allSteps, loadWorkflows, loadYaml } from './lib/workflow-yaml.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const WORKFLOWS_DIR = join(ROOT, '.github/workflows')
const SETUP_ACTION = join(ROOT, '.github/actions/setup-node-electron/action.yml')

const LINUX = join(WORKFLOWS_DIR, 'linux.yml')

/**
 * A job's `if:` evaluated as the runner would, for the given results of the jobs it needs and
 * the outputs of those jobs (`outputs[job][name]`).
 */
const runsWhen = (expr, results, outputs = {}) => {
  const js = String(expr)
    .replace(/^\$\{\{\s*|\s*\}\}$/g, '')
    .replace(/!cancelled\(\)|always\(\)/g, 'true')
    .replace(/needs\.([\w-]+)\.result/g, (_, job) => JSON.stringify(results[job] ?? 'skipped'))
    .replace(/needs\.([\w-]+)\.outputs\.(\w+)/g, (_, job, name) =>
      JSON.stringify(outputs[job]?.[name] ?? ''),
    )
    .replaceAll("'", '"')
    .replace(/==/g, '===')
  return new Function(`return (${js})`)()
}

describe('linux workflow', () => {
  test('the Linux UI flows run six shards on manual dispatch only', () => {
    const doc = loadYaml(LINUX)
    // js-yaml (YAML 1.2 core) keeps `on` a string key.
    expect(Object.keys(doc.on)).toEqual(['workflow_dispatch'])
    expect(Object.keys(doc.jobs).sort()).toEqual(['flows', 'journey', 'unit'])
    const job = doc.jobs.flows
    expect(job['runs-on']).toBe('ubuntu-latest')
    expect(job.strategy['fail-fast']).toBe(false)
    expect(job.strategy.matrix.shard).toEqual([1, 2, 3, 4, 5, 6])
    const runs = job.steps.map((s) => String(s.run ?? ''))
    expect(
      runs.some(
        (r) => /\bnpm run ui:flows\b/.test(r) && r.includes('--shard=${{ matrix.shard }}/'),
      ),
    ).toBe(true)
    expect(runs).toContain('npm run fetch:7za')
    expect(runs).toContain('npm run build:dev')
    const flows = job.steps.find((s) => /ui:flows/.test(String(s.run ?? '')))
    expect(flows.env.ELECTRON_DISABLE_SANDBOX).toBe('1')
    expect(flows['timeout-minutes']).toBe(20)
    const upload = job.steps.find((s) => String(s.uses ?? '').startsWith('actions/upload-artifact'))
    expect(upload.if).toBe("${{ always() && contains(steps.*.outcome, 'failure') }}")
    expect(upload.with.path).toContain('.ui-verify/screenshots/**')
  })
})

const UI_FLOWS = join(WORKFLOWS_DIR, 'ui-flows.yml')

describe('ui-flows workflow', () => {
  test('ui-flows triggers on PRs into main and on dispatch only, one run per ref', () => {
    const doc = loadYaml(UI_FLOWS)
    expect(Object.keys(doc.on).sort()).toEqual(['pull_request', 'workflow_dispatch'])
    expect(doc.on.pull_request.branches).toEqual(['main'])
    expect(doc.concurrency.group).toContain('github.ref')
  })

  test('windows-verify blocks on the core-journey flows on windows-latest', () => {
    const job = loadYaml(UI_FLOWS).jobs['windows-verify']
    expect(job['runs-on']).toBe('windows-latest')
    expect(job['timeout-minutes']).toBe(30)
    expect(job['continue-on-error']).toBeUndefined()
    for (const step of job.steps) expect(step['continue-on-error']).toBeUndefined()
    const runs = job.steps.filter((s) => s.run).map((s) => s.run)
    const flows = [
      'linux-user-journey',
      'bootstrap-wizard',
      'servers-join',
      'replays-play-integrated',
      'mods-install',
      'steam-handoff',
      'about-release-notes',
      'open-keycap-dialog',
    ]
    expect(runs).toEqual([
      'npm run fetch:7za',
      'npm run build:dev',
      'npm run ui:verify',
      ...flows.map((f) => `npm run ui:flow -- ${f}`),
    ])
    const run = runs.filter((r) => r.startsWith('npm run ui:flow -- ')).map((r) => r.slice(19))
    expect(run.length).toBeGreaterThanOrEqual(4)
    expect(run.length).toBeLessThanOrEqual(8)
    expect(run).toContain('linux-user-journey')
    const tree = loadFlowTree()
    const smoke = tierFlows(
      tree.tiers,
      'smoke',
      tree.flows.map((f) => f.name),
    )
    for (const f of run) expect(smoke, f).toContain(f)
    const upload = job.steps.find((s) => String(s.uses ?? '').startsWith('actions/upload-artifact'))
    expect(upload.if).toBe('always()')
    for (const p of ['.ui-verify/screenshots/**', '.ui-verify/a11y.json', '.ui-verify/a11y.md'])
      expect(upload.with.path).toContain(p)
  })
})

describe('7za fetch ordering', () => {
  test('every job that runs launch-with-scope fetches 7za first', () => {
    // `\b` after `ui:flow` does not match `ui:flows`, so the two patterns stay distinct.
    const runsScope = (run) =>
      /\bui:flows\b/.test(run) || /\bui:flow\b.*\blaunch-with-scope\b/.test(run)
    let checked = 0
    for (const { file, doc } of loadWorkflows()) {
      for (const [name, def] of Object.entries(doc.jobs ?? {})) {
        const runs = (def.steps ?? []).map((s) => String(s.run ?? ''))
        runs.forEach((run, i) => {
          if (!runsScope(run)) return
          checked++
          expect(runs.indexOf('npm run fetch:7za'), `${file} › ${name}`).toBeGreaterThanOrEqual(0)
          expect(runs.indexOf('npm run fetch:7za'), `${file} › ${name}`).toBeLessThan(i)
        })
      }
    }
    expect(checked).toBeGreaterThan(0)
  })
})

describe('Linux jobs never gate and never end red', () => {
  // Strict under act so the local rehearsal still reports a failed Linux step.
  const ADVISORY = "${{ github.actor != 'nektos/act' }}"
  // An `if:` without a status function implies `success()`, which a continue-on-error failure
  // leaves true; the `contains` is what skips the rest of the job.
  const SKIP_AFTER_FAILURE = "${{ !contains(steps.*.outcome, 'failure') }}"
  // release.yml runs on a push to main; its Linux jobs are pinned by their own tests.
  const PUSH_PR_EXCEPTED = ['release.yml']
  // engine.yml runs on pull requests; only its build job is Linux, and that is pinned below.
  const PUSH_PR_EXCEPTED_JOBS = ['engine.yml:build']

  /** Every runner a job resolves to, with a `matrix.os` runs-on expanded to its values. */
  const runnersOf = (def) =>
    /matrix\.os/.test(String(def['runs-on']))
      ? (def.strategy?.matrix?.os ?? []).map(String)
      : [String(def['runs-on'])]
  const isLinux = (def) => runnersOf(def).some((r) => r.includes('ubuntu'))
  const onPushOrPr = (doc) => {
    const on = doc.on
    const events = typeof on === 'string' ? [on] : Array.isArray(on) ? on : Object.keys(on ?? {})
    return events.includes('push') || events.includes('pull_request')
  }

  const linuxJobs = () =>
    loadWorkflows()
      .filter(({ file, doc }) => !onPushOrPr(doc) && !PUSH_PR_EXCEPTED.includes(file))
      .flatMap(({ file, doc }) =>
        Object.entries(doc.jobs)
          .filter(([, def]) => isLinux(def))
          .map(([job, def]) => ({ file, job, def })),
      )

  test('no push or pull-request workflow runs a Linux job', () => {
    const offenders = loadWorkflows()
      .filter(({ file, doc }) => onPushOrPr(doc) && !PUSH_PR_EXCEPTED.includes(file))
      .flatMap(({ file, doc }) =>
        Object.entries(doc.jobs)
          .filter(([, def]) => !runnersOf(def).every((r) => r.includes('windows')))
          .map(([job]) => `${file}:${job}`)
          .filter((id) => !PUSH_PR_EXCEPTED_JOBS.includes(id)),
      )
    expect(offenders).toEqual([])
  })

  test('engine.yml has exactly one Linux job, the engine build', () => {
    const { doc } = loadWorkflows().find((w) => w.file === 'engine.yml')
    const linux = Object.entries(doc.jobs).filter(([, def]) => isLinux(def))
    expect(linux.map(([job]) => `engine.yml:${job}`)).toEqual(PUSH_PR_EXCEPTED_JOBS)
  })

  test('a manual Linux job cannot end red', () => {
    const jobs = linuxJobs()
    expect(jobs.map(({ file, job }) => `${file}:${job}`).sort()).toEqual([
      'linux-update.yml:update',
      'linux-verify.yml:verify',
      'linux.yml:flows',
      'linux.yml:journey',
      'linux.yml:unit',
    ])
    for (const { file, job, def } of jobs) {
      const at = `${file} › ${job}`
      expect(def['continue-on-error'], at).toBeUndefined()
      expect(def['timeout-minutes'], at).toBeUndefined()
      const steps = def.steps
      const last = steps.at(-1)
      steps.forEach((step, i) => {
        const where = `${at} › step ${step.id ?? i}`
        expect(step.id, where).toMatch(/^[\w-]+$/)
        if (step === last) return
        expect(step['continue-on-error'], where).toBe(ADVISORY)
        if (i === 0) expect(step.if, where).toBeUndefined()
        // An evidence upload runs after a failure on purpose; everything else skips.
        else if (String(step.uses ?? '').startsWith('actions/upload-artifact'))
          expect(String(step.if), where).toMatch(/^(\$\{\{ )?always\(\)/)
        else expect(step.if, where).toBe(SKIP_AFTER_FAILURE)
      })
      expect(new Set(steps.map((s) => s.id)).size, at).toBe(steps.length)
      expect(last.run, at).toBe('node scripts/linux-advisory.mjs')
      expect(last.if, at).toBe('always()')
      expect(last['continue-on-error'], at).toBe(true)
      expect(last.env.STEPS, at).toBe('${{ toJSON(steps) }}')
      expect(last.env.CHECK.startsWith(`${file}/${job}`), at).toBe(true)
    }
  })

  test('ci runs on pull requests into main and on dispatch only', () => {
    const ci = loadYaml(join(WORKFLOWS_DIR, 'ci.yml'))
    expect(Object.keys(ci.on).sort()).toEqual(['pull_request', 'workflow_dispatch'])
  })

  test('the ci test job runs audit, format check, typecheck, lint and tests on windows-latest', () => {
    const job = loadYaml(join(WORKFLOWS_DIR, 'ci.yml')).jobs.test
    expect(job['runs-on']).toBe('windows-latest')
    expect(job.strategy).toBeUndefined()
    const steps = job.steps.filter((s) => s.run)
    for (const s of steps) {
      expect(s.if, s.name).toBeUndefined()
      expect(s['continue-on-error'], s.name).toBeUndefined()
    }
    expect(steps.map((s) => s.run)).toEqual([
      'npm audit --audit-level=high',
      'npm run format:check',
      'npm run typecheck',
      'npm run lint',
      'npm test',
    ])
  })

  test('Windows jobs and the release pipeline stay blocking', () => {
    const { doc: ui } = loadWorkflows().find((w) => w.file === 'ui-flows.yml')
    expect(ui.jobs['windows-verify']['continue-on-error']).toBeUndefined()
    const { doc: release } = loadWorkflows().find((w) => w.file === 'release.yml')
    for (const def of Object.values(release.jobs)) expect(def['continue-on-error']).toBeUndefined()
    // Only the Linux artifact download and the packaged smoke may fail without failing the job.
    const exempt = ['Download the Linux artifacts', 'Packaged launch smoke']
    for (const name of ['plan', 'build-engine', 'test-engine', 'release'])
      for (const step of release.jobs[name].steps)
        if (!exempt.includes(step.name))
          expect(step['continue-on-error'], step.name).toBeUndefined()
  })
})

describe('perf lane', () => {
  test('the perf lane is local: no workflow runs it', () => {
    const offenders = allSteps()
      .filter(({ step }) => /test:perf|vitest\.perf\.config/.test(String(step.run ?? '')))
      .map(({ file, job }) => `${file}:${job}`)
    expect(offenders).toEqual([])
  })
})

describe('workflow setup', () => {
  test('no workflow job runs setup-node, npm ci or electron install.js itself', () => {
    const offenders = allSteps()
      .filter(({ step }) => {
        const run = String(step.run ?? '')
        return (
          String(step.uses ?? '').startsWith('actions/setup-node') ||
          /\bnpm ci\b/.test(run) ||
          /electron\/install\.js/.test(run)
        )
      })
      .map(({ file, job }) => `${file}:${job}`)
    expect(offenders).toEqual([])
  })

  test('the Electron cache is keyed on the Electron version', () => {
    const action = loadYaml(SETUP_ACTION)
    expect(action.runs.using).toBe('composite')
    const steps = action.runs.steps
    const cache = steps.find((s) => String(s.uses ?? '').startsWith('actions/cache'))
    expect(cache).toBeDefined()
    const resolver = steps.find(
      (s) => s.id && cache.with.key.includes(`steps.${s.id}.outputs.version`),
    )
    expect(resolver, 'cache key references the version-resolving step').toBeDefined()
    expect(resolver.run).toContain("require('electron/package.json').version")
    expect(cache.with.key).toContain('runner.os')
    expect(steps.indexOf(resolver)).toBeLessThan(steps.indexOf(cache))
    for (const s of steps.filter((x) => x.run)) expect(s.shell).toBe('bash')
  })
})

describe('release workflow', () => {
  const release = () => loadYaml(join(WORKFLOWS_DIR, 'release.yml'))

  test('a release starts on a push to main or by dispatch', () => {
    const { on } = release()
    expect(Object.keys(on).sort()).toEqual(['push', 'workflow_dispatch'])
    expect(on.push).toEqual({ branches: ['main'] })
  })

  test('the release runs the ci checks on its own commit before plan', () => {
    const doc = release()
    const { jobs } = doc
    const isCheckout = (s) => String(s.uses ?? '').startsWith('actions/checkout')
    expect(jobs.ci['runs-on']).toBe('windows-latest')
    const ciTest = loadYaml(join(WORKFLOWS_DIR, 'ci.yml')).jobs.test.steps
    const own = jobs.ci.steps.filter((s) => !isCheckout(s) && s.id !== 'sha')
    expect(own).toEqual(ciTest.filter((s) => !isCheckout(s)))
    expect([jobs.plan.needs].flat()).toContain('ci')
    for (const job of ['build-linux', 'release']) expect([jobs[job].needs].flat()).toContain('plan')
    const runs = Object.values(jobs).flatMap((j) => (j.steps ?? []).map((s) => String(s.run ?? '')))
    for (const run of runs) expect(run).not.toMatch(/release-ci-guard|actions\/workflows|gh api/)
    expect(doc.permissions.actions).toBeUndefined()
  })

  test('skip_ci_guard skips the checks with a warning and the build jobs still run', () => {
    const { jobs } = release()
    expect(jobs.ci.if).toContain('inputs.skip_ci_guard')
    expect(jobs.plan.if).toContain('!cancelled()')
    expect(jobs.plan.if).toContain('needs.ci.result')
    const run = jobs.plan.steps.map((s) => String(s.run ?? '')).join('\n')
    expect(run).toContain('::warning::')
    expect(run).toContain('GITHUB_ACTOR')
    for (const job of ['build-linux', 'release']) {
      expect(jobs[job].if, job).toContain('!cancelled()')
      expect(jobs[job].if, job).toContain("needs.plan.result == 'success'")
    }
  })

  test('later release jobs refuse a commit plan did not see', () => {
    const doc = release()
    for (const job of ['build-engine', 'build-linux', 'test-engine', 'release']) {
      const steps = doc.jobs[job].steps
      const after =
        steps[steps.findIndex((s) => String(s.uses ?? '').startsWith('actions/checkout')) + 1]
      expect(JSON.stringify(after), job).toContain('needs.plan.outputs.sha')
    }
  })

  test('build-linux cannot end red and the release runs after it fails', () => {
    const { jobs } = release()
    const def = jobs['build-linux']
    expect(def['continue-on-error']).toBeUndefined()
    expect(def['timeout-minutes']).toBeUndefined()
    const last = def.steps.at(-1)
    def.steps.forEach((step, i) => {
      expect(step.id, `step ${i}`).toMatch(/^[\w-]+$/)
      if (step === last) return
      expect(step['continue-on-error'], step.id).toBe("${{ github.actor != 'nektos/act' }}")
      if (i === 0) expect(step.if, step.id).toBeUndefined()
      else expect(step.if, step.id).toBe("${{ !contains(steps.*.outcome, 'failure') }}")
    })
    expect(last.run).toBe('node scripts/linux-advisory.mjs')
    expect(last.if).toBe('always()')
    expect(last['continue-on-error']).toBe(true)
    expect(last.env.STEPS).toBe('${{ toJSON(steps) }}')
    expect(last.env.CHECK).toBe('release.yml/build-linux')
    const upload = def.steps.find((s) => String(s.uses ?? '').startsWith('actions/upload-artifact'))
    expect(upload.with['if-no-files-found']).toBe('warn')

    expect(jobs.release.if).toContain('!cancelled()')
    expect(jobs.release.if).toContain('needs.plan.result')
    expect([jobs.release.needs].flat()).toContain('build-linux')
    const download = jobs.release.steps.find((s) => s.with?.name === 'linux-release-assets')
    expect(download['continue-on-error']).toBe(true)
  })

  const ENGINE_FILES = [
    'resources/engine/q2pro.js',
    'resources/engine/q2pro.wasm',
    'resources/engine/SOURCE.txt',
    'resources/licenses/q2pro/COPYING',
    'release/${{ needs.plan.outputs.version }}/q2pro-engine-source-${{ needs.plan.outputs.version }}.tar.gz',
  ]
  const runOf = (step) => String(step.run ?? '')
  const isEngineDownload = (step) =>
    String(step.uses ?? '').startsWith('actions/download-artifact') && step.with?.name === 'engine'

  test('build-engine builds the engine once and uploads the artefacts, the Q2PRO licence and the source tarball', () => {
    const { jobs } = release()
    const def = jobs['build-engine']
    expect(def['runs-on']).toBe('ubuntu-latest')
    expect([def.needs].flat()).toEqual(['plan'])
    expect(def.if).toBe("${{ !cancelled() && needs.plan.result == 'success' }}")
    expect(def['continue-on-error']).toBeUndefined()
    for (const step of def.steps) expect(step['continue-on-error'], step.name).toBeUndefined()

    const checkout = def.steps.find((s) => String(s.uses ?? '').startsWith('actions/checkout'))
    expect(checkout.with.ref).toBe('${{ github.ref_name }}')
    const setup = def.steps.find((s) => s.uses === './.github/actions/setup-node-electron')
    expect(setup.with.electron).toBe('false')
    const cache = def.steps.find((s) => String(s.uses ?? '').startsWith('actions/cache'))
    expect(cache.with.path).toBe('.engine-build')
    expect(cache.with.key).toMatch(/^engine-build-\$\{\{ hashFiles\(/)
    for (const input of [
      'engine/UPSTREAM',
      'engine/patches/**',
      'engine/docker/**',
      'engine/cross/**',
    ]) {
      expect(cache.with.key).toContain(`'${input}'`)
    }

    const builds = Object.values(jobs).flatMap((j) =>
      j.steps.filter((s) => /engine:build/.test(runOf(s))),
    )
    expect(builds.map(runOf)).toEqual(['npm run engine:build'])
    const build = def.steps.indexOf(builds[0])
    const source = def.steps.findIndex((s) => /\bengine:source\b/.test(runOf(s)))
    expect(runOf(def.steps[source])).toBe('npm run engine:source -- --version "$PLANNED_VERSION"')
    expect(def.steps[source].env.PLANNED_VERSION).toBe('${{ needs.plan.outputs.version }}')
    const upload = def.steps.findIndex((s) =>
      String(s.uses ?? '').startsWith('actions/upload-artifact'),
    )
    expect(def.steps.indexOf(cache)).toBeLessThan(build)
    expect(build).toBeLessThan(source)
    expect(source).toBeLessThan(upload)
    const { with: up } = def.steps[upload]
    expect(up.name).toBe('engine')
    expect(up.path.trim().split('\n')).toEqual(ENGINE_FILES)
    expect(up['if-no-files-found']).toBe('error')
    expect(up['retention-days']).toBe(1)
  })

  test('build-linux and release download the engine artefact and never build it', () => {
    const { jobs } = release()
    const packages = {
      'build-linux': (s) => s.id === 'package',
      release: (s) => /\bpackage:dir:smoke\b/.test(runOf(s)),
    }
    for (const [job, isPackage] of Object.entries(packages)) {
      const steps = jobs[job].steps
      const downloads = steps.filter(isEngineDownload)
      expect(downloads, job).toHaveLength(1)
      expect(downloads[0].with.path, job).toBe('${{ github.workspace }}')
      const pkg = steps.findIndex(isPackage)
      expect(pkg, job).toBeGreaterThan(0)
      expect(steps.indexOf(downloads[0]), job).toBeLessThan(pkg)
      for (const step of steps) expect(runOf(step), job).not.toMatch(/engine:(build|source)/)
    }
    const linux = jobs['build-linux'].steps.find(isEngineDownload)
    expect(linux['continue-on-error']).toBe("${{ github.actor != 'nektos/act' }}")
    expect(linux.if).toBe("${{ !contains(steps.*.outcome, 'failure') }}")
    expect(jobs.release.steps.find(isEngineDownload)['continue-on-error']).toBeUndefined()

    const steps = jobs.release.steps
    const flow = (name) => steps.findIndex((s) => runOf(s).includes(`ui:flow -- ${name} --app=`))
    const engineSmoke = steps[flow('packaged-engine')]
    expect(engineSmoke.run).toBe(
      'npm run ui:flow -- packaged-engine --app="${{ steps.smoke-app.outputs.path }}"',
    )
    expect(engineSmoke['continue-on-error']).toBeUndefined()
    expect(flow('about-release-notes')).toBeLessThan(flow('packaged-engine'))
    const publish = steps.findIndex((s) => runOf(s).includes('scripts/release.mjs'))
    expect(flow('packaged-engine')).toBeLessThan(publish)
  })

  test('the release waits for test:engine on the built engine', () => {
    const { jobs } = release()
    expect([jobs['build-linux'].needs].flat()).toEqual(['plan', 'build-engine'])
    expect([jobs['test-engine'].needs].flat()).toEqual(['plan', 'build-engine'])
    expect([jobs.release.needs].flat()).toEqual([
      'plan',
      'build-engine',
      'build-linux',
      'test-engine',
    ])
    const ok = { plan: 'success', 'build-engine': 'success', 'test-engine': 'success' }
    for (const linux of ['success', 'failure', 'skipped'])
      expect(runsWhen(jobs.release.if, { ...ok, 'build-linux': linux }), linux).toBe(true)
    for (const tested of ['failure', 'skipped'])
      expect(
        runsWhen(jobs.release.if, { ...ok, 'build-linux': 'success', 'test-engine': tested }),
        `test-engine ${tested}`,
      ).toBe(false)
    for (const engine of ['failure', 'skipped']) {
      const results = { ...ok, 'build-engine': engine, 'build-linux': 'skipped' }
      expect(runsWhen(jobs.release.if, results), engine).toBe(false)
      expect(runsWhen(jobs['build-linux'].if, results), engine).toBe(false)
      expect(runsWhen(jobs['test-engine'].if, results), engine).toBe(false)
    }
    expect(runsWhen(jobs['build-linux'].if, ok)).toBe(true)
    expect(runsWhen(jobs['test-engine'].if, ok)).toBe(true)
    expect(runsWhen(jobs['build-engine'].if, { plan: 'success' })).toBe(true)
    for (const plan of ['failure', 'skipped'])
      for (const job of ['build-engine', 'build-linux', 'test-engine', 'release'])
        expect(runsWhen(jobs[job].if, { ...ok, plan }), `${job} after plan ${plan}`).toBe(false)
  })

  test('test-engine tests the engine the build produced and builds nothing', () => {
    const def = release().jobs['test-engine']
    expect(def['runs-on']).toBe('windows-latest')
    expect(def['timeout-minutes']).toBe(30)
    const download = def.steps.find(
      (s) =>
        String(s.uses ?? '').startsWith('actions/download-artifact') && s.with?.name === 'engine',
    )
    expect(download).toBeDefined()
    const setup = def.steps.find((s) => s.uses === './.github/actions/setup-node-electron')
    expect(setup.with?.electron).toBeUndefined()
    const runs = def.steps.map((s) => String(s.run ?? ''))
    expect(runs).toContain('npm run engine:data')
    expect(runs).toContain('npm run test:engine')
    for (const run of runs) expect(run).not.toMatch(/engine:build|engine:source/)
  })

  test('the release job runs no second unit test or typecheck', () => {
    const runs = release().jobs.release.steps.map((s) => String(s.run ?? ''))
    expect(runs).not.toContain('npm test')
    expect(runs).not.toContain('npm run typecheck')
  })
})

describe('engine workflow', () => {
  const engine = () => loadYaml(join(WORKFLOWS_DIR, 'engine.yml'))

  test('engine.yml runs the engine lane on pull requests into main', async () => {
    const doc = engine()
    expect(Object.keys(doc.on).sort()).toEqual(['pull_request', 'workflow_dispatch'])
    expect(doc.on.pull_request.branches).toEqual(['main'])
    expect(doc.on.pull_request.paths).toBeUndefined()
    expect(doc.concurrency['cancel-in-progress']).toBe(true)
    const { jobs } = doc
    expect(jobs.build['runs-on']).toBe('ubuntu-latest')
    expect(jobs.test['runs-on']).toBe('windows-latest')
    expect([jobs.test.needs].flat()).toEqual(['build'])
    expect(jobs.test.steps.map((s) => String(s.run ?? ''))).toContain('npm run test:engine')
    for (const [name, def] of Object.entries(jobs)) {
      expect(def['timeout-minutes'], name).toBeGreaterThan(0)
      expect(def['continue-on-error'], name).toBeUndefined()
      for (const step of def.steps)
        expect(step['continue-on-error'], `${name} › ${step.name}`).toBeUndefined()
    }
    const download = jobs.test.steps.find((s) => s.with?.name === 'engine-pr')
    expect(download.with.path).toBe('${{ github.workspace }}/resources/engine')
    const { ENGINE_LANE_PATHS } = await import('./engine/lane-ci.mjs')
    expect(ENGINE_LANE_PATHS).toContain('engine/')
    expect(ENGINE_LANE_PATHS).toContain('scripts/engine/')
  })

  test('the engine rollup always runs and only build and test are skipped for a PR without engine changes', () => {
    const { jobs } = engine()
    const changes = (engine) => ({ changes: { engine } })
    expect(runsWhen(jobs.engine.if, {})).toBe(true)
    expect(runsWhen(jobs.build.if, { changes: 'success' }, changes('false'))).toBe(false)
    expect(runsWhen(jobs.build.if, { changes: 'success' }, changes('true'))).toBe(true)
    expect(runsWhen(jobs.changes.if ?? 'true', {})).toBe(true)
    expect([jobs.engine.needs].flat()).toEqual(['changes', 'build', 'test'])
    expect(jobs.engine.steps.at(-1).run).toBe('node scripts/engine/lane-ci.mjs verdict')
  })
})

describe('release packaged launch smoke', () => {
  const steps = () => loadYaml(join(WORKFLOWS_DIR, 'release.yml')).jobs.release.steps
  const smokeStep = () =>
    steps().find((s) => /\bui:flow\b/.test(String(s.run ?? '')) && /--app=/.test(s.run))

  test('the release job launches the unpacked app before it publishes', () => {
    const all = steps()
    const smoke = all.findIndex(
      (s) => /\bui:flow\b/.test(String(s.run ?? '')) && /--app=/.test(s.run),
    )
    const publish = all.findIndex((s) => String(s.run ?? '').includes('scripts/release.mjs'))
    expect(smoke).toBeGreaterThanOrEqual(0)
    expect(smoke).toBeLessThan(publish)
    const runs = all.slice(0, smoke).map((s) => String(s.run ?? ''))
    expect(runs.some((r) => /\bpackage:dir\b/.test(r))).toBe(true)
    expect(runs.some((r) => /\bpackage:win\b/.test(r))).toBe(false)
  })

  test('the release job seeds the UI fixtures before the packaged smoke', () => {
    const all = steps()
    const seed = all.findIndex((s) => s.run === 'npm run ui:seed')
    expect(seed).toBeGreaterThanOrEqual(0)
    expect(all[seed]['continue-on-error']).toBeUndefined()
    const smoke = all.findIndex(
      (s) => /\bui:flow\b/.test(String(s.run ?? '')) && /--app=/.test(s.run),
    )
    expect(seed).toBeLessThan(smoke)
  })

  test('the packaged smoke step fails the release when the app does not launch', () => {
    const step = smokeStep()
    expect(step).toBeDefined()
    expect(step['continue-on-error'] ?? false).toBe(false)
    for (const swallow of ['|| true', '|| exit 0', '::warning::']) {
      expect(step.run).not.toContain(swallow)
    }
  })
})
