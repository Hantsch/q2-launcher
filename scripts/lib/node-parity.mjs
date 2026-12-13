import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/** The Node version CI and releases run on; `.node-version` is its single source. */
export function readPinnedNode(root) {
  return readFileSync(join(root, '.node-version'), 'utf8').trim()
}

const major = (version) => String(version).replace(/^v/, '').split('.')[0]

const bare = (version) => String(version).replace(/^v/, '')

function howToGet(pinned) {
  return [
    `  nvm install ${pinned} && nvm use ${pinned}`,
    `  fnm install ${pinned} && fnm use ${pinned}`,
    `  volta install node@${pinned}`,
  ].join('\n')
}

function refusal(reason, pinned) {
  return `${reason}\nGet the pinned Node with one of:\n${howToGet(pinned)}`
}

/**
 * Electron run as Node reports a plain Node version, so it is refused by its own marker. Gates
 * (`exact`) need the pinned patch; a plain test run only needs the same major.
 */
export function nodeParity(pinned, actual, { exact = false, electron } = {}) {
  if (typeof electron === 'string' && electron !== '') {
    return {
      ok: false,
      message: refusal(
        `Node ${actual} is Electron ${electron}'s bundled Node, not a standalone Node ${pinned} (.node-version).`,
        pinned,
      ),
    }
  }
  const sameMajor = major(pinned) === major(actual)
  if (sameMajor && (!exact || bare(actual) === bare(pinned))) return { ok: true, message: '' }
  return {
    ok: false,
    message: refusal(
      `Node ${actual} is running, but this repo is pinned to Node ${pinned} (.node-version), so results here may not match CI.`,
      pinned,
    ),
  }
}

/** Warns once; never throws, so an unreadable pin cannot stop a test run. */
export function warnOnNodeMismatch({
  root,
  actual = process.versions.node,
  electron = process.versions.electron,
  warn = console.warn,
}) {
  try {
    const { ok, message } = nodeParity(readPinnedNode(root), actual, { exact: false, electron })
    if (!ok) warn(`[node-parity] ${message}`)
  } catch {
    // no pin to compare against
  }
}

/** Gates refuse: returns false (after printing the reason) unless Node is exactly the pin. */
export function refuseOnNodeMismatch({
  root,
  actual = process.versions.node,
  electron = process.versions.electron,
  error = console.error,
}) {
  const { ok, message } = nodeParity(readPinnedNode(root), actual, { exact: true, electron })
  if (!ok) error(`[node-parity] ${message}`)
  return ok
}
