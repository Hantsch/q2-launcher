// Kit controls render at their size step: the Settings filter and a cvar value control at `sm`
// (28px), the Raw file tab's section select at `xs` (24px). Measured on the real running app.
// Needs a clean fixture like config-header-geometry.mjs - run `npm run ui:seed` first.
import { FLOW_WAIT_BUDGET_MS } from '../lib/flow-wait-budget.mjs'
const TIMEOUT_MS = FLOW_WAIT_BUDGET_MS
const RAW_TAB_LOAD_TIMEOUT_MS = 20_000
const TOLERANCE_PX = 0.5

async function assertHeight(locator, expected, name) {
  await locator.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  const height = await locator.evaluate((el) => el.getBoundingClientRect().height)
  if (Math.abs(height - expected) > TOLERANCE_PX) {
    throw new Error(`${name} measures ${height}px tall, expected ${expected}px`)
  }
}

export default async function kitControlSizes({ page, shot, step }) {
  step('open config module')
  await page.getByTestId('nav-config').click({ timeout: TIMEOUT_MS })

  step('select Plain Profile')
  await page
    .getByTestId('config-profile-row')
    .filter({ hasText: 'Plain Profile' })
    .first()
    .click({ timeout: TIMEOUT_MS })

  step('Settings tab: filter input and first cvar value control are 28px')
  await page.getByTestId('config-tab-settings').click({ timeout: TIMEOUT_MS })
  const filter = page.locator('input[type="text"]:not([aria-labelledby])').first()
  await assertHeight(filter, 28, 'settings filter input')
  const cvarValue = page
    .locator('input[aria-labelledby]:not([type="range"]), select[aria-labelledby]')
    .first()
  await assertHeight(cvarValue, 28, 'first cvar value control')
  await shot('settings-tab')

  step('Raw file tab: section select is 24px')
  await page.getByTestId('config-tab-raw').click({ timeout: TIMEOUT_MS })
  const select = page.getByTestId('config-raw-toolbar-row').locator('select').first()
  await select.waitFor({ state: 'visible', timeout: RAW_TAB_LOAD_TIMEOUT_MS })
  await assertHeight(select, 24, 'raw section select')
  await shot('raw-tab')
}
