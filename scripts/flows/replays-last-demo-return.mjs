// Demos remembers the last demo: leaving the tab frees the engine (the session ends), and coming
// back reopens the same demo selected, at the same position, paused. A demo played to its end is
// remembered at its start. The "engine" is the renderer's fake engine (`__q2lFakeEngine`), whose own
// clock is what the strip's `data-position-ms` is compared with; positions are read while paused,
// so no assertion depends on elapsed time.
//
// Selectors: `nav-home`, `nav-replays`, `replays-engine-canvas`, `replays-detail-title`,
// `replays-timeline-{seek,toggle,stop}`, `actionbar-play[data-action="view"]`.
import { REPLAYS_INTEGRATED_VARIANT, REPLAYS_PLAY_CTF_DEMO } from '../lib/fixture.mjs'
import { writeReplaysIntegratedPlayFixture } from '../lib/fixture.mjs'
import { setFakeDemoLength } from '../lib/fake-engine.mjs'
import { makeFail } from '../lib/flow-common.mjs'
import { variantUserDataDir } from '../lib/harness.mjs'
import {
  openDemos,
  openFolder,
  poll,
  selectDemo,
  TIMEOUT_MS,
  waitForToggleFace,
} from '../lib/replays-copy-in.mjs'
import { waitForStateJson } from '../lib/state-json.mjs'

export const variant = REPLAYS_INTEGRATED_VARIANT

// Longer than the whole flow: the fake engine ends its demo on a wall-clock timer from each load.
const LONG_DEMO_MS = 600_000
const SHORT_DEMO_MS = 1_500

export async function setup() {
  return { env: writeReplaysIntegratedPlayFixture().env }
}

const fail = makeFail('replays-last-demo-return')

export default async function replaysLastDemoReturn({ page, step, shot }) {
  const play = page.locator('[data-testid="actionbar-play"][data-action="view"]')
  const canvas = page.getByTestId('replays-engine-canvas')
  const toggle = page.getByTestId('replays-timeline-toggle')
  const seekBar = page.getByTestId('replays-timeline-seek')
  const title = page.getByTestId('replays-detail-title')
  const engine = () => page.evaluate(() => ({ ...globalThis.__q2lFakeEngine.state }))
  const shownMs = async () => Number(await seekBar.getAttribute('data-position-ms'))
  const lastDemo = (label, predicate) =>
    waitForStateJson(
      variantUserDataDir(REPLAYS_INTEGRATED_VARIANT),
      (doc) => doc.replays?.lastDemo != null && predicate(doc.replays.lastDemo),
      label,
      { timeoutMs: TIMEOUT_MS },
    )

  async function playSelected() {
    await poll('Play to be enabled', async () => !(await play.isDisabled()), TIMEOUT_MS)
    await play.click({ timeout: TIMEOUT_MS })
    await canvas.waitFor({ state: 'visible', timeout: 15_000 })
  }

  async function leaveAndReturn() {
    await page.getByTestId('nav-home').click({ timeout: TIMEOUT_MS })
    await canvas.waitFor({ state: 'detached', timeout: TIMEOUT_MS })
    await page.getByTestId('nav-replays').click({ timeout: TIMEOUT_MS })
    await canvas.waitFor({ state: 'visible', timeout: 15_000 })
  }

  async function expectRestoredPaused(label, expectedMs, demoTitle) {
    await poll(
      `${label}: the engine to be paused`,
      async () => (await engine()).paused === 1,
      TIMEOUT_MS,
    )
    await waitForToggleFace(toggle, 'Play')
    let seen = null
    await poll(
      `${label}: the strip to be within 1 s of ${expectedMs} ms`,
      async () => {
        seen = { shown: await shownMs(), engine: (await engine()).positionMs }
        return Math.abs(seen.shown - expectedMs) <= 1000
      },
      TIMEOUT_MS,
    ).catch((error) => fail(`${error.message}; last seen ${JSON.stringify(seen)}`))
    const shownTitle = await title.textContent({ timeout: TIMEOUT_MS })
    if (shownTitle !== demoTitle)
      fail(`${label}: selected demo is "${shownTitle}", not "${demoTitle}"`)
  }

  step('leaving Demos and coming back shows the same demo at the same position, paused')
  await openDemos(page)
  await openFolder(page, 'ctf')
  await selectDemo(page, REPLAYS_PLAY_CTF_DEMO)
  const demoTitle = await title.textContent({ timeout: TIMEOUT_MS })
  await setFakeDemoLength(page, LONG_DEMO_MS)
  await playSelected()
  await poll('the demo clock to run', async () => (await engine()).positionMs > 0, 15_000)
  await waitForToggleFace(toggle, 'Pause')
  await toggle.click({ timeout: TIMEOUT_MS })
  await poll('the engine to be paused', async () => (await engine()).paused === 1, TIMEOUT_MS)
  const box = await seekBar.boundingBox()
  if (!box) fail('the seek bar has no box')
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  const durationS = Number(await seekBar.getAttribute('aria-valuemax'))
  const halfMs = Math.floor(durationS / 2) * 1000
  await poll(
    'the seek to reach the engine',
    async () => Math.abs((await engine()).positionMs - halfMs) <= 1000,
    TIMEOUT_MS,
  )
  const seekedMs = (await engine()).positionMs
  await lastDemo(
    `state.json's replays.lastDemo near ${seekedMs} ms while the demo is open`,
    (last) => Math.abs(last.positionMs - seekedMs) <= 1000,
  )
  if ((await canvas.count()) === 0) fail('the session ended before lastDemo was written')
  await leaveAndReturn()
  await expectRestoredPaused('after coming back', seekedMs, demoTitle)
  await shot('last-demo-restored-paused')

  step('a demo played to the end comes back at its start')
  await page.getByTestId('replays-timeline-stop').click({ timeout: TIMEOUT_MS })
  await canvas.waitFor({ state: 'detached', timeout: TIMEOUT_MS })
  // The counters outlive each engine instance, so the next load runs with this length.
  await page.evaluate((ms) => {
    globalThis.__q2lFakeEngine.demoPlayMs = ms
  }, SHORT_DEMO_MS)
  await playSelected()
  await poll('the demo to reach its end', async () => (await engine()).demoState === 3, 15_000)
  await lastDemo("state.json's replays.lastDemo at the demo's start", (l) => l.positionMs === 0)
  await page.evaluate((ms) => {
    globalThis.__q2lFakeEngine.demoPlayMs = ms
  }, LONG_DEMO_MS)
  await leaveAndReturn()
  await expectRestoredPaused('after a finished demo', 0, demoTitle)
  await shot('last-demo-finished-restored-at-start')
}
