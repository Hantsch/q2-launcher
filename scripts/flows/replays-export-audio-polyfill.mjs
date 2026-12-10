// The Export video dialog with the built-in AAC encoder (no system AAC): Sound is on, the progress row names the built-in encoder, and the exported file carries 48 kHz stereo AAC.
// The engine is the fake engine; Q2L_UI_SAVE_FILE answers the save dialog and
// Q2L_EXPORT_FORCE_AUDIO_TIER=polyfill pins the audio encoder tier. (story 306)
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
import { audioTrackInfo } from '../lib/mp4-probe.mjs'
import { openDemos, openFolder, poll, selectDemo, TIMEOUT_MS } from '../lib/replays-copy-in.mjs'

export const variant = REPLAYS_INTEGRATED_VARIANT

let saveFile = ''

export async function setup() {
  const fixture = writeReplaysIntegratedFixture()
  saveFile = join(dirname(fixture.userDataDir), 'replays-export-audio-polyfill.mp4')
  for (const path of [saveFile, `${saveFile}.part`]) rmSync(path, { force: true })
  return {
    env: { ...fixture.env, Q2L_UI_SAVE_FILE: saveFile, Q2L_EXPORT_FORCE_AUDIO_TIER: 'polyfill' },
  }
}

const fail = makeFail('replays-export-audio-polyfill')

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

  step('the dialog opens with Sound on')
  await trigger.click({ timeout: TIMEOUT_MS })
  await dialog.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  const sound = id('sound')
  await sound.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  await poll('Sound to be enabled', async () => !(await sound.isDisabled()), TIMEOUT_MS)
  if (!(await sound.isChecked())) fail('Sound is not on by default')
  await shot('export-audio-polyfill-dialog')

  step('an export shows the built-in AAC encoder')
  await id('range-fromto').check({ timeout: TIMEOUT_MS })
  await id('from').fill('10', { timeout: TIMEOUT_MS })
  await id('to').fill('20', { timeout: TIMEOUT_MS })
  await id('resolution-720p').check({ timeout: TIMEOUT_MS })
  await id('fps-30').check({ timeout: TIMEOUT_MS })
  await id('start').click({ timeout: TIMEOUT_MS })
  const encoder = id('audio-encoder')
  await encoder.waitFor({ state: 'visible', timeout: 30_000 })
  const text = ((await encoder.textContent()) ?? '').trim()
  if (!text.includes('AAC (built-in)')) fail(`the audio encoder row reads ${JSON.stringify(text)}`)
  await id('done').waitFor({ state: 'visible', timeout: 120_000 })

  step('the file carries 48 kHz stereo AAC')
  const info = await audioTrackInfo(saveFile)
  if (!info) fail('the file has no audio track')
  if (info.codec !== 'aac') fail(`the audio codec is ${info.codec}, not aac`)
  if (info.sampleRate !== 48_000) fail(`the sample rate is ${info.sampleRate}, not 48000`)
  if (info.numberOfChannels !== 2) fail(`${info.numberOfChannels} channels, not 2`)
  await shot('export-audio-polyfill-done')
}
