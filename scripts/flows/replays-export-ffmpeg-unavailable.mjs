// The Export video dialog on a system with no H.264 encoder and no bundled ffmpeg: Start is disabled and the reason is shown.
// The engine is the fake engine; Q2L_EXPORT_FORCE_TIER=ffmpeg pins the video tier and Q2L_EXPORT_FFMPEG is left unset. (story 313)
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
import { openDemos, openFolder, poll, selectDemo, TIMEOUT_MS } from '../lib/replays-copy-in.mjs'

export const variant = REPLAYS_INTEGRATED_VARIANT

let saveFile = ''

export async function setup() {
  const fixture = writeReplaysIntegratedFixture()
  saveFile = join(dirname(fixture.userDataDir), 'replays-export-ffmpeg-unavailable.mp4')
  for (const path of [saveFile, `${saveFile}.part`]) rmSync(path, { force: true })
  return {
    env: { ...fixture.env, Q2L_UI_SAVE_FILE: saveFile, Q2L_EXPORT_FORCE_TIER: 'ffmpeg' },
  }
}

const fail = makeFail('replays-export-ffmpeg-unavailable')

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

  step('Start is disabled with its reason')
  await trigger.click({ timeout: TIMEOUT_MS })
  await dialog.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  const reason = id('unavailable')
  await reason.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  if (!(await id('start').isDisabled())) fail('Start must be disabled without an H.264 encoder')
  const reasonText = ((await reason.textContent()) ?? '').trim()
  const expected =
    process.platform === 'linux'
      ? 'Not available on Linux: This system has no H.264 video encoder.'
      : 'This system has no H.264 video encoder.'
  if (reasonText !== expected) fail(`the reason reads ${JSON.stringify(reasonText)}`)
  await shot('export-ffmpeg-unavailable-dialog')
}
