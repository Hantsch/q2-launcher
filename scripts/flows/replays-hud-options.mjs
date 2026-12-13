// The HUD menu of the timeline strip: in integrated mode unchecking "2D HUD" turns the status bar
// item off and disabled. Uses the renderer's fake engine for integrated mode (same seam as
// `replays-integrated-timeline.mjs`).
//
// Selectors: `replays-timeline`, `replays-hud-menu`, menu items by their role and name.
import {
  REPLAYS_INTEGRATED_VARIANT,
  REPLAYS_PLAY_BASE_DEMO,
  REPLAYS_PLAY_CTF_DEMO,
  writeReplaysIntegratedFixture,
} from '../lib/fixture.mjs'
import { fakeEngineCounters } from '../lib/fake-engine.mjs'
import { variantUserDataDir } from '../lib/harness.mjs'
import { makeFail } from '../lib/flow-common.mjs'
import { waitForStateJson } from '../lib/state-json.mjs'
import { openDemos, openFolder, poll, selectDemo, TIMEOUT_MS } from '../lib/replays-copy-in.mjs'

export const variant = REPLAYS_INTEGRATED_VARIANT

export async function setup() {
  const fixture = writeReplaysIntegratedFixture()
  return { env: { ...fixture.env } }
}

const fail = makeFail('replays-hud-options')

export default async function replaysHudOptions({ page, step, shot }) {
  const play = page.locator('[data-testid="actionbar-play"][data-action="view"]')
  const timeline = page.getByTestId('replays-timeline')
  const menuButton = page.getByTestId('replays-hud-menu')
  const item = (name) => page.getByRole('menuitemcheckbox', { name, exact: true })

  step('unchecking 2D HUD turns the status bar off and disables it')
  await openDemos(page)
  await openFolder(page, 'ctf')
  await selectDemo(page, REPLAYS_PLAY_CTF_DEMO)
  await poll('Play to be enabled', async () => !(await play.isDisabled()), TIMEOUT_MS)
  await play.click({ timeout: TIMEOUT_MS })
  await timeline.waitFor({ state: 'visible', timeout: 15_000 })
  await menuButton.click({ timeout: TIMEOUT_MS })
  await item('2D HUD').click({ timeout: TIMEOUT_MS })
  await poll(
    'the 2D HUD item to be unchecked',
    async () => (await item('2D HUD').getAttribute('aria-checked')) === 'false',
    TIMEOUT_MS,
  )
  if (!(await item(/^Status bar/).isDisabled())) fail('the Status bar item must be disabled')
  await shot('hud-menu-integrated')

  // Menu items close the menu; re-open it for the next toggle.
  const toggleCrosshair = async () => {
    await menuButton.click({ timeout: TIMEOUT_MS })
    await item('Crosshair').click({ timeout: TIMEOUT_MS })
  }
  const expectCrosshair = (value) =>
    poll(
      `the crosshair cvar to be ${value}`,
      async () => (await fakeEngineCounters(page)).cvars.crosshair === value,
      TIMEOUT_MS,
    )

  step('integrated mode: a new play turns the crosshair on, unchecking Crosshair turns it off')
  await page.getByTestId('replays-timeline-stop').click({ timeout: TIMEOUT_MS })
  await timeline.waitFor({ state: 'detached', timeout: TIMEOUT_MS })
  await selectDemo(page, REPLAYS_PLAY_CTF_DEMO)
  await play.click({ timeout: TIMEOUT_MS })
  await timeline.waitFor({ state: 'visible', timeout: 15_000 })
  await expectCrosshair('1')
  await toggleCrosshair()
  await expectCrosshair('0')

  step('the next integrated play keeps Crosshair off')
  await page.getByTestId('replays-timeline-stop').click({ timeout: TIMEOUT_MS })
  await timeline.waitFor({ state: 'detached', timeout: TIMEOUT_MS })
  await page.getByTestId('replays-crumb').first().click({ timeout: TIMEOUT_MS })
  await openFolder(page, 'baseq2')
  await selectDemo(page, REPLAYS_PLAY_BASE_DEMO)
  await play.click({ timeout: TIMEOUT_MS })
  await timeline.waitFor({ state: 'visible', timeout: 15_000 })
  await expectCrosshair('0')
  await menuButton.click({ timeout: TIMEOUT_MS })
  if ((await item('Crosshair').getAttribute('aria-checked')) !== 'false')
    fail('the Crosshair item must stay unchecked')
  await page.keyboard.press('Escape')
  await waitForStateJson(
    variantUserDataDir(REPLAYS_INTEGRATED_VARIANT),
    (doc) => doc.replays?.hudOptions?.integrated?.crosshair === false,
    'replays.hudOptions.integrated.crosshair to be false',
  )

  // Later steps and runs start from the default.
  await toggleCrosshair()
  await expectCrosshair('1')
  await waitForStateJson(
    variantUserDataDir(REPLAYS_INTEGRATED_VARIANT),
    (doc) => doc.replays?.hudOptions?.integrated?.crosshair !== false,
    'replays.hudOptions.integrated.crosshair to be restored',
  )
}
