// The Export video dialog with no AAC encoder at all: Sound is disabled with its reason shown, and the export still finishes without an audio track.
// The engine is the fake engine; Q2L_UI_SAVE_FILE answers the save dialog and
// Q2L_EXPORT_FORCE_AUDIO_TIER=none pins the audio encoder tier. (story 306)
//
// Selectors: `replays-timeline-export`, `replays-export-*`, `replays-engine-canvas`, `actionbar-play`.
import { dirname, join } from 'node:path'
import { rmSync } from 'node:fs'
import {
  REPLAYS_INTEGRATED_VARIANT,
  REPLAYS_PLAY_CTF_DEMO,
  writeReplaysIntegratedFixture,
} from '../lib/fixture.mjs'
import { makeFail } from '../lib/flow-common.mjs'
import { audioTrackInfo, videoPacketCount } from '../lib/mp4-probe.mjs'
import { openDemos, openFolder, poll, selectDemo, TIMEOUT_MS } from '../lib/replays-copy-in.mjs'

export const variant = REPLAYS_INTEGRATED_VARIANT

let saveFile = ''

export async function setup() {
  const fixture = writeReplaysIntegratedFixture()
  saveFile = join(dirname(fixture.userDataDir), 'replays-export-audio-unavailable.mp4')
  for (const path of [saveFile, `${saveFile}.part`]) rmSync(path, { force: true })
  return {
    env: { ...fixture.env, Q2L_UI_SAVE_FILE: saveFile, Q2L_EXPORT_FORCE_AUDIO_TIER: 'none' },
  }
}

const fail = makeFail('replays-export-audio-unavailable')

export default async function flow({ page, step, shot }) {
  const canvas = page.getByTestId('replays-engine-canvas')
  const play = page.locator('[data-testid="actionbar-play"][data-action="view"]')
  const dialog = page.getByTestId('replays-export-dialog')
  const trigger = page.getByTestId('replays-timeline-export')
  const id = (name) => page.getByTestId(`replays-export-${name}`)

  // Keep the fake demo running long enough for any export range.
  await page.evaluate(() => {
    let counters
    Object.defineProperty(globalThis, '__q2lFakeEngine', {
      configurable: true,
      get: () => counters,
      set: (value) => {
        counters = value
        counters.demoPlayMs = 600_000
        Object.defineProperty(globalThis, '__q2lFakeEngine', {
          value: counters,
          writable: true,
          configurable: true,
          enumerable: true,
        })
      },
    })
  })
  await openDemos(page)
  await openFolder(page, 'ctf')
  await selectDemo(page, REPLAYS_PLAY_CTF_DEMO)
  await poll('Play to be enabled', async () => !(await play.isDisabled()), TIMEOUT_MS)
  await play.click({ timeout: TIMEOUT_MS })
  await canvas.waitFor({ state: 'visible', timeout: 15_000 })
  await trigger.waitFor({ state: 'visible', timeout: TIMEOUT_MS })

  step('Sound is disabled with its reason')
  await trigger.click({ timeout: TIMEOUT_MS })
  await dialog.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  const reason = id('sound-reason')
  await reason.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  if (!(await id('sound').isDisabled())) fail('Sound must be disabled without an AAC encoder')
  const reasonText = ((await reason.textContent()) ?? '').trim()
  const audioReason =
    'No AAC encoder is available on this system, so the video is exported without sound.'
  const expected =
    process.platform === 'linux' ? `Not available on Linux: ${audioReason}` : audioReason
  if (reasonText !== expected) fail(`the reason reads ${JSON.stringify(reasonText)}`)
  await shot('export-audio-unavailable-dialog')

  step('the export still finishes')
  await id('range-fromto').check({ timeout: TIMEOUT_MS })
  await id('from').fill('10', { timeout: TIMEOUT_MS })
  await id('to').fill('12', { timeout: TIMEOUT_MS })
  await id('resolution-720p').check({ timeout: TIMEOUT_MS })
  await id('fps-30').check({ timeout: TIMEOUT_MS })
  await id('start').click({ timeout: TIMEOUT_MS })
  await id('done').waitFor({ state: 'visible', timeout: 120_000 })
  if ((await videoPacketCount(saveFile)) < 1) fail('the file has no video')

  step('the file has no audio track')
  if ((await audioTrackInfo(saveFile)) !== null) fail('the file has an audio track')
}
