import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/** The Node version CI and releases run on; `.node-version` is its single source. */
export function readPinnedNode(root) {
  return readFileSync(join(root, '.node-version'), 'utf8').trim()
}

const major = (version) => String(version).replace(/^v/, '').split('.')[0]

/** A different minor or patch is fine; a different major changes the runtime the tests ran on. */
export function nodeParity(pinned, actual) {
  if (major(pinned) === major(actual)) return { ok: true, message: '' }
  return {
    ok: false,
    message:
      `Node ${actual} is running, but this repo is pinned to Node ${pinned} (.node-version), ` +
      `so results here may not match CI. Run: nvm install ${pinned} && nvm use ${pinned}`,
  }
}

/** Warns once; never throws, so an unreadable pin cannot stop a test run. */
export function warnOnNodeMismatch({ root, actual = process.versions.node, warn = console.warn }) {
  try {
    const { ok, message } = nodeParity(readPinnedNode(root), actual)
    if (!ok) warn(`[node-parity] ${message}`)
  } catch {
    // no pin to compare against
  }
}

/** Gates refuse: returns false (after printing the reason) when the major differs. */
export function refuseOnNodeMismatch({
  root,
  actual = process.versions.node,
  error = console.error,
}) {
  const { ok, message } = nodeParity(readPinnedNode(root), actual)
  if (!ok) error(`[node-parity] ${message}`)
  return ok
}
