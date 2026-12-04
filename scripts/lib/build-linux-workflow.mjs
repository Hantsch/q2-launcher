import yaml from 'js-yaml'

/**
 * release.yml's `jobs` as a standalone workflow text: each job exactly as release.yml has it,
 * except that the `plan` job outputs it reads (version, sha) are replaced by literals, its `needs`
 * keeps only the other jobs listed here (its `if` goes: act runs it without `plan`, and the
 * implied `success()` still waits for those), and its checkout's `ref` is dropped: act only copies
 * the local tree in for a checkout without one, and the snapshot already is the tree that lands on
 * main. act's copy carries no .git, so a stand-in repo whose HEAD names `sha` stands in for the
 * one checkout leaves (no tags: `--promote-changelog` lists them; no objects: the same-commit
 * guard compares names only). Any other `needs.` reference throws, because act runs the jobs
 * without the plan job.
 */
export function releaseJobsWorkflowText(releaseYml, jobs, version, sha) {
  const release = yaml.load(releaseYml)
  const standalone = {}
  for (const name of jobs) {
    const { needs, if: _if, ...job } = release.jobs[name]
    const kept = [needs ?? []].flat().filter((dep) => jobs.includes(dep))
    if (kept.length) job.needs = kept
    const checkout = job.steps.findIndex((step) => step.uses?.startsWith('actions/checkout@'))
    delete job.steps[checkout].with?.ref
    job.steps.splice(checkout + 1, 0, {
      run: `git init --quiet && echo ${sha} > .git/HEAD`,
    })
    standalone[name] = job
  }
  const text = yaml
    .dump(
      {
        name: `verify-release ${jobs.join(' ')}`,
        on: { workflow_dispatch: null },
        jobs: standalone,
      },
      // An expression folded across two lines would escape the substitutions below.
      { lineWidth: -1 },
    )
    .replaceAll('${{ needs.plan.outputs.version }}', version)
    .replaceAll('${{ needs.plan.outputs.sha }}', sha)
  if (text.includes('needs.')) {
    throw new Error(`${jobs.join(', ')} uses a job output besides the version and sha`)
  }
  return text
}

/** The AppImage build with the engine build it downloads from, as verify:linux runs them. */
export const buildLinuxWorkflowText = (releaseYml, version, sha) =>
  releaseJobsWorkflowText(releaseYml, ['build-engine', 'build-linux'], version, sha)
