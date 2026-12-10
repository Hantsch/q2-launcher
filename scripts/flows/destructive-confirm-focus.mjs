// A destructive confirm opens with Cancel focused, so a reflexive Enter cancels instead of
// destroying: checked on the library's remove dialog and the config profile's discard dialog.
import { libraryCard } from '../lib/flow-common.mjs'
import {
  INSTALL_REMOVE_DISK_ID,
  INSTALL_REMOVE_DISK_NAME,
  writePopulatedFixture,
} from '../lib/fixture.mjs'
import { FLOW_WAIT_BUDGET_MS } from '../lib/flow-wait-budget.mjs'

const TIMEOUT_MS = FLOW_WAIT_BUDGET_MS
const RAW_TAB_LOAD_TIMEOUT_MS = 15_000

export async function setup() {
  writePopulatedFixture()
  return {}
}

async function waitForCancelFocused(page) {
  await page.waitForFunction(
    () => {
      const el = document.activeElement
      return (
        el?.closest('[role="dialog"]') != null &&
        el.tagName === 'BUTTON' &&
        el.textContent?.trim() === 'Cancel'
      )
    },
    undefined,
    { timeout: TIMEOUT_MS },
  )
}

export default async function destructiveConfirmFocus({ page, shot, step }) {
  const dialog = page.getByRole('dialog')

  step('library: the remove dialog opens with Cancel focused')
  await page.getByTestId('nav-library').click({ timeout: TIMEOUT_MS })
  await libraryCard(page, INSTALL_REMOVE_DISK_NAME).waitFor({
    state: 'visible',
    timeout: TIMEOUT_MS,
  })
  await page
    .getByTestId(`installation-remove-${INSTALL_REMOVE_DISK_ID}`)
    .click({ timeout: TIMEOUT_MS })
  await dialog.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  await waitForCancelFocused(page)
  await shot('remove-dialog-cancel-focused')

  step('library: Enter cancels and the installation stays')
  await page.keyboard.press('Enter')
  await dialog.waitFor({ state: 'detached', timeout: TIMEOUT_MS })
  await libraryCard(page, INSTALL_REMOVE_DISK_NAME).waitFor({
    state: 'visible',
    timeout: TIMEOUT_MS,
  })

  step('config: make Plain Profile dirty')
  await page.getByTestId('nav-config').click({ timeout: TIMEOUT_MS })
  await page
    .getByTestId('config-profile-row')
    .filter({ hasText: 'Plain Profile' })
    .first()
    .click({ timeout: TIMEOUT_MS })
  await page.getByTestId('config-tab-raw').click({ timeout: TIMEOUT_MS })
  const label = page.getByText('Start the file with `unbindall`', { exact: true })
  await label.waitFor({ state: 'visible', timeout: RAW_TAB_LOAD_TIMEOUT_MS })
  await label.click({ timeout: TIMEOUT_MS })
  await page.getByTestId('config-tab-unsaved').waitFor({ state: 'visible', timeout: TIMEOUT_MS })

  step('config: the discard dialog opens with Cancel focused')
  await page.getByTestId('config-discard').click({ timeout: TIMEOUT_MS })
  await dialog.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  await waitForCancelFocused(page)
  await shot('discard-dialog-cancel-focused')

  step('config: Enter cancels and the changes stay')
  await page.keyboard.press('Enter')
  await dialog.waitFor({ state: 'detached', timeout: TIMEOUT_MS })
  await page.getByTestId('config-tab-unsaved').waitFor({ state: 'visible', timeout: TIMEOUT_MS })

  step('restore the fixture: discard for real')
  await page.getByTestId('config-discard').click({ timeout: TIMEOUT_MS })
  await page.getByRole('button', { name: 'Discard changes' }).click({ timeout: TIMEOUT_MS })
  await page.getByTestId('config-tab-unsaved').waitFor({ state: 'hidden', timeout: TIMEOUT_MS })
}
