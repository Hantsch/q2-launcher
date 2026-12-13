// The HUD menu of the timeline strip: in integrated mode unchecking "2D HUD" turns the status bar
// item off and disabled. Uses the renderer's fake engine for integrated mode (same seam as
// `replays-integrated-timeline.mjs`).
//
// Selectors: `replays-timeline`, `replays-hud-menu`, menu items by their role and name.
import {
  REPLAYS_INTEGRATED_VARIANT,
  REPLAYS_PLAY_CTF_DEMO,
  writeReplaysIntegratedFixture,
} from '../lib/fixture.mjs'
import { makeFail } from '../lib/flow-common.mjs'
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
}
