// An opentdm demo plays in the integrated mode on an R1Q2 installation that has no `opentdm` folder
// and no copy of the demo's map in its packs: the stage says which map file is missing and offers
// engine mode, and once the map sits loose in `baseq2/maps` the same demo plays. The engine is the
// fake engine (`__q2lFakeEngine`).
//
// Selectors: `replays-mod-missing-dialog`, `replays-mod-missing-confirm`, `replays-stage-reason`,
// `replays-stage-play-engine`, `replays-engine-canvas`.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  REPLAYS_INTEGRATED_R1Q2_VARIANT,
  REPLAYS_PLAY_MISSING_MOD_DEMO,
  writeReplaysIntegratedR1q2Fixture,
} from '../lib/fixture.mjs'
import { fakeEngineCounters } from '../lib/fake-engine.mjs'
import { openDemos, openFolder, poll, TIMEOUT_MS } from '../lib/replays-copy-in.mjs'
import { integratedErrorText, integratedStage } from '../lib/replays-integrated-stage.mjs'

export const variant = REPLAYS_INTEGRATED_R1Q2_VARIANT

let r1q2Root = ''

export async function setup() {
  const fixture = writeReplaysIntegratedR1q2Fixture()
  r1q2Root = fixture.r1q2Root
  return { env: fixture.env }
}

export default async function replaysIntegratedR1q2({ page, step, shot }) {
  const { reason, engineButton, playDemo, expectReason, expectPlaying } = integratedStage(page)
  const dialog = page.getByTestId('replays-mod-missing-dialog')

  async function playTdmDemo() {
    await playDemo('baseq2', REPLAYS_PLAY_MISSING_MOD_DEMO)
    await dialog.waitFor({ state: 'visible' })
    await page.getByTestId('replays-mod-missing-confirm').click({ timeout: TIMEOUT_MS })
    await dialog.waitFor({ state: 'detached' })
  }

  step('a demo whose map is nowhere names the map and offers engine mode')
  await openDemos(page)
  await openFolder(page, 'baseq2')
  await playTdmDemo()
  await expectReason(integratedErrorText('missingData', { file: 'maps/q2rdm2.bsp' }))
  await engineButton.waitFor({ state: 'visible' })
  await shot('map-nowhere')

  step('the demo plays once its map is in baseq2/maps')
  mkdirSync(join(r1q2Root, 'baseq2', 'maps'), { recursive: true })
  writeFileSync(join(r1q2Root, 'baseq2', 'maps', 'q2rdm2.bsp'), 'q2rdm2')
  await playTdmDemo()
  await reason.waitFor({ state: 'detached' })
  await expectPlaying('the demo with its map in place')
  const advancedFrom = (await fakeEngineCounters(page)).state.positionMs
  await poll(
    'the demo position to advance',
    async () => (await fakeEngineCounters(page)).state.positionMs > advancedFrom,
    TIMEOUT_MS,
  )
  await shot('map-in-baseq2')
}
