// The demo player's keys: the defaults drive the integrated player, Settings > Demos assigns,
// refuses and resets a key, and a changed key shows in the button's tooltip and works at once and
// after a restart (a second app over a copy of the first one's `state.json`). The "engine" is the
// renderer's fake engine (`__q2lFakeEngine`), whose own state is what play, seek and mute are read
// from; no assertion depends on elapsed time.
//
// Selectors: `replays-shortcut-{row,key,change,reset,error}` (rows are named by their label text),
// `replays-timeline-{toggle,volume-toggle,add-comment,comment-field,live-info,stop}`, `cinema-root[data-mode]`,
// `nav-settings`, `settings-section-replays`.
import { copyFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import {
  REPLAYS_INTEGRATED_VARIANT,
  REPLAYS_PLAY_CTF_DEMO,
  replaysIntegratedEngineDir,
  writeReplaysIntegratedFixture,
} from '../lib/fixture.mjs'
import { setFakeDemoLength } from '../lib/fake-engine.mjs'
import { makeFail } from '../lib/flow-common.mjs'
import { variantUserDataDir, withApp } from '../lib/harness.mjs'
import { waitForStateJson } from '../lib/state-json.mjs'
import {
  openDemos,
  openFolder,
  poll,
  selectDemo,
  TIMEOUT_MS,
  waitForToggleFace,
} from '../lib/replays-copy-in.mjs'

export const variant = REPLAYS_INTEGRATED_VARIANT

// Longer than the whole flow: a finished demo would disable the controls under test.
const DEMO_LENGTH_MS = 600_000
const SEEK_STEP_MS = 5000

export async function setup() {
  const fixture = writeReplaysIntegratedFixture()
  return { env: { ...fixture.env } }
}

const fail = makeFail('replays-demo-shortcuts')

/** Plays the selected demo from the Demos view (or returns to the one already playing) and leaves the page focused on plain text. */
async function startPlayback(page, { shorten = true } = {}) {
  const play = page.locator('[data-testid="actionbar-play"][data-action="view"]')
  const timeline = page.getByTestId('replays-timeline')
  // A running session survives a visit to Settings: the Demos view then shows its strip, not the list.
  await page.getByTestId('nav-replays').click({ timeout: TIMEOUT_MS })
  const list = page.getByTestId('replays-demo-list')
  await poll(
    'the Demos list or the running strip',
    async () => (await list.isVisible()) || (await timeline.isVisible()),
    TIMEOUT_MS,
  )
  if (await timeline.isVisible()) {
    await focusPage(page)
    return
  }
  await openDemos(page)
  await openFolder(page, 'ctf')
  await selectDemo(page, REPLAYS_PLAY_CTF_DEMO)
  if (shorten) await setFakeDemoLength(page, DEMO_LENGTH_MS)
  await poll('Play to be enabled', async () => !(await play.isDisabled()), TIMEOUT_MS)
  await play.click({ timeout: TIMEOUT_MS })
  await timeline.waitFor({ state: 'visible', timeout: 15_000 })
  await page.getByTestId('replays-engine-canvas').waitFor({ state: 'visible', timeout: 15_000 })
  await poll(
    'the demo clock to run',
    async () => (await page.evaluate(() => globalThis.__q2lFakeEngine?.positionMs ?? 0)) > 0,
    15_000,
  )
  await focusPage(page)
}

/** A click on plain text leaves focus on the page, so a key is not swallowed by a focused control. */
async function focusPage(page) {
  await page.getByTestId('replays-live-info').click({ timeout: TIMEOUT_MS })
}

const enginePaused = (page) => page.evaluate(() => globalThis.__q2lFakeEngine?.state.paused === 1)
const enginePosition = (page) => page.evaluate(() => globalThis.__q2lFakeEngine?.positionMs)

async function waitForPaused(page, paused, what) {
  await poll(
    `the engine to be ${paused ? 'paused' : 'playing'} (${what})`,
    async () => (await enginePaused(page)) === paused,
    TIMEOUT_MS,
  )
}

async function openShortcutSettings(page) {
  await page.getByTestId('nav-settings').click({ timeout: TIMEOUT_MS })
  const section = page.getByTestId('settings-section-replays')
  await section.getByTestId('replays-shortcuts').waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  return section
}

const shortcutRow = (section, label) =>
  section.getByTestId('replays-shortcut-row').filter({ hasText: label })

async function assignKey(section, label, key) {
  const row = shortcutRow(section, label)
  await row.getByTestId('replays-shortcut-change').click({ timeout: TIMEOUT_MS })
  await poll(
    'the row to wait for a key',
    async () =>
      ((await row.getByTestId('replays-shortcut-change').textContent()) ?? '').trim() ===
      'Press a key…',
    TIMEOUT_MS,
  )
  await section.page().keyboard.press(key)
  return row
}

async function expectKey(row, expected) {
  await poll(
    `the row to show ${expected}`,
    async () => ((await row.getByTestId('replays-shortcut-key').textContent()) ?? '') === expected,
    TIMEOUT_MS,
  )
}

export default async function replaysDemoShortcuts({ page, step, shot, variant: runVariant }) {
  const toggle = page.getByTestId('replays-timeline-toggle')
  const muteButton = page.getByTestId('replays-timeline-volume-toggle')
  const cinemaMode = (mode) =>
    page
      .locator(`[data-testid="cinema-root"][data-mode="${mode}"]`)
      .waitFor({ state: 'attached', timeout: TIMEOUT_MS })
  const muted = async () => (await muteButton.getAttribute('aria-pressed')) === 'true'

  step('the default keys drive the integrated player')
  await startPlayback(page)
  await page.keyboard.press('Space')
  await waitForPaused(page, true, 'Space')
  const before = await enginePosition(page)
  await page.keyboard.press('ArrowRight')
  await poll(
    'the position to move 5 s',
    async () => (await enginePosition(page)) === before + SEEK_STEP_MS,
    TIMEOUT_MS,
  )
  await page.keyboard.press('m')
  await poll('the volume to be muted', muted, TIMEOUT_MS)
  await page.keyboard.press('m')
  await poll('the volume to be unmuted', async () => !(await muted()), TIMEOUT_MS)
  await page.keyboard.press('c')
  await cinemaMode('cinema')
  await page.keyboard.press('c')
  await page.getByTestId('cinema-root').waitFor({ state: 'detached', timeout: TIMEOUT_MS })
  await page.keyboard.press('f')
  await cinemaMode('fullscreen')
  await page.keyboard.press('f')
  await page.getByTestId('cinema-root').waitFor({ state: 'detached', timeout: TIMEOUT_MS })
  await shot('demo-shortcuts-defaults')

  step('a key is assigned and reset in Settings')
  let section = await openShortcutSettings(page)
  let cinemaRow = await assignKey(section, 'Cinema', 'v')
  await expectKey(cinemaRow, 'V')
  if (await cinemaRow.getByTestId('replays-shortcut-reset').isDisabled())
    fail('Reset stays disabled after the key changed')
  await shot('demo-shortcuts-changed')
  await cinemaRow.getByTestId('replays-shortcut-reset').click({ timeout: TIMEOUT_MS })
  await expectKey(cinemaRow, 'C')
  if (!(await cinemaRow.getByTestId('replays-shortcut-reset').isDisabled()))
    fail('Reset is enabled for the default key')

  step('a key used by another action is refused')
  cinemaRow = await assignKey(section, 'Cinema', 'm')
  const alert = cinemaRow.getByRole('alert')
  await alert.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  const refusal = ((await alert.textContent()) ?? '').trim()
  if (refusal !== 'M is already used by Mute') fail(`the refusal reads ${JSON.stringify(refusal)}`)
  await expectKey(cinemaRow, 'C')
  await shot('demo-shortcuts-refused')

  step("a changed key shows in the play button's tooltip")
  const pauseRow = await assignKey(section, 'Play / pause', 'p')
  await expectKey(pauseRow, 'P')
  await startPlayback(page, { shorten: false })
  const title = (await toggle.getAttribute('title')) ?? ''
  if (!title.endsWith('(P)')) fail(`the play button's tooltip reads ${JSON.stringify(title)}`)

  step('a changed key works at once and after a restart')
  // The session is still paused from the first step, so a toggle resumes it.
  await page.keyboard.press('Space')
  await waitForPaused(page, true, 'Space no longer toggles')
  await page.keyboard.press('p')
  await waitForPaused(page, false, 'P resumes')
  await waitForToggleFace(toggle, 'Pause')
  await page.keyboard.press('Space')
  await waitForPaused(page, false, 'Space no longer toggles')
  await page.keyboard.press('p')
  await waitForPaused(page, true, 'P pauses')
  const userDataDir = variantUserDataDir(runVariant)
  const restartVariant = `${runVariant}-demo-shortcuts-restart`
  const restartUserDataDir = variantUserDataDir(restartVariant)
  mkdirSync(restartUserDataDir, { recursive: true })
  await waitForStateJson(
    userDataDir,
    (doc) => doc.replays?.shortcuts?.togglePause === 'P',
    'the changed key in replays.shortcuts',
  )
  copyFileSync(join(userDataDir, 'state.json'), join(restartUserDataDir, 'state.json'))
  await withApp(
    {
      variant: restartVariant,
      viewport: { width: 1280, height: 800 },
      env: { Q2L_UI_ENGINE_DIR: replaysIntegratedEngineDir() },
    },
    async ({ page: secondPage }) => {
      const secondSection = await openShortcutSettings(secondPage)
      await expectKey(shortcutRow(secondSection, 'Play / pause'), 'P')
      await startPlayback(secondPage)
      // A restarted launcher resumes the remembered demo paused, so the key's effect is the flip.
      const pausedBefore = await enginePaused(secondPage)
      await secondPage.keyboard.press('p')
      await waitForPaused(secondPage, !pausedBefore, 'P after a restart')
    },
  )

  step('typing in the comment field fires no shortcut')
  section = await openShortcutSettings(page)
  await shortcutRow(section, 'Play / pause')
    .getByTestId('replays-shortcut-reset')
    .click({ timeout: TIMEOUT_MS })
  await startPlayback(page, { shorten: false })
  await page.keyboard.press('Space')
  await waitForPaused(page, false, 'Space after the reset')
  await waitForToggleFace(page.getByTestId('replays-timeline-toggle'), 'Pause')
  await page.keyboard.press('n')
  const field = page.getByTestId('replays-timeline-comment-field')
  await field.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  const pausedBefore = await enginePaused(page)
  const mutedBefore = await muted()
  await page.keyboard.type(' m')
  const typed = await field.inputValue()
  if (typed !== ' m') fail(`the comment field holds ${JSON.stringify(typed)}, not " m"`)
  if ((await enginePaused(page)) !== pausedBefore) fail('typing a space changed the play state')
  if ((await muted()) !== mutedBefore) fail('typing m changed the mute state')
  await shot('demo-shortcuts-typing')
}
