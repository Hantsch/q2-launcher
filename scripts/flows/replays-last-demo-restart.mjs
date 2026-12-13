// A restart keeps the last demo: with `replays.lastDemo` in state.json from the previous run, Demos
// opens with that demo selected, at its position, paused. The demo id is the one main derives from
// the file's path (sha256 of the resolved, case-folded path, first 16 hex characters - `idFor` in
// `src/main/modules/replays/discovery.ts`); duplicated here because this script runs under plain node.
//
// Selectors: `nav-replays`, `replays-engine-canvas`, `replays-detail-title`,
// `replays-timeline-{seek,toggle}`.
import { createHash } from 'node:crypto'
import { readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import {
  REPLAYS_INTEGRATED_VARIANT,
  REPLAYS_PLAY_CTF_DEMO,
  REPLAYS_PLAY_Q2PRO_ID,
  writeReplaysIntegratedPlayFixture,
} from '../lib/fixture.mjs'
import { setFakeDemoLength } from '../lib/fake-engine.mjs'
import { makeFail } from '../lib/flow-common.mjs'
import { variantUserDataDir } from '../lib/harness.mjs'
import { poll, TIMEOUT_MS, waitForToggleFace } from '../lib/replays-copy-in.mjs'

export const variant = REPLAYS_INTEGRATED_VARIANT

const LAST_POSITION_MS = 20_000

function demoIdFor(path) {
  const resolved = resolve(realpathSync.native(path))
  const key = process.platform === 'linux' ? resolved : resolved.toLowerCase()
  return createHash('sha256').update(key).digest('hex').slice(0, 16)
}

export async function setup({ variant: v }) {
  const fixture = writeReplaysIntegratedPlayFixture()
  const statePath = join(variantUserDataDir(v), 'state.json')
  const doc = JSON.parse(readFileSync(statePath, 'utf8'))
  doc.replays = {
    ...doc.replays,
    lastDemo: {
      demoId: demoIdFor(join(fixture.installRoot, 'ctf', 'demos', REPLAYS_PLAY_CTF_DEMO)),
      installationId: REPLAYS_PLAY_Q2PRO_ID,
      positionMs: LAST_POSITION_MS,
      povClientNum: null,
    },
  }
  writeFileSync(statePath, JSON.stringify(doc, null, 2))
  return { env: fixture.env }
}

const fail = makeFail('replays-last-demo-restart')

export default async function replaysLastDemoRestart({ page, step, shot }) {
  const canvas = page.getByTestId('replays-engine-canvas')
  const seekBar = page.getByTestId('replays-timeline-seek')
  const engine = () => page.evaluate(() => ({ ...globalThis.__q2lFakeEngine.state }))

  step('after a restart Demos opens with the last demo at its last position, paused')
  // Longer than the flow: the fake engine ends its demo on a wall-clock timer, paused or not.
  await setFakeDemoLength(page, 600_000)
  await page.getByTestId('nav-replays').click({ timeout: TIMEOUT_MS })
  await canvas.waitFor({ state: 'visible', timeout: 15_000 })
  await poll('the engine to be paused', async () => (await engine()).paused === 1, TIMEOUT_MS)
  await waitForToggleFace(page.getByTestId('replays-timeline-toggle'), 'Play')
  await poll(
    `the strip to be within 1 s of ${LAST_POSITION_MS} ms`,
    async () =>
      Math.abs(Number(await seekBar.getAttribute('data-position-ms')) - LAST_POSITION_MS) <= 1000,
    TIMEOUT_MS,
  )
  const title = await page.getByTestId('replays-detail-title').textContent({ timeout: TIMEOUT_MS })
  if (!(title ?? '').includes('play-ctf')) fail(`the selected demo is "${title}", not play-ctf`)
  await shot('last-demo-after-restart')
}
