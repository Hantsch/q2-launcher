// Story 162 D1: an MVD2 and an MVD2.gz play through story 159's path - the stand-in Q2PRO is
// launched with `+set game <mod> +demo <full file name>` (extension kept: Q2PRO assumes .dm2 only
// for a name without one, and reads gzip itself). Same stub engine and log technique as
// `replays-play-q2pro.mjs`.
import { existsSync, readFileSync } from 'node:fs'
import {
  REPLAYS_PLAY_MVD2_DEMO,
  REPLAYS_PLAY_MVD2_GAME_DIR,
  REPLAYS_PLAY_MVD2_GZ_DEMO,
  vendoredExtractorExists,
  writeReplaysPlayMvd2Fixture,
} from '../lib/fixture.mjs'
import { openDemos, openFolder, rowFor } from '../lib/replays-copy-in.mjs'
import { FLOW_WAIT_BUDGET_MS } from '../lib/flow-wait-budget.mjs'

export const variant = 'replays-play-mvd2'

const TIMEOUT_MS = FLOW_WAIT_BUDGET_MS
const LAUNCH_TIMEOUT_MS = 15_000

export async function setup() {
  writeReplaysPlayMvd2Fixture(variant)
  return {}
}

async function waitForLog(logPath, substring) {
  const deadline = Date.now() + 10_000
  for (;;) {
    const content = existsSync(logPath) ? readFileSync(logPath, 'utf8') : ''
    if (content.includes(substring)) return content
    if (Date.now() >= deadline)
      throw new Error(`replays-play-mvd2: main.log never contained ${substring}`)
    await new Promise((resolve) => setTimeout(resolve, 150))
  }
}

// The engine-mode timeline keeps the player picker visible but unusable, and says why in text.
async function expectPovUnavailable(page) {
  const pov = page.getByTestId('replays-timeline-pov')
  await pov.waitFor({ state: 'visible', timeout: LAUNCH_TIMEOUT_MS })
  if ((await pov.getAttribute('aria-disabled')) !== 'true')
    throw new Error('replays-play-mvd2: the player picker must be aria-disabled in engine mode')
  await pov.click({ timeout: TIMEOUT_MS, force: true })
  if ((await page.locator('[role="menu"]').count()) !== 0)
    throw new Error('replays-play-mvd2: the player picker must not open in engine mode')
  const reason = page.getByTestId('replays-timeline-pov-reason')
  await reason.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  const text = ((await reason.textContent()) ?? '').trim()
  if (text !== 'Choosing a player needs integrated mode.')
    throw new Error(`replays-play-mvd2: the picker reason reads ${JSON.stringify(text)}`)
  for (const direction of ['previous', 'next']) {
    const button = page.getByTestId(`replays-timeline-pov-${direction}`)
    await button.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
    if ((await button.getAttribute('aria-disabled')) !== 'true')
      throw new Error(`replays-play-mvd2: the ${direction} player button must be aria-disabled`)
  }
}

async function playAndCheck(page, logPath, fileName, checkPov = false) {
  await rowFor(page, fileName).first().click({ timeout: TIMEOUT_MS })
  const play = page.locator('[data-testid="actionbar-play"][data-action="view"]')
  await play.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  if (await play.isDisabled()) {
    const reason = await page.getByTestId('actionbar-action-reason').textContent()
    throw new Error(`replays-play-mvd2: Play should be enabled for ${fileName}, reason: ${reason}`)
  }
  await page.evaluate(() => {
    window.__q2lPhases = []
    if (!window.__q2lArmed) {
      window.__q2lArmed = true
      window.q2.on('launch:state', (state) => window.__q2lPhases.push(state.phase))
    }
  })
  await play.click({ timeout: TIMEOUT_MS })
  if (checkPov) await expectPovUnavailable(page)
  const log = await waitForLog(logPath, `+demo ${fileName}`)
  const line = log
    .split(/\r?\n/)
    .filter((l) => l.includes('launching'))
    .pop()
  // Playback session (story 164): logfile setup / sys_console before +demo, polling loop after (Windows).
  // Story 172/174: the channel marks the session (`+set q2l_session 1`) and hides the notify lines
  // for the chat HUD right after its setup args; stage args (when a window is known) follow, then +demo.
  const head =
    process.platform === 'win32'
      ? `+set game ${REPLAYS_PLAY_MVD2_GAME_DIR} +set logfile 2 +set logfile_flush 3 +set logfile_name q2l_demo.log`
      : `+set game ${REPLAYS_PLAY_MVD2_GAME_DIR} +set sys_console 1`
  const tail =
    process.platform === 'win32' ? `+demo ${fileName} +exec q2l_loop.cfg` : `+demo ${fileName}`
  const trimmed = (line ?? '').trimEnd()
  const session = `${head} +set q2l_session 1 +set con_notifylines 0 +set scr_chathud 1 +set in_grab 2 `
  if (!line || !trimmed.includes(session) || !trimmed.endsWith(` ${tail}`)) {
    throw new Error(
      `replays-play-mvd2: expected launching line with ${session}... ${tail}, got ${JSON.stringify(line)}`,
    )
  }
  if (line.includes('demomap'))
    throw new Error('replays-play-mvd2: launching line must not use demomap')
  // The stand-in exits on its own; wait for that so the next Play is not refused as "game running".
  await page.waitForFunction(
    () => {
      const phases = window.__q2lPhases ?? []
      return (
        phases.lastIndexOf('running') !== -1 && phases.length > phases.lastIndexOf('running') + 1
      )
    },
    undefined,
    { timeout: LAUNCH_TIMEOUT_MS },
  )
}

export default async function replaysPlayMvd2({ page, step }) {
  if (process.platform === 'win32' && !vendoredExtractorExists()) {
    console.log(
      'replays-play-mvd2: SKIPPING LOUDLY - resources/bin/7za.exe was not vendored (npm run fetch:7za)',
    )
    return
  }

  step('open Demos; the fixture install lists an .mvd2 and an .mvd2.gz')
  await page.getByTestId('nav-replays').waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  await openDemos(page)
  await openFolder(page, 'baseq2')
  const { logPath } = await page.evaluate(() => window.q2.invoke('app:getInfo'))

  step('the mvd2 detail note is visible')
  for (const name of [REPLAYS_PLAY_MVD2_DEMO, REPLAYS_PLAY_MVD2_GZ_DEMO]) {
    await rowFor(page, name).first().click({ timeout: TIMEOUT_MS })
    await page
      .getByTestId('demo-detail-mvd2-note')
      .waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  }

  step('an mvd2 and an mvd2.gz play in Q2PRO with +set game and +demo')
  await playAndCheck(page, logPath, REPLAYS_PLAY_MVD2_DEMO, true)
  await playAndCheck(page, logPath, REPLAYS_PLAY_MVD2_GZ_DEMO)
}
