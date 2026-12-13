// The integrated player's stage as a flow reads it: Play on a demo row, the failure reason the stage
// shows, and the canvas painting against the fake engine's frame counter.
//
// Selectors: `replays-engine-canvas`, `replays-stage-reason`,
// `replays-timeline-stop`, `replays-crumb`, `actionbar-play[data-action="view"]`.
import { readFileSync } from 'node:fs'
import { fakeEngineCounters } from './fake-engine.mjs'
import { openFolder, poll, selectDemo, TIMEOUT_MS } from './replays-copy-in.mjs'

const ERRORS = JSON.parse(
  readFileSync(
    new URL('../../src/renderer/src/modules/replays/locale/en.json', import.meta.url),
    'utf8',
  ),
).replays.integrated.error

/** The English stage text of an integrated-mode failure, its `{{param}}`s filled in. */
export function integratedErrorText(key, params = {}) {
  return ERRORS[key].replace(/\{\{(\w+)\}\}/g, (_, name) => params[name])
}

export function integratedStage(page) {
  const canvas = page.getByTestId('replays-engine-canvas')
  const play = page.locator('[data-testid="actionbar-play"][data-action="view"]')
  const reason = page.getByTestId('replays-stage-reason')

  /** Back to the demo list, then selects `name` (inside `folder`) and clicks Play. */
  async function playDemo(folder, name) {
    // The stage covers the list while a demo or its failure is showing.
    const stop = page.getByTestId('replays-timeline-stop')
    if (await stop.isVisible()) await stop.click({ timeout: TIMEOUT_MS })
    await page.getByTestId('replays-crumb').first().click({ timeout: TIMEOUT_MS })
    if (folder) await openFolder(page, folder)
    await selectDemo(page, name)
    await poll('Play to be enabled', async () => !(await play.isDisabled()), TIMEOUT_MS)
    await play.click({ timeout: TIMEOUT_MS })
  }

  async function expectReason(expected) {
    await reason.waitFor({ state: 'visible' })
    await poll(
      `the stage reason to read ${JSON.stringify(expected)}`,
      async () => ((await reason.textContent()) ?? '').includes(expected),
      TIMEOUT_MS,
    )
  }

  /** The stage offers no way out of the integrated player: no engine-mode button next to the reason. */
  async function expectNoEngineOffer() {
    await reason.waitFor({ state: 'visible' })
    if ((await page.getByTestId('replays-stage-play-engine').count()) !== 0)
      throw new Error('the stage offers engine mode next to its failure reason')
  }

  async function expectPlaying(label) {
    await canvas.waitFor({ state: 'visible' })
    await poll(
      `${label}: frames to keep arriving`,
      async () => {
        const before = (await fakeEngineCounters(page)).frames
        await page.evaluate(
          () =>
            new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
        )
        return (await fakeEngineCounters(page)).frames > before
      },
      TIMEOUT_MS,
    )
  }

  return { canvas, play, reason, playDemo, expectReason, expectNoEngineOffer, expectPlaying }
}
