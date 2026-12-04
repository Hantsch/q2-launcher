// A WebGL context lost mid-export ends the export with the graphics-device message and leaves no
// MP4 and no `.part` behind; quitting the app mid-export leaves the target folder empty too. The
// engine is the fake engine; Q2L_UI_SAVE_FILE answers the save dialog.
//
// Selectors: `replays-export-{start,progress,frames,failed}`, `replays-timeline-export`, `replays-engine-retry`,
// `replays-engine-canvas`, `actionbar-play`, `titlebar-close`.
import { mkdirSync, readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import {
  REPLAYS_INTEGRATED_VARIANT,
  REPLAYS_PLAY_CTF_DEMO,
  writeReplaysIntegratedFixture,
} from '../lib/fixture.mjs'
import { setFakeDemoLength } from '../lib/fake-engine.mjs'
import { makeFail } from '../lib/flow-common.mjs'
import { openDemos, openFolder, poll, selectDemo, TIMEOUT_MS } from '../lib/replays-copy-in.mjs'
import en from '../../src/renderer/src/modules/replays/locale/en.json' with { type: 'json' }

export const variant = REPLAYS_INTEGRATED_VARIANT
// The second half quits the app itself; the harness must not treat that as the app dying.
export const expectExit = true

const EXIT_TIMEOUT_MS = 20_000

let targetDir = ''
let saveFile = ''

export async function setup() {
  const fixture = writeReplaysIntegratedFixture()
  targetDir = join(fixture.userDataDir, '..', 'export-context-loss')
  rmSync(targetDir, { recursive: true, force: true })
  mkdirSync(targetDir, { recursive: true })
  saveFile = join(targetDir, 'lost.mp4')
  return { env: { ...fixture.env, Q2L_UI_SAVE_FILE: saveFile } }
}

const fail = makeFail('replays-export-context-loss')

const folder = () => readdirSync(targetDir)

export default async function replaysExportContextLoss({ page, app, step }) {
  const canvas = page.getByTestId('replays-engine-canvas')
  const play = page.locator('[data-testid="actionbar-play"][data-action="view"]')
  const dialog = page.getByTestId('replays-export-dialog')
  const id = (name) => page.getByTestId(`replays-export-${name}`)

  async function startExport() {
    await page.getByTestId('replays-timeline-export').click({ timeout: TIMEOUT_MS })
    await dialog.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
    await id('start').click({ timeout: TIMEOUT_MS })
    await id('progress').waitFor({ state: 'visible', timeout: TIMEOUT_MS })
    await poll(
      'the export to render frames',
      async () => /[1-9]/.test((await id('frames').textContent()) ?? ''),
      30_000,
    )
  }

  // The demo must outlast the export, or the engine ends it before the context is lost.
  await setFakeDemoLength(page, 600_000)
  await openDemos(page)
  await openFolder(page, 'ctf')
  await selectDemo(page, REPLAYS_PLAY_CTF_DEMO)
  await poll('Play to be enabled', async () => !(await play.isDisabled()), TIMEOUT_MS)
  await play.click({ timeout: TIMEOUT_MS })
  await canvas.waitFor({ state: 'visible', timeout: 15_000 })

  step('a context lost mid-export shows the graphics-device message')
  await startExport()
  await page.evaluate(() => {
    const c = document.querySelector('[data-testid="replays-engine-canvas"]')
    c.getContext('webgl2').getExtension('WEBGL_lose_context').loseContext()
  })
  await id('failed').waitFor({ state: 'visible', timeout: 30_000 })
  const shown = ((await id('failed').textContent()) ?? '').trim()
  if (!shown.includes(en.replays.export.error.gpuLost)) {
    fail(`the failure reads "${shown}", not the graphics-device message`)
  }

  step('no MP4 and no .part is left in the target folder')
  await poll('the folder to be empty', async () => folder().length === 0, TIMEOUT_MS).catch(() =>
    fail(`the target folder holds ${folder().join(', ')}`),
  )

  step('closing the app mid-export leaves the target folder empty')
  await id('cancel').click({ timeout: TIMEOUT_MS })
  await dialog.waitFor({ state: 'detached', timeout: TIMEOUT_MS })
  // The lost context leaves the player in its error state; Retry brings the engine back.
  await page.getByTestId('replays-engine-retry').click({ timeout: TIMEOUT_MS })
  await poll(
    'the export trigger to be enabled',
    async () => !(await page.getByTestId('replays-timeline-export').isDisabled()),
    30_000,
  )
  await startExport()
  const exited = app.waitForEvent('close', { timeout: EXIT_TIMEOUT_MS })
  // The modal export dialog's backdrop covers the titlebar, so the click is dispatched on the button.
  await page
    .getByTestId('titlebar-close')
    .dispatchEvent('click', undefined, { timeout: TIMEOUT_MS })
  await exited
  if (folder().length !== 0) fail(`the target folder holds ${folder().join(', ')}`)
}
