// The integrated player serves the active installation's own game data: the display cvars of its
// `.cfg` files reach the engine (and nothing unsafe does), a pack added to `baseq2` is there on the
// next Play, and after switching the active installation only that installation's packs are served.
// The engine is the renderer's fake engine; its counters live on `globalThis.__q2lFakeEngine`.
//
// Selectors: `replays-engine-canvas`, `replays-timeline-stop`, `replays-demo-row`,
// `actionbar-play[data-action="view"]`.
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  REPLAYS_INTEGRATED_SECOND_PAK,
  REPLAYS_INTEGRATED_VARIANT,
  REPLAYS_PLAY_BASE_DEMO,
  REPLAYS_PLAY_R1Q2_ID,
  writeReplaysIntegratedPlayFixture,
} from '../lib/fixture.mjs'
import { fakeEngineCounters } from '../lib/fake-engine.mjs'
import { makeFail } from '../lib/flow-common.mjs'
import { openDemos, openFolder, poll, selectDemo, TIMEOUT_MS } from '../lib/replays-copy-in.mjs'

export const variant = REPLAYS_INTEGRATED_VARIANT

const ADDED_PAK = 'zz-added.pak'

let installRoot = ''

export async function setup() {
  const fixture = writeReplaysIntegratedPlayFixture()
  installRoot = fixture.installRoot
  return { env: fixture.env }
}

const fail = makeFail('replays-integrated-installation-data')

export default async function replaysIntegratedInstallationData({ page, step }) {
  const play = page.locator('[data-testid="actionbar-play"][data-action="view"]')
  const canvas = page.getByTestId('replays-engine-canvas')
  const consoleLines = () => page.evaluate(() => window.__q2lEngineConsole?.() ?? [])

  // The fake's counters outlive an instance, so each Play starts from an empty record of what the
  // engine was given.
  const clearRecord = () =>
    page.evaluate(() => {
      const counters = globalThis.__q2lFakeEngine
      if (counters) {
        counters.files = {}
        counters.cvars = {}
      }
    })

  async function playBaseDemo() {
    const started = (await fakeEngineCounters(page)).mainArgs?.length ?? 0
    await openDemos(page)
    if ((await page.getByTestId('replays-demo-row').count()) === 0) await openFolder(page, 'baseq2')
    await selectDemo(page, REPLAYS_PLAY_BASE_DEMO)
    await poll('Play to be enabled', async () => !(await play.isDisabled()), TIMEOUT_MS)
    await play.click({ timeout: TIMEOUT_MS })
    await canvas.waitFor({ state: 'visible', timeout: 15_000 })
    await poll(
      'the engine to start',
      async () => ((await fakeEngineCounters(page)).mainArgs?.length ?? 0) > started,
      TIMEOUT_MS,
    )
    return fakeEngineCounters(page)
  }

  async function stop() {
    await page.getByTestId('replays-timeline-stop').click({ timeout: TIMEOUT_MS })
    await canvas.waitFor({ state: 'detached' })
  }

  step('fov and crosshair from config.cfg reach the engine')
  const first = await playBaseDemo()
  if (first.cvars.fov !== '110' || first.cvars.crosshair !== '2')
    fail(`fov/crosshair did not reach the engine: ${JSON.stringify(first.cvars)}`)
  for (const name of ['vid_fullscreen', 'rate'])
    if (name in first.cvars)
      fail(`${name} must not reach the engine: ${JSON.stringify(first.cvars)}`)
  const reached = (await consoleLines()).filter((l) => /quit/i.test(l))
  if (reached.length) fail(`a bound quit reached the engine console: ${JSON.stringify(reached)}`)
  await stop()

  step('a pack added to baseq2 is served to a fresh instance on the next play')
  await writeFile(join(installRoot, 'baseq2', ADDED_PAK), 'added pack')
  const instancesBefore = first.instances
  await clearRecord()
  const second = await playBaseDemo()
  if (!(second.instances > instancesBefore)) fail('the next Play did not start a fresh instance')
  if (!(`/q2/baseq2/${ADDED_PAK}` in second.files))
    fail(`${ADDED_PAK} was not served: ${JSON.stringify(Object.keys(second.files))}`)
  await stop()

  step('after switching the active installation only its packs are served')
  await page.evaluate((id) => window.q2.invoke('installations:setActive', id), REPLAYS_PLAY_R1Q2_ID)
  await clearRecord()
  const third = await playBaseDemo()
  const paths = Object.keys(third.files)
  if (!paths.includes(`/q2/baseq2/${REPLAYS_INTEGRATED_SECOND_PAK}`))
    fail(`the second installation's pack is not served: ${JSON.stringify(paths)}`)
  if (paths.includes(`/q2/baseq2/${ADDED_PAK}`))
    fail(`the first installation's ${ADDED_PAK} is still served: ${JSON.stringify(paths)}`)
  await stop()
}
