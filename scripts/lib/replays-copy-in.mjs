// Shared helpers of the replays flows (waiting for the demo scan, finding rows, opening a demo,
// clicking Play, reading the engine stub's command/window logs, watching `<gamedir>/demos/_launcher/`
// and main.log). Selectors: `nav-replays`, `replays-demo-row`, `replays-folder-row`
// (`DemoFolderRow.tsx`), `replays-breadcrumb`/`replays-crumb` (`DemoBreadcrumb.tsx`),
// `actionbar-play[data-action="view"]`, `actionbar-action-error` (`ActionBar.tsx`), `replays-refresh`.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { makeFail, pollUntil, sleep } from './flow-common.mjs'
import { FLOW_WAIT_BUDGET_MS } from './flow-wait-budget.mjs'

export const TIMEOUT_MS = FLOW_WAIT_BUDGET_MS

export async function poll(what, fn, timeoutMs = 15_000) {
  const deadline = Date.now() + timeoutMs
  for (;;) {
    const value = await fn()
    if (value) return value
    if (Date.now() >= deadline) throw new Error(`replays-copy-in: timed out waiting for ${what}`)
    await sleep(40)
  }
}

export async function openDemos(page, { all = false } = {}) {
  await page.getByTestId('nav-replays').click({ timeout: TIMEOUT_MS })
  if (all) await showAllInstallations(page)
  await page.getByTestId('replays-demo-list').waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  const refresh = page.getByTestId('replays-refresh')
  await refresh.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  await poll('the demo scan to finish', async () => !(await refresh.isDisabled()), TIMEOUT_MS)
}

/** `openDemos` with every installation shown: the scope defaults to the rail's installation, which
 * hides fixture demos of other installations and lists nothing when no installation is active
 * (story 238). */
export const openAllDemos = (page) => openDemos(page, { all: true })

/** Turns the "All installations" scope on so folders of every installation are listed; their roots
 * are then labelled "<installation> · <game dir>". */
export async function showAllInstallations(page) {
  const toggle = page.getByTestId('replays-scope-all')
  await toggle.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  if ((await toggle.getAttribute('aria-checked')) !== 'true')
    await toggle.click({ timeout: TIMEOUT_MS })
}

/** Opens the folder rows named by `names`, one level per name (root labels match by substring).
 * Demo rows exist only inside a folder, so a flow opens its folder before touching a row. */
export async function openFolder(page, ...names) {
  for (const name of names) {
    const row = page
      .getByTestId('replays-folder-row')
      .filter({ has: page.getByTestId('replays-folder-name').filter({ hasText: name }) })
    const exact = row.filter({
      has: page.getByTestId('replays-folder-name').getByText(name, { exact: true }),
    })
    const target = (await exact.count()) > 0 ? exact.first() : row.first()
    await target.dblclick({ timeout: TIMEOUT_MS })
    await poll(
      `the breadcrumb to end at "${name}"`,
      async () =>
        ((await page.getByTestId('replays-crumb').last().textContent()) ?? '').includes(name),
      TIMEOUT_MS,
    )
  }
}

/** `openDemos` plus opening the only root folder; throws unless exactly one root exists. */
export async function openDemosRoot(page) {
  await openAllDemos(page)
  const roots = page.getByTestId('replays-folder-row')
  await roots.first().waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  const count = await roots.count()
  if (count !== 1) {
    throw new Error(`replays-copy-in: openDemosRoot needs exactly one root folder, found ${count}`)
  }
  await roots.first().dblclick({ timeout: TIMEOUT_MS })
  await page.getByTestId('replays-breadcrumb').waitFor({ state: 'visible', timeout: TIMEOUT_MS })
}

export async function selectDemo(page, fileName) {
  await page
    .getByTestId('replays-demo-row')
    .filter({ hasText: fileName })
    .first()
    .click({ timeout: TIMEOUT_MS })
  await page
    .locator('[data-testid="actionbar-play"][data-action="view"]')
    .waitFor({ state: 'visible', timeout: TIMEOUT_MS })
}

export function copiesIn(demosDir) {
  try {
    return readdirSync(join(demosDir, '_launcher'))
  } catch {
    return []
  }
}

export function snapshot(path) {
  const info = statSync(path)
  return { bytes: readFileSync(path).toString('base64'), mtimeMs: info.mtimeMs }
}

export function assertUnchanged(label, path, before) {
  const after = snapshot(path)
  if (after.bytes !== before.bytes) throw new Error(`replays-copy-in: ${label} bytes changed`)
  if (after.mtimeMs !== before.mtimeMs) throw new Error(`replays-copy-in: ${label} mtime changed`)
}

export function launchLines(logPath) {
  const content = existsSync(logPath) ? readFileSync(logPath, 'utf8') : ''
  return content.split(/\r?\n/).filter((l) => l.includes('launching'))
}

/** Waits until the demo scan finished: the first `index.read` on mount can render a stale/empty
 * snapshot before the scan this same mount triggers swaps the whole list in, so `replays-refresh`
 * re-enabling is the real "settled" signal. */
export async function waitForDemosScanToFinish(
  page,
  { timeout = TIMEOUT_MS, label = 'replays' } = {},
) {
  const refresh = page.getByTestId('replays-refresh')
  await refresh.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  const deadline = Date.now() + timeout
  while (await refresh.isDisabled()) {
    if (Date.now() >= deadline)
      throw new Error(`${label}: timed out waiting for the demo scan to finish`)
    await sleep(100)
  }
}

export const waitForScan = waitForDemosScanToFinish

export function rowFor(page, text, testId = 'replays-demo-row') {
  return page.getByTestId(testId).filter({ hasText: text })
}

export async function waitForRowCount(page, count, testId = 'replays-demo-row') {
  await page.waitForFunction(
    ([id, expected]) => document.querySelectorAll(`[data-testid="${id}"]`).length >= expected,
    [testId, count],
    { timeout: TIMEOUT_MS },
  )
}

function fileLines(path) {
  return existsSync(path)
    ? readFileSync(path, 'utf8')
        .split(/\r?\n/)
        .filter((l) => l.length > 0)
    : []
}

/** Every command the engine stub ran (`Q2L_UI_ENGINE_COMMAND_LOG`). */
export const commands = fileLines

/** Every window-geometry line the engine stub logged (`Q2L_UI_ENGINE_WINDOW_LOG`). */
export const windowLines = fileLines

/** The stage geometry the game was launched with (`+set vid_geometry` on main.log's last launching line). */
export async function launchGeometry(logPath, { fail = defaultFail } = {}) {
  const deadline = Date.now() + 10_000
  for (;;) {
    const line = launchLines(logPath).pop()
    const m = line ? /\+set vid_geometry ((\d+)x(\d+)\+?(-?\d+)\+?(-?\d+))/.exec(line) : null
    if (m) return { raw: m[1], w: Number(m[2]), h: Number(m[3]), x: Number(m[4]), y: Number(m[5]) }
    if (Date.now() >= deadline)
      fail(`main.log has no launching line with a vid_geometry: ${JSON.stringify(line)}`)
    await sleep(150)
  }
}

const defaultFail = makeFail('replays')

/** `expect(cond, message)` that throws `<flow>: <message>`. */
export const makeExpect = (flow) => {
  const fail = makeFail(flow)
  return (cond, message) => {
    if (!cond) fail(message)
  }
}

/** The timeline strip's position in whole seconds. */
export const positionS = async (page) =>
  Number(await page.getByTestId('replays-timeline-seek').getAttribute('aria-valuenow'))

/** The play/pause toggle's face: its `aria-label` names the click's outcome (`Play` or `Pause`). */
export const toggleFace = (toggle) => toggle.getAttribute('aria-label')

/** Waits for the toggle to show `expected`, naming the face it showed when the budget ran out. */
export const waitForToggleFace = (toggle, expected) =>
  pollUntil(
    async () => (await toggleFace(toggle)) === expected,
    async () =>
      `the play/pause toggle to read "${expected}" (it reads "${await toggleFace(toggle)}")`,
  )

/** Requires the toggle's face right now, for a state that must not have moved. */
export async function expectToggleFace(toggle, expected, label) {
  const face = await toggleFace(toggle)
  if (face !== expected)
    throw new Error(`${label}: the toggle reads "${face}", expected "${expected}"`)
}

/** The paused position must read the same for this long: more than two 250 ms engine readbacks. */
const FROZEN_SAMPLES = 6
/** A negative observation window: the position is sampled every 100 ms and may never move. */
const FROZEN_HOLD_MS = 1_200

/** Waits until the strip's position has read the same for `FROZEN_SAMPLES` samples in a row. */
export async function waitForFrozen(page, label) {
  let last = Number.NaN
  let same = 0
  await pollUntil(
    async () => {
      const seen = await positionS(page)
      same = seen === last ? same + 1 : 1
      last = seen
      return same >= FROZEN_SAMPLES
    },
    async () => `the position to freeze after ${label} (it reads ${last} s)`,
  )
  return last
}

/** Requires the strip's position to stay at `frozenS` for `FROZEN_HOLD_MS`. */
export async function expectFrozen(page, frozenS, label) {
  for (let i = 0; i < FROZEN_HOLD_MS / 100; i++) {
    await sleep(100)
    const seen = await positionS(page)
    if (seen !== frozenS)
      throw new Error(`${label}: the position moved from ${frozenS} s to ${seen} s`)
  }
}

/** The whole second the open comment field says it is for. */
export async function commentFieldS(page) {
  const formText = (await page.getByTestId('replays-timeline-comment-form').textContent()) ?? ''
  const shownTime = /Comment at (\d+):(\d\d)/.exec(formText)
  if (!shownTime) throw new Error(`the field shows no time: ${JSON.stringify(formText)}`)
  return Number(shownTime[1]) * 60 + Number(shownTime[2])
}

/**
 * `expectCommands(expected, label)` for a flow's engine command log: waits until the stub ran
 * `expected` (a list, or a count) commands, lets a double-fired command reach the log during the
 * settle window, then requires exactly that. Resolves to the commands run. `timeoutMs` covers the
 * control cfg poll + ACK + logfile tail + position push; `settleMs` is long enough that a failing seq
 * guard would have re-run a command several loop ticks over.
 */
export const makeEngineCommandsExpecter =
  (logPath, fail, { timeoutMs = 5_000, settleMs = 700 } = {}) =>
  async (expected, label) => {
    const count = Array.isArray(expected) ? expected.length : expected
    const want = JSON.stringify(expected)
    const deadline = Date.now() + timeoutMs
    while (commands(logPath).length < count) {
      if (Date.now() >= deadline) {
        fail(`${label}: engine ran ${JSON.stringify(commands(logPath))}, expected ${want}`)
      }
      await sleep(50)
    }
    await sleep(settleMs)
    const ran = commands(logPath)
    const exact = Array.isArray(expected) ? JSON.stringify(ran) === want : ran.length === count
    if (!exact) fail(`${label}: engine ran ${JSON.stringify(ran)}, expected exactly ${want}`)
    return ran
  }

/**
 * `waitForSidecar(predicate, why)` over `read()` (the sidecar as parsed so far, or null while it
 * is not readable): resolves to the first value `predicate` accepts.
 */
export const makeSidecarWaiter =
  (read, fail, { timeoutMs = TIMEOUT_MS } = {}) =>
  async (predicate, why) => {
    const deadline = Date.now() + timeoutMs
    for (;;) {
      const current = read()
      if (current !== null && predicate(current)) return current
      if (Date.now() > deadline) fail(`${why} - sidecar is ${JSON.stringify(current)}`)
      await sleep(100)
    }
  }
