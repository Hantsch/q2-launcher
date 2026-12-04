// resources/engine/SOURCE.txt: the engine's provenance, written by engine:build and checked before packaging. (story 316)
import { createHash } from 'node:crypto'

export const ARTEFACTS = ['q2pro.js', 'q2pro.wasm']

export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')

// The emsdk image reference the toolchain Dockerfile starts from.
export function readEmsdkImage(dockerfile) {
  const m = /^FROM\s+(\S+@sha256:[0-9a-f]{64})/m.exec(dockerfile)
  if (!m) throw new Error('engine/docker/Dockerfile: no FROM image pinned by sha256 digest')
  return m[1]
}

/** patches: [{ name, sha256 }] in apply order; artefacts: { 'q2pro.js': hex, 'q2pro.wasm': hex }. */
export function formatSourceInfo({ repo, commit, patches, emsdk, artefacts }) {
  return [
    `upstream: ${repo} ${commit}`,
    ...patches.map((p) => `patch: ${p.sha256} ${p.name}`),
    `emsdk: ${emsdk}`,
    ...ARTEFACTS.map((name) => `sha256: ${artefacts[name]} ${name}`),
    '',
  ].join('\n')
}

export function parseSourceInfo(text) {
  const info = { upstream: null, patches: [], emsdk: null, artefacts: {} }
  for (const line of text.split(/\r?\n/)) {
    const [key, ...rest] = line.split(' ')
    if (key === 'upstream:') info.upstream = { repo: rest[0], commit: rest[1] }
    else if (key === 'patch:') info.patches.push({ sha256: rest[0], name: rest.slice(1).join(' ') })
    else if (key === 'emsdk:') info.emsdk = rest[0]
    else if (key === 'sha256:') info.artefacts[rest.slice(1).join(' ')] = rest[0]
  }
  return info
}
