import { existsSync, readFileSync } from 'node:fs'
import { FLOW_WAIT_BUDGET_MS } from './flow-wait-budget.mjs'

// Primitives every flow script needs; flow-specific helpers live next to the flows that share them.
export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * Polls `predicate` until it is truthy. The default timeout is the one flow wait budget; pass only
 * a longer, named product timeout, never a shorter one. `description` may be a function so a
 * failure message can report state read at the moment of giving up (story 355).
 */
export async function pollUntil(
  predicate,
  description,
  { timeoutMs = FLOW_WAIT_BUDGET_MS, intervalMs = 100 } = {},
) {
  const deadline = Date.now() + timeoutMs
  for (;;) {
    if (await predicate()) return
    if (Date.now() >= deadline) {
      const text = typeof description === 'function' ? await description() : description
      throw new Error(`timed out after ${timeoutMs} ms waiting for: ${text}`)
    }
    await sleep(intervalMs)
  }
}

/** `fail(msg)` throws `<prefix>: <msg>`, so a failing run names the flow that threw. */
export const makeFail = (prefix) => (message) => {
  throw new Error(`${prefix}: ${message}`)
}

/** Plain-text read of a stand-in client's log; empty until the first write. */
export const readLog = (logPath) => (existsSync(logPath) ? readFileSync(logPath, 'utf8') : '')

/** Every "launching" line of a client log, oldest first. */
export const launchLines = (logPath) =>
  readLog(logPath)
    .split(/\r?\n/)
    .filter((line) => line.includes('launching'))

/** Waits for a "launching" line beyond the `before` already seen and returns the newest. */
export async function nextLaunchLine(logPath, before, timeoutMs = 10_000) {
  const deadline = Date.now() + timeoutMs
  for (;;) {
    const lines = launchLines(logPath)
    if (lines.length > before) return lines[lines.length - 1]
    if (Date.now() >= deadline) throw new Error('timed out waiting for a new "launching" line')
    await sleep(150)
  }
}

export async function invoke(page, channel, payload) {
  return page.evaluate(({ ch, p }) => window.q2.invoke(ch, p), { ch: channel, p: payload })
}

/** Flips an installation's simulated launch phase through the dev-only channel, no game process. */
export async function simulateLaunch(page, installationId, phase) {
  const outcome = await invoke(page, 'dev:simulateLaunch', { installationId, phase })
  if (!outcome?.ok) {
    throw new Error(`dev:simulateLaunch(${phase}) failed: ${JSON.stringify(outcome)}`)
  }
}

/** Library -> "Add an installation" menu -> the entry whose label starts with `label` (the item's
 * accessible name carries its hint after the label, so the match is by prefix). */
export async function openLibraryAddEntry(page, label, timeout = FLOW_WAIT_BUDGET_MS) {
  await page.getByTestId('nav-library').click({ timeout })
  await page.getByTestId('library-add').click({ timeout })
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  await page.getByRole('menuitem', { name: new RegExp(`^${escaped}`) }).click({ timeout })
}

/** A library entry, located by its name heading; `container` is the card's own selector (the
 * library renders cards as `div.items-start` rows, the repair list as `li`). */
export function libraryCard(page, name, container = 'div.items-start') {
  return page.locator(container).filter({ has: page.getByRole('heading', { name, exact: true }) })
}

/** A rail tile by installation name. `scope` picks how it is found: inside the `aside` rail
 * (default), anywhere on the page by role, or by its `installation-tile` testid + aria-label. */
export function railTile(page, name, scope = 'aside') {
  if (scope === 'testid') {
    return page.locator(`[data-testid="installation-tile"][aria-label="${name}"]`)
  }
  const root = scope === 'aside' ? page.locator('aside') : page
  return root.getByRole('button', { name, exact: true })
}
