// The Export video dialog's options: HUD, Sound, quality, speed and file name. Each choice is read
// back from its effect (cvar, audio track, frame count) or from the dialog after a reopen and after a
// second launch on a copy of the first launch's saved state. The engine is the fake engine;
// Q2L_UI_SAVE_FILE answers the save dialog. (story 308)
//
// Selectors: `replays-timeline-export`, `replays-export-*`, `replays-engine-canvas`, `actionbar-play`.
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import {
  REPLAYS_INTEGRATED_VARIANT,
  REPLAYS_PLAY_CTF_DEMO,
  writeReplaysIntegratedFixture,
} from '../lib/fixture.mjs'
import { makeFail } from '../lib/flow-common.mjs'
import { variantUserDataDir, withApp } from '../lib/harness.mjs'
import { audioTrackCount, videoPacketCount } from '../lib/mp4-probe.mjs'
import { openDemos, openFolder, poll, selectDemo, TIMEOUT_MS } from '../lib/replays-copy-in.mjs'

export const variant = REPLAYS_INTEGRATED_VARIANT

const STATE_FILE = 'state.json'
const TEMPLATE = '{demo}_{res}_{speed}'

let saveFile = ''
let userDataDir = ''
let launchEnv = {}

export async function setup() {
  const fixture = writeReplaysIntegratedFixture()
  userDataDir = fixture.userDataDir
  saveFile = join(dirname(userDataDir), 'export-options.mp4')
  for (const path of [saveFile, `${saveFile}.part`]) rmSync(path, { force: true })
  launchEnv = { ...fixture.env, Q2L_UI_SAVE_FILE: saveFile }
  writeFileSync(
    join(fixture.installRoot, 'ctf', 'demos', `${REPLAYS_PLAY_CTF_DEMO}.json`),
    JSON.stringify({ schemaVersion: 1, comments: [] }),
  )
  return { env: launchEnv }
}

const fail = makeFail('replays-export-options')

export default async function replaysExportOptions({ page, step, shot }) {
  const id = (p, name) => p.getByTestId(`replays-export-${name}`)

  // The demo must outlast every export here, so the fake's counters get a long play time.
  async function longPlay(p) {
    await p.evaluate(() => {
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
  }

  async function waitForStage(p) {
    await p.getByTestId('replays-engine-canvas').waitFor({ state: 'visible', timeout: 15_000 })
    await p
      .getByTestId('replays-timeline-export')
      .waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  }

  async function loadDemo(p) {
    await longPlay(p)
    const play = p.locator('[data-testid="actionbar-play"][data-action="view"]')
    await openDemos(p)
    await openFolder(p, 'ctf')
    await selectDemo(p, REPLAYS_PLAY_CTF_DEMO)
    await poll('Play to be enabled', async () => !(await play.isDisabled()), TIMEOUT_MS)
    await play.click({ timeout: TIMEOUT_MS })
    await waitForStage(p)
  }

  async function openDialog(p) {
    await p.getByTestId('replays-timeline-export').click({ timeout: TIMEOUT_MS })
    await id(p, 'dialog').waitFor({ state: 'visible', timeout: TIMEOUT_MS })
    await poll('Start to be enabled', async () => !(await id(p, 'start').isDisabled()), TIMEOUT_MS)
  }

  async function closeDialog(p) {
    await id(p, 'cancel').click({ timeout: TIMEOUT_MS })
    await id(p, 'dialog').waitFor({ state: 'detached', timeout: TIMEOUT_MS })
  }

  async function pickRange(p, from, to) {
    await id(p, 'range-fromto').check({ timeout: TIMEOUT_MS })
    await id(p, 'from').fill(String(from), { timeout: TIMEOUT_MS })
    await id(p, 'to').fill(String(to), { timeout: TIMEOUT_MS })
  }

  async function exportToDone(p) {
    for (const path of [saveFile, `${saveFile}.part`]) rmSync(path, { force: true })
    await id(p, 'start').click({ timeout: TIMEOUT_MS })
    await id(p, 'done').waitFor({ state: 'visible', timeout: 120_000 })
  }

  const draw2d = () => page.evaluate(() => globalThis.__q2lFakeEngine.cvars.scr_draw2d)

  await loadDemo(page)

  step('after a HUD-off export the playback HUD is unchanged')
  const before = await draw2d()
  await openDialog(page)
  await shot('export-options-dialog')
  await pickRange(page, 10, 12)
  await id(page, 'resolution-720p').check({ timeout: TIMEOUT_MS })
  await id(page, 'hud-off').check({ timeout: TIMEOUT_MS })
  await exportToDone(page)
  const after = await draw2d()
  if (after !== before) fail(`scr_draw2d is ${after} after the export, it was ${before}`)
  await closeDialog(page)

  step('with Sound off the MP4 has no audio track')
  await openDialog(page)
  await pickRange(page, 10, 12)
  await id(page, 'resolution-720p').check({ timeout: TIMEOUT_MS })
  const sound = id(page, 'sound')
  if ((await sound.getAttribute('aria-checked')) === 'true') await sound.click()
  if ((await sound.getAttribute('aria-checked')) !== 'false') fail('Sound did not switch off')
  await exportToDone(page)
  const tracks = await audioTrackCount(saveFile)
  if (tracks !== 0) fail(`the MP4 has ${tracks} audio tracks, not 0`)
  await closeDialog(page)

  step('a preset the encoder rejects is disabled with its reason')
  await page.evaluate(() => {
    globalThis.__q2lRealIsConfigSupported = VideoEncoder.isConfigSupported
    VideoEncoder.isConfigSupported = async (config) =>
      config.bitrate > 10_000_000
        ? { supported: false, config }
        : globalThis.__q2lRealIsConfigSupported.call(VideoEncoder, config)
  })
  try {
    await openDialog(page)
    await id(page, 'resolution-1080p').check({ timeout: TIMEOUT_MS })
    await id(page, 'fps-30').check({ timeout: TIMEOUT_MS })
    await poll(
      'High to be disabled',
      async () => await id(page, 'quality-high').isDisabled(),
      TIMEOUT_MS,
    )
    const reason = ((await id(page, 'quality-high-reason').textContent()) ?? '').trim()
    if (!reason) fail('the rejected preset shows no reason')
    if (await id(page, 'quality-standard').isDisabled()) fail('Standard must stay available')
    await shot('export-options-preset-rejected')
    await closeDialog(page)
  } finally {
    await page.evaluate(() => {
      VideoEncoder.isConfigSupported = globalThis.__q2lRealIsConfigSupported
    })
  }

  step('a 10-20 s export at 2x has 150 frames')
  await openDialog(page)
  await pickRange(page, 10, 20)
  await id(page, 'resolution-720p').check({ timeout: TIMEOUT_MS })
  await id(page, 'fps-30').check({ timeout: TIMEOUT_MS })
  await id(page, 'speed-2').check({ timeout: TIMEOUT_MS })
  await exportToDone(page)
  const packets = await videoPacketCount(saveFile)
  if (Math.abs(packets - 150) > 1) fail(`the MP4 has ${packets} video packets, not 150`)
  await closeDialog(page)

  step('chosen options are pre-filled on reopen and after a restart')
  await openDialog(page)
  await pickRange(page, 10, 11)
  await id(page, 'resolution-720p').check({ timeout: TIMEOUT_MS })
  await id(page, 'fps-60').check({ timeout: TIMEOUT_MS })
  await id(page, 'hud-noStatusbar').check({ timeout: TIMEOUT_MS })
  await id(page, 'quality-small').check({ timeout: TIMEOUT_MS })
  await id(page, 'speed-0.5').check({ timeout: TIMEOUT_MS })
  await id(page, 'name').fill(TEMPLATE, { timeout: TIMEOUT_MS })
  await exportToDone(page)
  await closeDialog(page)

  const expectChosen = async (p, where) => {
    const checks = ['resolution-720p', 'fps-60', 'hud-noStatusbar', 'quality-small', 'speed-0.5']
    for (const name of checks) {
      if (!(await id(p, name).isChecked())) fail(`${name} is not pre-filled ${where}`)
    }
    if ((await id(p, 'name').inputValue()) !== TEMPLATE)
      fail(`the file name is not pre-filled ${where}`)
  }

  await openDialog(page)
  await expectChosen(page, 'on reopen')
  await closeDialog(page)

  const statePath = join(userDataDir, STATE_FILE)
  await poll(
    'the options to reach state.json',
    async () =>
      existsSync(statePath) && readFileSync(statePath, 'utf8').includes('{demo}_{res}_{speed}'),
    TIMEOUT_MS,
  )
  const restartVariant = `${variant}-export-options-restart`
  const restartDir = variantUserDataDir(restartVariant)
  mkdirSync(restartDir, { recursive: true })
  copyFileSync(statePath, join(restartDir, STATE_FILE))
  await withApp({ variant: restartVariant, env: launchEnv }, async ({ page: second }) => {
    // The copied state carries the demo the first launch played: Demos reopens it, paused,
    // instead of showing the list (story 375).
    await longPlay(second)
    await second.getByTestId('nav-replays').click({ timeout: TIMEOUT_MS })
    await waitForStage(second)
    await openDialog(second)
    await expectChosen(second, 'after a restart')
    await closeDialog(second)
  })
}
