// The Demos screen always plays integrated: no engine/integrated switch in Demos, in Settings or in
// cinema, and a legacy stored `playbackMode: 'engine'` is ignored - no game window is launched.
//
// Selectors: `replays-playback-mode*`, `replays-settings-playback-mode*`, `replays-integrated-loading`,
// `replays-engine-canvas`, `replays-timeline-cinema`, `cinema-root`, `replays-timeline-stop`,
// `actionbar-play[data-action="view"]`.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  REPLAYS_INTEGRATED_VARIANT,
  REPLAYS_PLAY_CTF_DEMO,
  replaysTimelineEngineFiles,
  writeReplaysIntegratedPlayFixture,
} from '../lib/fixture.mjs'
import { makeFail } from '../lib/flow-common.mjs'
import { openDemos, openFolder, poll, selectDemo, TIMEOUT_MS } from '../lib/replays-copy-in.mjs'

export const variant = REPLAYS_INTEGRATED_VARIANT

const files = replaysTimelineEngineFiles()
const fail = makeFail('replays-integrated-only')

export async function setup() {
  const fixture = writeReplaysIntegratedPlayFixture()
  const statePath = join(fixture.userDataDir, 'state.json')
  const state = JSON.parse(readFileSync(statePath, 'utf8'))
  state.replays = { ...state.replays, playbackMode: 'engine' }
  writeFileSync(statePath, `${JSON.stringify(state, null, 2)}\n`)
  mkdirSync(files.dir, { recursive: true })
  writeFileSync(files.commandLog, '')
  return {
    env: {
      ...fixture.env,
      Q2L_UI_ENGINE_COMMAND_LOG: files.commandLog,
      Q2L_UI_ENGINE_QUIT_FILE: files.quitFile,
      Q2L_UI_ENGINE_IGNORE_QUIT_FILE: files.ignoreQuitFile,
    },
  }
}

export default async function replaysIntegratedOnly({ page, step, shot }) {
  const play = page.locator('[data-testid="actionbar-play"][data-action="view"]')
  const canvas = page.getByTestId('replays-engine-canvas')
  const loading = page.getByTestId('replays-integrated-loading')
  const viewSwitch = page.locator('[data-testid^="replays-playback-mode"]')
  const settingsSwitch = page.locator('[data-testid^="replays-settings-playback-mode"]')

  step('Demos has no playback-mode switch despite a stored engine mode')
  await openDemos(page)
  if ((await viewSwitch.count()) !== 0) fail('the Demos view still shows a playback-mode control')
  await shot('demos')

  step('Settings > Demos has no playback-mode switch')
  await page.getByTestId('nav-settings').click({ timeout: TIMEOUT_MS })
  await page.getByTestId('replays-extra-folders-add').waitFor({
    state: 'attached',
    timeout: TIMEOUT_MS,
  })
  if ((await settingsSwitch.count()) !== 0)
    fail('Settings still shows a playback-mode control for Demos')

  step('View plays integrated')
  await page.getByTestId('nav-replays').click({ timeout: TIMEOUT_MS })
  await openFolder(page, 'ctf')
  await selectDemo(page, REPLAYS_PLAY_CTF_DEMO)
  await poll('Play to be enabled', async () => !(await play.isDisabled()), TIMEOUT_MS)
  await play.click({ timeout: TIMEOUT_MS })
  await canvas.or(loading).first().waitFor({ state: 'visible', timeout: 15_000 })
  await canvas.waitFor({ state: 'visible', timeout: 15_000 })
  await shot('integrated-stage')

  step('cinema has no playback-mode control')
  await page.getByTestId('replays-timeline-cinema').click({ timeout: TIMEOUT_MS })
  const root = page.getByTestId('cinema-root')
  await root.waitFor({ state: 'attached', timeout: TIMEOUT_MS })
  if ((await root.locator('[data-testid^="replays-playback-mode"]').count()) !== 0)
    fail('cinema shows a playback-mode control')
  if ((await viewSwitch.count()) !== 0) fail('a playback-mode control appeared in cinema')
  await page.keyboard.press('Escape')
  await page
    .locator('[data-testid="cinema-root"][data-mode="cinema"]')
    .waitFor({ state: 'detached', timeout: TIMEOUT_MS })

  step('Stop ends the session and no game process was started')
  await page.getByTestId('replays-timeline-stop').click({ timeout: TIMEOUT_MS })
  await canvas.waitFor({ state: 'detached', timeout: TIMEOUT_MS })
  const log = existsSync(files.commandLog) ? readFileSync(files.commandLog, 'utf8') : ''
  if (log.trim() !== '') fail(`an external engine ran commands: ${JSON.stringify(log)}`)
}
