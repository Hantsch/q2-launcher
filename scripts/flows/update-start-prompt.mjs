// The start-up question: when a newer launcher is found at start, a dialog asks "Update now" or
// "Later". One app session: no dialog on a plain start or a failed check, the dialog on a found
// update, "Later" closes it and keeps the titlebar control, "Update now" closes it and runs
// `update:download` (refused in an unpackaged build, which toasts `appUpdate.error.notAvailable`).
import { invoke } from '../lib/flow-common.mjs'
import { FLOW_WAIT_BUDGET_MS } from '../lib/flow-wait-budget.mjs'

const TIMEOUT_MS = FLOW_WAIT_BUDGET_MS
const VERSION = '9.9.9-e2e'
const NOT_AVAILABLE_TEXT = 'There is no update to download right now.'

async function simulateAppUpdate(page, scenario) {
  const outcome = await invoke(page, 'dev:simulateAppUpdate', scenario)
  if (outcome?.ok === false) {
    throw new Error(
      `dev:simulateAppUpdate(${scenario.scenario}) failed: ${JSON.stringify(outcome)}`,
    )
  }
}

export default async function updateStartPromptFlow({ page, step, shot }) {
  const dialog = page.getByTestId('update-start-prompt')

  step('a plain start shows no question and navigation works')
  await page.getByTestId('nav-library').click({ timeout: TIMEOUT_MS })
  await page.getByTestId('nav-home').click({ timeout: TIMEOUT_MS })
  if ((await dialog.count()) !== 0) throw new Error('expected no start prompt on a plain start')

  step('a failed check shows no question')
  await simulateAppUpdate(page, { scenario: 'checkFailed', reason: 'network' })
  if ((await dialog.count()) !== 0) throw new Error('expected no start prompt after a failed check')

  step('an update found at start asks, naming both versions')
  await simulateAppUpdate(page, { scenario: 'startupFound', version: VERSION })
  await dialog.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  const text = await dialog.innerText()
  if (!text.includes(VERSION) || !/\d+\.\d+\.\d+/.test(text.replace(VERSION, ''))) {
    throw new Error(
      `expected the prompt to name the running and the new version, got ${JSON.stringify(text)}`,
    )
  }
  await page
    .getByTestId('update-start-prompt-confirm')
    .waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  await page
    .getByTestId('update-start-prompt-later')
    .waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  await shot('prompt-open')

  step('Later closes the question and keeps the titlebar control')
  await page.getByTestId('update-start-prompt-later').click({ timeout: TIMEOUT_MS })
  await dialog.waitFor({ state: 'detached', timeout: TIMEOUT_MS })
  await page.getByTestId('nav-update').waitFor({ state: 'visible', timeout: TIMEOUT_MS })

  step('Update now closes the question and starts the download')
  await simulateAppUpdate(page, { scenario: 'startupFound', version: VERSION })
  await dialog.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  await page.getByTestId('update-start-prompt-confirm').click({ timeout: TIMEOUT_MS })
  await dialog.waitFor({ state: 'detached', timeout: TIMEOUT_MS })
  await page
    .getByText(NOT_AVAILABLE_TEXT)
    .first()
    .waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  await shot('update-now-ran-download')

  console.log(
    'update-start-prompt: no question on a plain start or failed check; a found update asks naming both versions; Later keeps the control; Update now runs the download',
  )
}
