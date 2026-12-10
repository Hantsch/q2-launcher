// An integrated-mode export renders the loaded demo frame by frame through the real WebCodecs
// encoder into an MP4 at a picked path (story 302). The engine is the fake engine; the export runs
// through the fixture-only `window.__q2lExportVideo` hook, and the file is read back in Node with
// Mediabunny. Q2L_UI_SAVE_FILE answers the save dialog.
//
// Selectors: `replays-engine-canvas`, `actionbar-play`; rows carry `data-demo-id`.
import { existsSync, readFileSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { ALL_FORMATS, BufferSource, EncodedPacketSink, Input } from 'mediabunny'
import {
  REPLAYS_INTEGRATED_VARIANT,
  REPLAYS_PLAY_CTF_DEMO,
  writeReplaysIntegratedFixture,
} from '../lib/fixture.mjs'
import { makeFail } from '../lib/flow-common.mjs'
import { openDemos, openFolder, poll, selectDemo, TIMEOUT_MS } from '../lib/replays-copy-in.mjs'

export const variant = REPLAYS_INTEGRATED_VARIANT

const FPS = 30
const FRAMES = 90

let saveFile = ''

export async function setup() {
  const fixture = writeReplaysIntegratedFixture()
  saveFile = join(dirname(fixture.userDataDir), 'export.mp4')
  rmSync(saveFile, { force: true })
  return { env: { ...fixture.env, Q2L_UI_SAVE_FILE: saveFile } }
}

const fail = makeFail('replays-integrated-export')

/** Top-level ISO BMFF box types in file order. */
function topLevelBoxes(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const boxes = []
  for (let at = 0; at + 8 <= bytes.byteLength;) {
    let size = view.getUint32(at)
    if (size === 1) size = Number(view.getBigUint64(at + 8))
    if (size === 0) size = bytes.byteLength - at
    if (size < 8) fail(`a box at ${at} has size ${size}`)
    boxes.push(String.fromCharCode(...bytes.subarray(at + 4, at + 8)))
    at += size
  }
  return boxes
}

export default async function replaysIntegratedExport({ page, step }) {
  const canvas = page.getByTestId('replays-engine-canvas')
  const play = page.locator('[data-testid="actionbar-play"][data-action="view"]')

  step('exporting 90 frames writes an MP4')
  await openDemos(page)
  await openFolder(page, 'ctf')
  await selectDemo(page, REPLAYS_PLAY_CTF_DEMO)
  await poll('Play to be enabled', async () => !(await play.isDisabled()), TIMEOUT_MS)
  await play.click({ timeout: TIMEOUT_MS })
  await canvas.waitFor({ state: 'visible', timeout: 15_000 })
  await poll(
    'the export hook',
    () => page.evaluate(() => typeof window.__q2lExportVideo === 'function'),
    TIMEOUT_MS,
  )
  const demoId = await page.locator('[data-demo-id]').first().getAttribute('data-demo-id')
  const outcome = await page.evaluate((opts) => window.__q2lExportVideo(opts), {
    width: 1280,
    height: 720,
    fps: FPS,
    frames: FRAMES,
    seed: 1,
    suggestedName: 'ctf.mp4',
    demoId,
  })
  if (!outcome?.ok) fail(`the export refused: ${JSON.stringify(outcome)}`)
  if (!existsSync(saveFile)) fail(`no file at ${saveFile}`)
  const bytes = new Uint8Array(readFileSync(saveFile))
  const input = new Input({ source: new BufferSource(bytes), formats: ALL_FORMATS })
  const track = await input.getPrimaryVideoTrack()
  if (!track) fail('the MP4 has no video track')
  const packets = []
  for await (const packet of new EncodedPacketSink(track).packets()) packets.push(packet)

  step('the MP4 has 90 video packets')
  if (packets.length !== FRAMES) fail(`${packets.length} packets, not ${FRAMES}`)

  step('the MP4 lasts 3.0 s within one frame')
  const seconds = await track.computeDuration()
  if (Math.abs(seconds - FRAMES / FPS) > 1 / FPS) fail(`the MP4 lasts ${seconds} s, not 3.0 s`)

  step('presentation timestamps rise strictly at i/30')
  const stamps = packets.map((p) => p.timestamp).sort((a, b) => a - b)
  stamps.forEach((t, i) => {
    if (i > 0 && t <= stamps[i - 1]) fail(`timestamp ${i} (${t}) does not rise`)
    if (Math.abs(t - i / FPS) > 0.0005) fail(`timestamp ${i} is ${t}, not ${i / FPS}`)
  })

  step('moov follows mdat')
  const boxes = topLevelBoxes(bytes)
  const mdat = boxes.indexOf('mdat')
  const moov = boxes.indexOf('moov')
  if (mdat < 0 || moov < 0 || mdat > moov) fail(`box order is ${boxes.join(', ')}`)
}
