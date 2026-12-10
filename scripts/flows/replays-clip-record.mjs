// A live clip records the integrated player's canvas and audio while a demo plays (story 314).
// The engine is the fake engine; Q2L_UI_SAVE_FILE answers the save dialog and the file is read back
// in Node with Mediabunny.
//
// Selectors: `replays-engine-canvas`, `actionbar-play`, `replays-timeline-clip`.
import { existsSync, readFileSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { ALL_FORMATS, BufferSource, Input } from 'mediabunny'
import { setFakeDemoLength } from '../lib/fake-engine.mjs'
import {
  REPLAYS_INTEGRATED_VARIANT,
  REPLAYS_PLAY_CTF_DEMO,
  writeReplaysIntegratedFixture,
} from '../lib/fixture.mjs'
import { makeFail } from '../lib/flow-common.mjs'
import { openDemos, openFolder, poll, selectDemo, TIMEOUT_MS } from '../lib/replays-copy-in.mjs'

export const variant = REPLAYS_INTEGRATED_VARIANT

const CLIP_S = 3
const TOLERANCE_S = 0.5
// The fake demo ends after 1.5 s by default, and a demo's end stops the clip on its own: it must
// outlast the clip so the second press is what ends the recording.
const DEMO_PLAY_MS = 600_000

let saveFile = ''

export async function setup() {
  const fixture = writeReplaysIntegratedFixture()
  saveFile = join(dirname(fixture.userDataDir), 'clip.mp4')
  rmSync(saveFile, { force: true })
  return { env: { ...fixture.env, Q2L_UI_SAVE_FILE: saveFile } }
}

const fail = makeFail('replays-clip-record')

export default async function replaysClipRecord({ page, step }) {
  const canvas = page.getByTestId('replays-engine-canvas')
  const play = page.locator('[data-testid="actionbar-play"][data-action="view"]')
  const clip = page.getByTestId('replays-timeline-clip')

  await openDemos(page)
  await openFolder(page, 'ctf')
  await selectDemo(page, REPLAYS_PLAY_CTF_DEMO)
  await setFakeDemoLength(page, DEMO_PLAY_MS)
  await poll('Play to be enabled', async () => !(await play.isDisabled()), TIMEOUT_MS)
  await play.click({ timeout: TIMEOUT_MS })
  await canvas.waitFor({ state: 'visible', timeout: 15_000 })
  await clip.waitFor({ state: 'visible', timeout: TIMEOUT_MS })

  step('Clip starts recording')
  await clip.click({ timeout: TIMEOUT_MS })
  await poll(
    'the clip to be pressed',
    async () => (await clip.getAttribute('aria-pressed')) === 'true',
    TIMEOUT_MS,
  )

  step('button reads Recording m:ss')
  const label = ((await clip.textContent()) ?? '').trim()
  if (!/^Recording \d+:\d{2}$/.test(label)) fail(`the clip button reads ${JSON.stringify(label)}`)

  const recordingSince = Date.now()
  await poll(
    `the clip to record ${CLIP_S} s`,
    async () => Date.now() - recordingSince >= CLIP_S * 1000,
    TIMEOUT_MS,
  )

  step('second press answers the save dialog')
  if ((await clip.getAttribute('aria-pressed')) !== 'true')
    fail('the clip stopped before the second press')
  if (existsSync(saveFile)) fail('the clip was saved before the second press')
  await clip.click({ timeout: TIMEOUT_MS })
  await poll('the clip file', async () => existsSync(saveFile), 30_000)
  await poll(
    'the clip button to return to idle',
    async () => (await clip.getAttribute('aria-pressed')) === 'false',
    30_000,
  )

  step('Mediabunny read-back')
  const bytes = new Uint8Array(readFileSync(saveFile))
  const input = new Input({ source: new BufferSource(bytes), formats: ALL_FORMATS })
  const tracks = await input.getTracks()
  const video = tracks.filter((t) => t.isVideoTrack())
  const audio = tracks.filter((t) => t.isAudioTrack())
  if (video.length !== 1 || audio.length !== 1)
    fail(`${video.length} video and ${audio.length} audio tracks, not 1 and 1`)
  const seconds = await input.computeDuration()
  if (Math.abs(seconds - CLIP_S) > TOLERANCE_S)
    fail(`the clip lasts ${seconds} s, not ${CLIP_S} s within ${TOLERANCE_S} s`)
}
