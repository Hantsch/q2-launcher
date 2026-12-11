// Launch parameters per installation, typed in the Library row, saved as an argument list and
// handed to the game by Play and by Join alike. Fixture: the servers-join install (a spawnable
// stand-in client that logs its argv) and one loopback responder for the Join step (story 365).
import {
  SERVERS_DISABLED_SOURCES,
  SERVERS_SCAN_SETTINGS_SEED,
  writeJoinFixture,
} from '../lib/fixture.mjs'
import { makeResponderBinder, closeResponder } from '../lib/servers-stub.mjs'
import {
  armPhaseListener,
  readFinishedAt,
  waitForFinishedAtChange,
  waitForPhase,
} from '../lib/servers-flow.mjs'
import { invoke, launchLines, makeFail, nextLaunchLine, pollUntil } from '../lib/flow-common.mjs'
import { FLOW_WAIT_BUDGET_MS } from '../lib/flow-wait-budget.mjs'

export const variant = 'installation-launch-params'

const TIMEOUT_MS = FLOW_WAIT_BUDGET_MS
const SCAN_SETTLE_TIMEOUT_MS = 15_000
const LAUNCH_TIMEOUT_MS = 15_000
const FIXED_ADDED_AT = '2026-01-01T00:00:00.000Z'
const TYPED = '+set rate 25000 +set name "a b"'
const SAVED_ARGS = ['+set', 'rate', '25000', '+set', 'name', 'a b']

const bindResponder = makeResponderBinder((hostname, playerLines) => ({
  infoLine:
    `\\gamename\\baseq2\\hostname\\${hostname}\\mapname\\q2dm1\\clients\\${playerLines.length}` +
    '\\maxclients\\8\\version\\3.20',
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
        ...SERVERS_SCAN_SETTINGS_SEED,
        minSpacingMs: 0,
        autoRefreshEnabled: false,
      },
    },
  })
  spawnable = fixture.spawnable
  return {}
}

export async function teardown() {
  await closeResponder(server)
}

export default async function installationLaunchParams({ page, step, shot }) {
  if (!spawnable) {
    console.log(
      'installation-launch-params: SKIPPING LOUDLY - resources/bin/7za.exe was not vendored locally ' +
        '(`npm run fetch:7za` never ran), so there is no spawnable stand-in client.',
    )
    return
  }

  const field = page.getByTestId('installation-launch-params')
  const save = page.getByTestId('installation-launch-params-save')
  const bar = page.getByTestId('actionbar-play')
  const { logPath } = await invoke(page, 'app:getInfo')
  const fail = makeFail(variant)

  const storedArgs = async () => {
    const installations = await invoke(page, 'installations:list')
    return installations[0].launchArgs
  }
  const openLibrary = async () => {
    await page.getByTestId('nav-library').click({ timeout: TIMEOUT_MS })
    await field.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  }
  // The Library view unmounts on the way out, so its field is rebuilt from the stored record.
  const leaveLibrary = async () => {
    await page.getByTestId('nav-servers').click({ timeout: TIMEOUT_MS })
    await field.waitFor({ state: 'hidden', timeout: TIMEOUT_MS })
  }
  const saveText = async (text, expectedArgs) => {
    await field.fill(text)
    await save.click({ timeout: TIMEOUT_MS })
    await pollUntil(
      async () => JSON.stringify(await storedArgs()) === JSON.stringify(expectedArgs),
      `the stored launch parameters to become ${JSON.stringify(expectedArgs)}`,
    )
  }
  // The stand-in client exits within milliseconds; the next press needs the phase back at idle.
  const launchLine = async (act) => {
    const before = launchLines(logPath).length
    await armPhaseListener(page)
    await act()
    const line = await nextLaunchLine(logPath, before, LAUNCH_TIMEOUT_MS)
    await waitForPhase(page, 'exited', LAUNCH_TIMEOUT_MS)
    return line
  }

  step('the field shows the stored value')
  await openLibrary()
  if ((await field.inputValue()) !== '') fail('the field is not empty before anything is saved')
  if ((await storedArgs()).length !== 0) fail('the installation starts with stored parameters')
  await saveText(TYPED, SAVED_ARGS)
  await leaveLibrary()
  await openLibrary()
  if ((await field.inputValue()) !== TYPED) {
    fail(
      `the field does not show the stored value, got ${JSON.stringify(await field.inputValue())}`,
    )
  }
  await shot('launch-params-saved')

  step('Play starts the game with the parameters')
  const playLine = await launchLine(() => bar.click({ timeout: TIMEOUT_MS }))
  if (!playLine.includes('+set rate 25000')) {
    fail(`Play did not pass the parameters: ${JSON.stringify(playLine)}`)
  }

  step('Join starts the game with the parameters')
  await page.getByTestId('nav-servers').click({ timeout: TIMEOUT_MS })
  const refreshAll = page.getByTestId('servers-refresh')
  await refreshAll.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  const finishedAtBefore = await readFinishedAt(page)
  await refreshAll.click({ timeout: TIMEOUT_MS })
  await waitForFinishedAtChange(page, finishedAtBefore, SCAN_SETTLE_TIMEOUT_MS)
  const row = page.getByTestId(`servers-row-${server.address}`)
  await row.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  await row.click({ timeout: TIMEOUT_MS })
  const joinLine = await launchLine(() => bar.click({ timeout: TIMEOUT_MS }))
  const rateAt = joinLine.indexOf('+set rate 25000')
  const connectAt = joinLine.indexOf(`+connect ${server.address}`)
  if (rateAt === -1 || connectAt === -1 || rateAt > connectAt) {
    fail(`Join did not pass the parameters before +connect: ${JSON.stringify(joinLine)}`)
  }

  step('an unbalanced quote is refused and nothing is saved')
  await openLibrary()
  await field.fill('+set name "a')
  await save.click({ timeout: TIMEOUT_MS })
  await page
    .getByTestId('installation-launch-params-error')
    .waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  if (JSON.stringify(await storedArgs()) !== JSON.stringify(SAVED_ARGS)) {
    fail('a refused value changed the stored parameters')
  }
  await shot('launch-params-refused')

  step('an emptied field launches without parameters')
  await saveText('', [])
  const emptyLine = await launchLine(() => bar.click({ timeout: TIMEOUT_MS }))
  if (emptyLine.includes('+set rate')) {
    fail(`Play still passed the cleared parameters: ${JSON.stringify(emptyLine)}`)
  }
}
