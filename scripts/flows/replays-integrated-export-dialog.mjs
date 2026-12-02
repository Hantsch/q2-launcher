// The Export video dialog drives a real export of the loaded demo: range, size, frame rate and aspect
// choices, a running export's progress, the locked timeline, a cancel that leaves nothing behind, and
// the exported file read back with Mediabunny. The engine is the fake engine; Q2L_UI_SAVE_FILE
// answers the save dialog and Show in folder lands in `ui-harness-revealed.json`.
//
// Selectors: `replays-timeline-{export,export-locked,toggle,seek}`, `replays-export-*`,
// `replays-engine-canvas`, `actionbar-play`.
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import {
  REPLAYS_INTEGRATED_VARIANT,
  REPLAYS_PLAY_CTF_DEMO,
  writeReplaysIntegratedFixture,
} from '../lib/fixture.mjs'
import { makeFail } from '../lib/flow-common.mjs'
import { firstFrameRgba, readPositionStrip, videoPacketCount } from '../lib/mp4-probe.mjs'
import { openDemos, openFolder, poll, selectDemo, TIMEOUT_MS } from '../lib/replays-copy-in.mjs'

export const variant = REPLAYS_INTEGRATED_VARIANT

let saveFile = ''
let userDataDir = ''

export async function setup() {
  const fixture = writeReplaysIntegratedFixture()
  userDataDir = fixture.userDataDir
  saveFile = join(dirname(userDataDir), 'export-dialog.mp4')
  for (const path of [saveFile, `${saveFile}.part`]) rmSync(path, { force: true })
  rmSync(join(userDataDir, 'ui-harness-revealed.json'), { force: true })
  writeFileSync(
    join(fixture.installRoot, 'ctf', 'demos', `${REPLAYS_PLAY_CTF_DEMO}.json`),
    JSON.stringify({
      schemaVersion: 1,
      comments: [
        { atMs: 5_000, text: 'flag grab' },
        { atMs: 15_000, text: 'capture' },
      ],
    }),
  )
  return { env: { ...fixture.env, Q2L_UI_SAVE_FILE: saveFile } }
}

const fail = makeFail('replays-integrated-export-dialog')

const leftovers = () =>
  readdirSync(dirname(saveFile)).filter((name) => name.startsWith(basename(saveFile)))

export default async function replaysIntegratedExportDialog({ page, step, shot }) {
  const canvas = page.getByTestId('replays-engine-canvas')
  const play = page.locator('[data-testid="actionbar-play"][data-action="view"]')
  const dialog = page.getByTestId('replays-export-dialog')
  const trigger = page.getByTestId('replays-timeline-export')
  const toggle = page.getByTestId('replays-timeline-toggle')
  const seekBar = page.getByTestId('replays-timeline-seek')
  const id = (name) => page.getByTestId(`replays-export-${name}`)

  const seekPosition = async () =>
    Number(await seekBar.getAttribute('data-position-ms', { timeout: TIMEOUT_MS }))

  async function openDialog() {
    await trigger.click({ timeout: TIMEOUT_MS })
    await dialog.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  }

  async function closeDialog() {
    await id('cancel').click({ timeout: TIMEOUT_MS })
    await dialog.waitFor({ state: 'detached', timeout: TIMEOUT_MS })
  }

  // The fake registers its counters on the first load; intercept that one assignment so the demo
  // outlasts every export here instead of ending after its default real-time run.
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
  // Park the demo paused mid-way so a cancel has a position to give back.
  await toggle.click({ timeout: TIMEOUT_MS })
  await poll(
    'the demo to be paused',
    async () => (await toggle.getAttribute('aria-label')) === 'Play',
    TIMEOUT_MS,
  )
  const box = await seekBar.boundingBox()
  await seekBar.click({ position: { x: box.width / 2, y: box.height / 2 }, timeout: TIMEOUT_MS })
  await poll('the seek to land', async () => (await seekPosition()) > 20_000, TIMEOUT_MS)
  const parkedAt = await seekPosition()

  step('the dialog offers four range choices')
  await openDialog()
  for (const name of ['whole', 'current', 'marks', 'fromto']) {
    if ((await id(`range-${name}`).count()) !== 1) fail(`the range choice ${name} is missing`)
  }
  await shot('export-dialog')

  step('the dialog offers resolution, frame rate and aspect')
  for (const name of [
    'resolution-1080p',
    'resolution-720p',
    'fps-60',
    'fps-30',
    'aspect-16x9',
    'aspect-4x3',
  ]) {
    if ((await id(name).count()) !== 1) fail(`the choice ${name} is missing`)
  }

  step('the dialog opens on whole demo at 1080p60 16:9')
  for (const name of ['range-whole', 'resolution-1080p', 'fps-60', 'aspect-16x9']) {
    if (!(await id(name).isChecked())) fail(`${name} is not the default`)
  }

  step('a running export shows frames, percent, ETA and encoder')
  await id('start').click({ timeout: TIMEOUT_MS })
  await id('progress').waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  for (const name of ['frames', 'percent', 'eta', 'encoder']) {
    await id(name).waitFor({ state: 'visible', timeout: 30_000 })
    if (!((await id(name).textContent()) ?? '').trim()) fail(`${name} is empty`)
  }
  await shot('export-dialog-running')

  step('the timeline is locked with a note while exporting')
  await page
    .getByTestId('replays-timeline-export-locked')
    .waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  if (!(await trigger.isDisabled()))
    fail('the Export video button must be disabled while exporting')

  step('a cancelled export leaves no file')
  await id('cancel').click({ timeout: TIMEOUT_MS })
  await id('cancelled').waitFor({ state: 'visible', timeout: 30_000 })
  const left = leftovers()
  if (left.length > 0) fail(`the export left ${JSON.stringify(left)} behind`)
  if (existsSync(saveFile) || existsSync(`${saveFile}.part`)) fail('a file remains at the target')
  await closeDialog()

  step('after a cancel the demo stands paused where it was')
  await poll(
    'the timeline to unlock',
    async () => (await page.getByTestId('replays-timeline-export-locked').count()) === 0,
    TIMEOUT_MS,
  )
  if ((await toggle.getAttribute('aria-label')) !== 'Play')
    fail('the demo is not paused after the cancel')
  await poll(
    'the position to settle',
    async () => Math.abs((await seekPosition()) - parkedAt) <= 1000,
    TIMEOUT_MS,
  )

  step('a 10–20 s export at 30 fps has 300 frames')
  await openDialog()
  await id('range-fromto').check({ timeout: TIMEOUT_MS })
  await id('from').fill('10', { timeout: TIMEOUT_MS })
  await id('to').fill('20', { timeout: TIMEOUT_MS })
  await id('resolution-720p').check({ timeout: TIMEOUT_MS })
  await id('fps-30').check({ timeout: TIMEOUT_MS })
  await id('start').click({ timeout: TIMEOUT_MS })
  await id('done').waitFor({ state: 'visible', timeout: 120_000 })
  const packets = await videoPacketCount(saveFile)
  if (Math.abs(packets - 300) > 1) fail(`the MP4 has ${packets} video packets, not 300`)

  step('the first exported frame shows demo time 10.0 s')
  const frame = await firstFrameRgba(page, saveFile)
  const shownMs = readPositionStrip(frame.rgba, frame.width, frame.height)
  if (Math.abs(shownMs - 10_000) > 100) fail(`the first frame shows ${shownMs} ms, not 10000 ms`)

  step('Done reveals the exported file in its folder')
  await id('reveal').click({ timeout: TIMEOUT_MS })
  const revealedFile = join(userDataDir, 'ui-harness-revealed.json')
  await poll(
    'the revealed path',
    async () => {
      try {
        const list = JSON.parse(readFileSync(revealedFile, 'utf8'))
        return Array.isArray(list) && list.some((p) => basename(p) === basename(saveFile))
      } catch {
        return false
      }
    },
    TIMEOUT_MS,
  )
  await closeDialog()

  step('without H.264 Start is disabled with the reason')
  await page.evaluate(() => {
    globalThis.__q2lRealIsConfigSupported = VideoEncoder.isConfigSupported
    VideoEncoder.isConfigSupported = async (config) => ({ supported: false, config })
  })
  try {
    await openDialog()
    await id('unavailable').waitFor({ state: 'visible', timeout: TIMEOUT_MS })
    if (!(await id('start').isDisabled())) fail('Start must be disabled without H.264')
    const reason = ((await id('unavailable').textContent()) ?? '').trim()
    if (!reason.includes('This system has no H.264 video encoder.'))
      fail(`the reason reads ${JSON.stringify(reason)}`)
    await shot('export-dialog-unavailable')
    await closeDialog()
  } finally {
    await page.evaluate(() => {
      VideoEncoder.isConfigSupported = globalThis.__q2lRealIsConfigSupported
    })
  }
}
