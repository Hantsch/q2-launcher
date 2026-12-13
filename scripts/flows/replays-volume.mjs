// Proves the timeline strip's volume slider and mute button steer the integrated player's audio gain, and
// that the level the user left is the level the next play starts at (story 237). The demo plays on the
// renderer's fake engine; the output's gain is read from `globalThis.__q2lAudio.gain`.
//
// Selectors: `replays-timeline-volume-{toggle,label}`, `replays-timeline-volume` (`VolumeControl.tsx`).
import {
  REPLAYS_INTEGRATED_VARIANT,
  REPLAYS_PLAY_CTF_DEMO,
  writeReplaysIntegratedFixture,
} from '../lib/fixture.mjs'
import { setFakeDemoLength } from '../lib/fake-engine.mjs'
import { openDemos, openFolder, poll } from '../lib/replays-copy-in.mjs'
import { FLOW_WAIT_BUDGET_MS } from '../lib/flow-wait-budget.mjs'

export const variant = REPLAYS_INTEGRATED_VARIANT

const TIMEOUT_MS = FLOW_WAIT_BUDGET_MS
// Longer than the whole flow: a finished demo ends the session's controls.
const DEMO_LENGTH_MS = 600_000

export async function setup() {
  return { env: writeReplaysIntegratedFixture().env }
}

/** Waits for the audio output's gain to be `expected`. */
async function expectGain(page, expected, label) {
  await poll(
    `${label}: the audio gain to be ${expected}`,
    async () => (await page.evaluate(() => globalThis.__q2lAudio?.gain)) === expected,
    TIMEOUT_MS,
  )
}

async function expectText(locator, expected, label) {
  const text = ((await locator.textContent()) ?? '').trim()
  if (!text.includes(expected))
    throw new Error(`replays-volume: ${label}: shows ${JSON.stringify(text)}, expected ${expected}`)
}

/** A range input is not fillable: set it the way a drag does, through the native setter and an input event. */
async function setSlider(slider, value) {
  await slider.evaluate((el, v) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  }, String(value))
}

async function playCtfDemo(page, timeline) {
  await page
    .getByTestId('replays-demo-row')
    .filter({ hasText: REPLAYS_PLAY_CTF_DEMO })
    .first()
    .click({ timeout: TIMEOUT_MS })
  const play = page.locator('[data-testid="actionbar-play"][data-action="view"]')
  await play.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  await poll('Play to be enabled', async () => !(await play.isDisabled()), TIMEOUT_MS)
  await play.click({ timeout: TIMEOUT_MS })
  await timeline.waitFor({ state: 'visible', timeout: 15_000 })
}

async function stopDemo(page, timeline) {
  await page.getByTestId('replays-timeline-stop').click({ timeout: TIMEOUT_MS })
  await timeline.waitFor({ state: 'detached', timeout: 10_000 })
}

export default async function replaysVolume({ page, step, shot }) {
  const timeline = page.getByTestId('replays-timeline')
  const toggle = page.getByTestId('replays-timeline-volume-toggle')
  const slider = page.getByTestId('replays-timeline-volume')
  const label = page.getByTestId('replays-timeline-volume-label')

  step('the strip shows a mute button and a slider at the default volume')
  await openDemos(page)
  await openFolder(page, 'ctf')
  await setFakeDemoLength(page, DEMO_LENGTH_MS)
  await playCtfDemo(page, timeline)
  await toggle.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  await slider.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  if ((await slider.inputValue()) !== '70')
    throw new Error(`replays-volume: slider starts at ${await slider.inputValue()}, expected 70`)
  await expectText(label, '70', 'initial label')
  await expectGain(page, 0.7, 'initial')
  await shot('volume-initial')

  step('moving the slider sets the audio gain')
  await setSlider(slider, 30)
  await expectGain(page, 0.3, 'slider to 30')
  await expectText(label, '30', 'label after slider')
  await shot('volume-30')

  step('a fast burst of slider moves ends on the last value')
  for (const value of [80, 75, 70, 65, 60, 55, 50, 45, 40, 30]) await setSlider(slider, value)
  await expectGain(page, 0.3, 'burst')

  step('mute silences the output and says so; unmute brings the level back')
  await toggle.click({ timeout: TIMEOUT_MS })
  await expectGain(page, 0, 'mute')
  await expectText(label, 'Muted', 'muted label')
  if ((await toggle.getAttribute('aria-pressed')) !== 'true')
    throw new Error('replays-volume: the mute button does not report being pressed')
  await shot('volume-muted')
  await toggle.click({ timeout: TIMEOUT_MS })
  await expectGain(page, 0.3, 'unmute')
  await expectText(label, '30', 'label after unmute')

  step('the arrow keys steer the focused slider and the mute shortcut toggles mute')
  await slider.focus()
  await page.keyboard.press('ArrowUp')
  await expectGain(page, 0.35, 'slider ArrowUp')
  await toggle.focus()
  await page.keyboard.press('M')
  await expectGain(page, 0, 'mute by M')
  await page.keyboard.press('M')
  await expectGain(page, 0.35, 'unmute by M')

  step('the next play starts at the volume I left')
  await stopDemo(page, timeline)
  await playCtfDemo(page, timeline)
  await slider.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  await poll('the slider to read 35', async () => (await slider.inputValue()) === '35', TIMEOUT_MS)
  await expectGain(page, 0.35, 'remembered level')
  await shot('volume-remembered')
  await stopDemo(page, timeline)
}
