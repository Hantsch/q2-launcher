// An engine failure in integrated mode ends in a plain message on the stage, never a dead canvas:
// a damaged demo locks the timeline, missing data offers engine mode, running out of memory lets the
// next Play paint again, and a lost GPU context resumes through Retry. The engine is the fake engine
// (`failOn` arms a one-shot failure).
//
// Selectors: `replays-engine-canvas`, `replays-stage-reason`, `replays-stage-play-engine`,
// `replays-engine-lost`, `replays-engine-retry`, `replays-timeline-seek`, `replays-timeline-toggle`,
// `replays-timeline-stop`, `replays-crumb`, `actionbar-play`.
import { readFileSync } from 'node:fs'
import { rename } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import {
  REPLAYS_INTEGRATED_VARIANT,
  REPLAYS_PLAY_BASE_DEMO,
  REPLAYS_PLAY_CTF_DEMO,
  writeReplaysIntegratedFixture,
} from '../lib/fixture.mjs'
import { fakeEngineCounters, setFakeFailOn } from '../lib/fake-engine.mjs'
import { openDemos, openFolder, poll, selectDemo, TIMEOUT_MS } from '../lib/replays-copy-in.mjs'

export const variant = REPLAYS_INTEGRATED_VARIANT

const LOCALE = JSON.parse(
  readFileSync(
    new URL('../../src/renderer/src/modules/replays/locale/en.json', import.meta.url),
    'utf8',
  ),
)
const ERRORS = LOCALE.replays.integrated.error
const fill = (text, params) => text.replace(/\{\{(\w+)\}\}/g, (_, k) => params[k])

let installRoot = ''

export async function setup() {
  const fixture = writeReplaysIntegratedFixture()
  installRoot = fixture.installRoot
  return { env: fixture.env }
}

export default async function replaysIntegratedErrors({ page, step, shot }) {
  const canvas = page.getByTestId('replays-engine-canvas')
  const play = page.locator('[data-testid="actionbar-play"][data-action="view"]')
  const reason = page.getByTestId('replays-stage-reason')
  const engineButton = page.getByTestId('replays-stage-play-engine')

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
    await reason.waitFor({ state: 'visible', timeout: 15_000 })
    await poll(
      `the stage reason to read ${JSON.stringify(expected)}`,
      async () => ((await reason.textContent()) ?? '').includes(expected),
      TIMEOUT_MS,
    )
  }

  async function expectPlaying(label) {
    await canvas.waitFor({ state: 'visible', timeout: 15_000 })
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

  step('a truncated demo shows demoCorrupt and locks the timeline')
  await openDemos(page)
  await openFolder(page, 'ctf')
  await setFakeFailOn(page, 'frame')
  await selectDemo(page, REPLAYS_PLAY_CTF_DEMO)
  await poll('Play to be enabled', async () => !(await play.isDisabled()), TIMEOUT_MS)
  await play.click({ timeout: TIMEOUT_MS })
  await expectReason(ERRORS.demoCorrupt)
  for (const id of ['replays-timeline-seek', 'replays-timeline-toggle']) {
    await poll(
      `${id} to be aria-disabled`,
      async () => (await page.getByTestId(id).getAttribute('aria-disabled')) === 'true',
      TIMEOUT_MS,
    )
  }
  await shot('integrated-demo-corrupt')

  step('another demo plays after a damaged one')
  await playDemo('baseq2', REPLAYS_PLAY_BASE_DEMO)
  await reason.waitFor({ state: 'detached', timeout: 15_000 })
  await expectPlaying('the next demo')

  step('missing map data names the map and offers engine mode')
  await setFakeFailOn(page, 'load')
  await playDemo('ctf', REPLAYS_PLAY_CTF_DEMO)
  await expectReason(fill(ERRORS.missingData, { file: 'maps/q2dm1.bsp' }))
  await engineButton.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  await shot('integrated-missing-map')

  step('a missing pak0.pak names the file and offers engine mode')
  const pak = join(installRoot, 'baseq2', 'pak0.pak')
  const aside = join(dirname(pak), 'pak0.pak.aside')
  await rename(pak, aside)
  try {
    await playDemo('baseq2', REPLAYS_PLAY_BASE_DEMO)
    await expectReason(fill(ERRORS.missingData, { file: 'pak0.pak' }))
    await engineButton.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
    await shot('integrated-missing-pak0')
  } finally {
    await rename(aside, pak)
  }

  step('running out of memory says so and the next Play paints again')
  // The one-shot failure is armed while a demo plays: an idle loop of the previous session would
  // consume it before the new session's first frame.
  await playDemo('ctf', REPLAYS_PLAY_CTF_DEMO)
  await expectPlaying('the demo before the out-of-memory failure')
  await setFakeFailOn(page, 'oom')
  await expectReason(ERRORS.outOfMemory)
  await shot('integrated-out-of-memory')
  await playDemo('baseq2', REPLAYS_PLAY_BASE_DEMO)
  await reason.waitFor({ state: 'detached', timeout: 15_000 })
  await expectPlaying('after the out-of-memory failure')

  step('Retry after a lost GPU context resumes at or past the position it stopped at')
  await poll(
    'the demo to advance',
    async () => (await fakeEngineCounters(page)).state.positionMs >= 600,
    TIMEOUT_MS,
  )
  // The store's position is throttled against the engine's clock: let the engine run one throttle
  // window past the first check so the store has had a report before the context goes.
  const settled = (await fakeEngineCounters(page)).state.positionMs
  await poll(
    'the engine to run past one throttle window',
    async () => (await fakeEngineCounters(page)).state.positionMs >= settled + 600,
    TIMEOUT_MS,
  )
  await page.evaluate(() => {
    const c = document.querySelector('[data-testid="replays-engine-canvas"]')
    c.getContext('webgl2').getExtension('WEBGL_lose_context').loseContext()
  })
  const lost = page.getByTestId('replays-engine-lost')
  await lost.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  const lostAt = (await fakeEngineCounters(page)).state.positionMs
  await shot('integrated-gpu-lost')
  await page.getByTestId('replays-engine-retry').click({ timeout: TIMEOUT_MS })
  await lost.waitFor({ state: 'detached', timeout: 15_000 })
  await expectPlaying('after Retry')
  await poll(
    `the position to reach the ${lostAt} ms it stopped at`,
    async () => (await fakeEngineCounters(page)).state.positionMs >= lostAt,
    TIMEOUT_MS,
  )
}
