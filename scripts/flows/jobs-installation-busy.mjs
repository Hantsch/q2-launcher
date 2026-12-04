// Story 219: the shared job runner's busy refusal, on the real surfaces. A write job holds the
// installation (dev:simulateJob 'writing' - the real runner and write guard); while it does, a mod
// install and an engine update for the same installation are both refused with the one visible
// reason, and neither leaves a job behind.
//
// Selectors: nav-mods, mods-install-<catalogId>, mods-tile-status-<id>, engine-update-action,
//   engine-update-dialog, engine-update-confirm, engine-update-error.
import {
  MODS_INSTALL_Q2PRO_ID,
  MODS_INSTALL_Q2PRO_NAME,
  MODS_INSTALL_R1Q2_ID,
  MODS_INSTALL_R1Q2_NAME,
} from '../lib/fixture.mjs'
import { modsInstallLifecycle, openMods, TIMEOUT_MS } from '../lib/mods-install-flow.mjs'

export const variant = 'populated'
let server = null
const lifecycle = modsInstallLifecycle((s) => (server = s))
export const setup = lifecycle.setup
export const teardown = lifecycle.teardown

/** The English text of `jobs.error.installationBusy` (`src/renderer/src/i18n/locales/en.shell.json`). */
const BUSY = /another job is changing this installation/i

const jobsFor = (page, id = MODS_INSTALL_R1Q2_ID) =>
  page.evaluate(
    (installationId) =>
      window.q2
        .invoke('jobs:list')
        .then((jobs) => jobs.filter((j) => j.installationId === installationId)),
    id,
  )

const holdWriteJob = (page, installationId) =>
  page.evaluate(
    (id) => window.q2.invoke('dev:simulateJob', { scenario: 'writing', installationId: id }),
    installationId,
  )

export default async function jobsInstallationBusy({ page, shot, step }) {
  step('select the r1q2 installation and open Mods')
  await openMods(page, MODS_INSTALL_R1Q2_NAME)
  await page
    .getByTestId('mods-install-fixturemod')
    .waitFor({ state: 'visible', timeout: TIMEOUT_MS })

  step('hold the installation with a write job')
  const held = await holdWriteJob(page, MODS_INSTALL_R1Q2_ID)
  if (!held?.ok) throw new Error(`dev:simulateJob('writing') failed: ${JSON.stringify(held)}`)
  const before = await jobsFor(page)
  const holder = before.find((j) => j.status === 'running')
  if (!holder) throw new Error(`expected the held write job, got ${JSON.stringify(before)}`)
  const holders = [holder]

  try {
    step('installing a mod is refused with a visible reason and starts no job')
    await page.getByTestId('mods-install-fixturemod').click({ timeout: TIMEOUT_MS })
    await page
      .getByTestId('mods-tile-status-fixturemod')
      .filter({ hasText: BUSY })
      .waitFor({ state: 'visible', timeout: TIMEOUT_MS })
    await shot('mod-install-refused')
    if ((await jobsFor(page)).length !== before.length) {
      throw new Error('the refused mod install created a job')
    }

    // R1Q2 has no build off Windows, so its Update stays disabled there: the engine half runs on
    // the Q2PRO installation, held the same way.
    let engineJobsBefore = before
    let engineInstallationId = MODS_INSTALL_R1Q2_ID
    if (process.platform !== 'win32') {
      step('hold the Q2PRO installation too: it is the one with an engine update to refuse')
      engineInstallationId = MODS_INSTALL_Q2PRO_ID
      await page
        .getByRole('button', { name: MODS_INSTALL_Q2PRO_NAME, exact: true })
        .click({ timeout: TIMEOUT_MS })
      const heldQ2pro = await holdWriteJob(page, engineInstallationId)
      if (!heldQ2pro?.ok) {
        throw new Error(`dev:simulateJob('writing') failed: ${JSON.stringify(heldQ2pro)}`)
      }
      engineJobsBefore = await jobsFor(page, engineInstallationId)
      const q2proHolder = engineJobsBefore.find((j) => j.status === 'running')
      if (!q2proHolder) {
        throw new Error(`expected the held write job, got ${JSON.stringify(engineJobsBefore)}`)
      }
      holders.push(q2proHolder)
    }

    step('an engine update is refused with the same visible reason and starts no job')
    const actionBar = page.locator('footer')
    await actionBar
      .getByTestId('engine-update-action')
      .getByRole('button')
      .click({ timeout: TIMEOUT_MS })
    await page
      .getByTestId('engine-update-dialog')
      .waitFor({ state: 'visible', timeout: TIMEOUT_MS })
    await page.getByTestId('engine-update-confirm').click({ timeout: TIMEOUT_MS })
    await page
      .getByTestId('engine-update-error')
      .filter({ hasText: BUSY })
      .waitFor({ state: 'visible', timeout: TIMEOUT_MS })
    await shot('engine-update-refused')
    if ((await jobsFor(page, engineInstallationId)).length !== engineJobsBefore.length) {
      throw new Error('the refused engine update created a job')
    }
    await page.keyboard.press('Escape')
    await page.getByRole('dialog').waitFor({ state: 'detached', timeout: TIMEOUT_MS })
  } finally {
    step('cancel the held write job')
    for (const { id } of holders) {
      await page.evaluate((jobId) => window.q2.invoke('jobs:cancel', jobId), id)
    }
  }

  const after = [
    ...(await jobsFor(page)),
    ...(process.platform === 'win32' ? [] : await jobsFor(page, MODS_INSTALL_Q2PRO_ID)),
  ]
  if (after.some((j) => j.status === 'running' || j.status === 'waiting')) {
    throw new Error(`a job is still active after cancel: ${JSON.stringify(after)}`)
  }
  console.log(`jobs-installation-busy: requested ${server?.requested.join(', ') || '(nothing)'}`)
}
