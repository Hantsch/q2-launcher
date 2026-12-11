// Joining a server by typing its address in the Servers header (story 364). Same fixture shape as
// `servers-actionbar-join.mjs` - one loopback responder that asks for a password - and the same
// proof: the stand-in client's newest `launching` line in main.log. Typed addresses go through the
// one join flow, so an address the scan already knows prompts for its password and one it does not
// know launches straight away. The minimum-window step runs first: the launcher minimizes its
// own window while the stand-in client runs, and a minimized window ignores `setSize`.
import { SERVERS_DISABLED_SOURCES, writeJoinFixture } from '../lib/fixture.mjs'
import { makeResponderBinder, closeResponder } from '../lib/servers-stub.mjs'
import {
  armPhaseListener,
  readFinishedAt,
  waitForFinishedAtChange,
  waitForPhase,
} from '../lib/servers-flow.mjs'
import { invoke, launchLines, nextLaunchLine, readLog } from '../lib/flow-common.mjs'
import { FLOW_WAIT_BUDGET_MS } from '../lib/flow-wait-budget.mjs'
import { resize } from '../lib/harness.mjs'

export const variant = 'servers-join-by-address'

const TIMEOUT_MS = FLOW_WAIT_BUDGET_MS
const SCAN_SETTLE_TIMEOUT_MS = 15_000
const LAUNCH_TIMEOUT_MS = 15_000
const CONNECT_CFG_NAME = 'q2launcher-connect.cfg'
const FIXED_ADDED_AT = '2026-01-01T00:00:00.000Z'
const MIN_VIEWPORT = { width: 940, height: 620 }

const bindResponder = makeResponderBinder((hostname, playerLines) => ({
  infoLine:
    `\\gamename\\baseq2\\hostname\\${hostname}\\mapname\\q2dm1\\clients\\${playerLines.length}` +
    '\\maxclients\\8\\version\\3.20\\needpass\\1',
  playerLines,
}))

let server = null
let spawnable = true

export async function setup() {
  server = await bindResponder('Fixture Server A', ['3 9 "Alpha1"'])
  const fixture = writeJoinFixture({
    variant,
    servers: {
      sources: SERVERS_DISABLED_SOURCES,
      favourites: [],
      manualServers: [{ address: server.address, origin: 'manual', addedAt: FIXED_ADDED_AT }],
      history: [],
      scan: {
        concurrency: 4,
        timeoutMs: 500,
        retries: 0,
        minSpacingMs: 0,
        autoScanOnOpen: false,
        autoRefreshEnabled: false,
        autoRefreshIntervalMs: 60_000,
      },
    },
  })
  spawnable = fixture.spawnable
  return {}
}

export async function teardown() {
  await closeResponder(server)
}

export default async function serversJoinByAddress({ page, app, step, shot }) {
  if (!spawnable) {
    console.log(
      'servers-join-by-address: SKIPPING LOUDLY - resources/bin/7za.exe was not vendored locally ' +
        '(`npm run fetch:7za` never ran), so there is no spawnable stand-in client.',
    )
    return
  }

  const input = page.getByTestId('servers-join-address-input')
  const submit = page.getByTestId('servers-join-address-submit')
  const reason = page.getByTestId('servers-join-address-reason')
  const { logPath } = await invoke(page, 'app:getInfo')

  const joinLine = async (before, act) => {
    await armPhaseListener(page)
    await act()
    const line = await nextLaunchLine(logPath, before, LAUNCH_TIMEOUT_MS)
    await waitForPhase(page, 'exited', LAUNCH_TIMEOUT_MS)
    return line
  }

  await page.getByTestId('nav-servers').click({ timeout: TIMEOUT_MS })
  const refreshAll = page.getByTestId('servers-refresh')
  await refreshAll.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  const finishedAtBefore = await readFinishedAt(page)
  await refreshAll.click({ timeout: TIMEOUT_MS })
  await waitForFinishedAtChange(page, finishedAtBefore, SCAN_SETTLE_TIMEOUT_MS)
  await page
    .getByTestId(`servers-row-${server.address}`)
    .waitFor({ state: 'visible', timeout: TIMEOUT_MS })

  step('the join field can still be clicked at the minimum window size')
  await resize(app, MIN_VIEWPORT)
  const viewport = await page.evaluate(() => ({
    width: window.innerWidth,
    height: window.innerHeight,
  }))
  if (viewport.width !== MIN_VIEWPORT.width) {
    throw new Error(
      `the window is ${viewport.width}px wide, not ${MIN_VIEWPORT.width}: it did not resize`,
    )
  }
  // A disabled Join takes no pointer events, so the hit test needs an address that enables it.
  await input.fill('127.0.0.1')
  for (const [name, locator] of [
    ['join input', input],
    ['Join button', submit],
  ]) {
    const clickable = await locator.evaluate((el) => {
      const r = el.getBoundingClientRect()
      const x = r.left + r.width / 2
      const y = r.top + r.height / 2
      const hit =
        x >= 0 && y >= 0 && x < innerWidth && y < innerHeight && document.elementFromPoint(x, y)
      return !!hit && el.contains(hit)
    })
    if (!clickable) throw new Error(`the ${name} cannot be clicked at ${MIN_VIEWPORT.width}px wide`)
  }
  await shot('join-address-min-window')

  step('an unparseable address disables Join with its reason')
  await input.fill('a:b:c')
  await reason.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  if (!((await reason.textContent()) ?? '').trim()) {
    throw new Error('expected a visible reason next to the disabled Join')
  }
  if (!(await submit.isDisabled())) {
    throw new Error('expected Join to be disabled for an unparseable address')
  }
  const launchesBefore = launchLines(logPath).length
  await shot('join-address-invalid')

  step('a typed address joins the active installation')
  await input.fill('127.0.0.1')
  const lineDefaultPort = await joinLine(launchesBefore, () => input.press('Enter'))
  if (!lineDefaultPort.includes('+connect 127.0.0.1:27910')) {
    throw new Error(
      `expected the newest "launching" line to contain "+connect 127.0.0.1:27910", got ${JSON.stringify(lineDefaultPort)}`,
    )
  }

  await input.fill('host.example:27911')
  const lineWithPort = await joinLine(launchLines(logPath).length, () =>
    submit.click({ timeout: TIMEOUT_MS }),
  )
  if (!lineWithPort.includes('+connect host.example:27911')) {
    throw new Error(
      `expected the newest "launching" line to contain "+connect host.example:27911", got ${JSON.stringify(lineWithPort)}`,
    )
  }
  await shot('join-address-joined')

  step('a typed password-protected server asks for the password')
  await input.fill(server.address)
  await submit.click({ timeout: TIMEOUT_MS })
  const passwordDialog = page.getByTestId('servers-join-password')
  await passwordDialog.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  await shot('join-address-password')

  const launchesBeforePassword = launchLines(logPath).length
  await passwordDialog.locator('input[type="password"]').fill('hunter2 x')
  const expectedTail = `+exec ${CONNECT_CFG_NAME} +connect ${server.address}`
  const linePassword = await joinLine(launchesBeforePassword, () =>
    page.getByTestId('servers-join-password-submit').click({ timeout: TIMEOUT_MS }),
  )
  if (!linePassword.trimEnd().endsWith(expectedTail)) {
    throw new Error(
      `expected the newest "launching" line to end with ${JSON.stringify(expectedTail)}, got ${JSON.stringify(linePassword)}`,
    )
  }
  if (readLog(logPath).includes('hunter2')) {
    throw new Error('main.log contains the literal join password "hunter2"')
  }
}
