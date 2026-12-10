// The HUD menu of the timeline strip: unchecking "Crosshair" in the Q2PRO stub engine runs
// `crosshair 0` and is remembered for the next demo; in integrated mode unchecking "2D HUD" turns
// the status bar item off and disabled. Same seam as `replays-console-command.mjs` (the stub engine
// records executed commands in `Q2L_UI_ENGINE_COMMAND_LOG`) and `replays-integrated-timeline.mjs`
// (the renderer's fake engine for integrated mode).
//
// Selectors: `replays-playback-mode-<mode>`, `replays-timeline`, `replays-timeline-stop`,
// `replays-hud-menu`, menu items by their role and name.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import {
  REPLAYS_INTEGRATED_VARIANT,
  REPLAYS_PLAY_CTF_DEMO,
  replaysTimelineEngineFiles,
  writeReplaysIntegratedFixture,
} from '../lib/fixture.mjs'
import { makeFail } from '../lib/flow-common.mjs'
import {
  makeEngineCommandsExpecter,
  openDemos,
  openFolder,
  poll,
  selectDemo,
  TIMEOUT_MS,
} from '../lib/replays-copy-in.mjs'

export const variant = REPLAYS_INTEGRATED_VARIANT

const files = replaysTimelineEngineFiles()

export async function setup() {
  const fixture = writeReplaysIntegratedFixture()
  mkdirSync(files.dir, { recursive: true })
  writeFileSync(files.commandLog, '')
  rmSync(files.quitFile, { force: true })
  return {
    env: {
      ...fixture.env,
      Q2L_UI_ENGINE_COMMAND_LOG: files.commandLog,
      Q2L_UI_ENGINE_QUIT_FILE: files.quitFile,
    },
  }
}

const fail = makeFail('replays-hud-options')
const expectCommands = makeEngineCommandsExpecter(files.commandLog, fail)

export default async function replaysHudOptions({ page, step, shot }) {
  const play = page.locator('[data-testid="actionbar-play"][data-action="view"]')
  const timeline = page.getByTestId('replays-timeline')
  const menuButton = page.getByTestId('replays-hud-menu')
  const item = (name) => page.getByRole('menuitemcheckbox', { name, exact: true })

  async function selectMode(mode) {
    const toggle = page.getByTestId(`replays-playback-mode-${mode}`)
    await toggle.click({ timeout: TIMEOUT_MS })
    await poll(
      `the ${mode} mode to be pressed`,
      async () => (await toggle.getAttribute('aria-pressed')) === 'true',
      TIMEOUT_MS,
    )
  }

  async function playSelected() {
    await poll('Play to be enabled', async () => !(await play.isDisabled()), TIMEOUT_MS)
    await play.click({ timeout: TIMEOUT_MS })
    await timeline.waitFor({ state: 'visible', timeout: 15_000 })
  }

  async function stop() {
    await page.getByTestId('replays-timeline-stop').click({ timeout: TIMEOUT_MS })
    await timeline.waitFor({ state: 'detached', timeout: 10_000 })
  }

  step('engine mode: unchecking Crosshair runs crosshair 0')
  await openDemos(page)
  await selectMode('engine')
  await openFolder(page, 'ctf')
  await selectDemo(page, REPLAYS_PLAY_CTF_DEMO)
  await playSelected()
  await menuButton.click({ timeout: TIMEOUT_MS })
  await item('Crosshair').click({ timeout: TIMEOUT_MS })
  await expectCommands(['crosshair 0'], 'unchecking Crosshair')
  await shot('hud-menu-engine')

  step('the next engine session shows Crosshair unchecked')
  await page.keyboard.press('Escape')
  await stop()
  await playSelected()
  await menuButton.click({ timeout: TIMEOUT_MS })
  const crosshair = item('Crosshair')
  await crosshair.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  if ((await crosshair.getAttribute('aria-checked')) !== 'false')
    fail('Crosshair must stay unchecked in the next session')
  await page.keyboard.press('Escape')
  await stop()

  step('integrated mode: unchecking 2D HUD turns the status bar off and disables it')
  await selectMode('integrated')
  await playSelected()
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
