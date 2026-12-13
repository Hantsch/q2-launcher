// Pure formatting of the host-prerequisite report; the probes live in scripts/doctor.mjs. (story 388)

const FIXES = {
  node: (pinned) =>
    `get Node ${pinned} with nvm install ${pinned}, fnm install ${pinned} or volta install node@${pinned}`,
  docker: 'start Docker Desktop',
  data: 'run `npm run engine:data` (downloads the shareware archive)',
  engine: 'run `npm run engine:build` (needs Docker)',
}

const line = (label, probe, needs, fix) => {
  const status = probe.ok ? 'ok' : 'MISSING'
  const parts = [`${label}: ${status}`, probe.detail]
  if (needs) parts.push(needs)
  if (!probe.ok && fix) parts.push(`fix: ${fix}`)
  return parts.filter(Boolean).join(' - ')
}

/** Exit 1: the host cannot run the gates at all; 3: the engine must be rebuilt but cannot be. */
export function diagnose({ node, docker, data, engine }) {
  const lines = [
    line('Node', node, '', FIXES.node(node.pinned ?? 'the .node-version pin')),
    line('Docker daemon', docker, 'needed by an engine rebuild and verify:linux', FIXES.docker),
    line('Shareware data', data, '', FIXES.data),
    line('Engine cache', engine, '', FIXES.engine),
  ]
  let exitCode = 0
  if (!node.ok || !data.ok) exitCode = 1
  else if (!engine.ok && !docker.ok) exitCode = 3
  return { lines, exitCode }
}
