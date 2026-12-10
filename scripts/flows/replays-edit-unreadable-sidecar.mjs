// Story 243 acceptance flow: the first edit of a demo whose sidecar cannot be parsed asks before it
// replaces that file; once confirmed, later edits write straight through. Runs against the
// `replays-rows` fixture variant with a `setup()` that writes a corrupt `.json` next to
// `REPLAYS_ROWS_MVD_DEMO`.
//
// Selectors - read `DemoDetailPanel.tsx` and `ReplaceSidecarDialog.tsx`:
//   replays-detail-input-<field>      DemoDetailPanel.tsx - one in-place input per text fact
//   replays-replace-sidecar-dialog    ReplaceSidecarDialog.tsx
//   replays-replace-confirm           ReplaceSidecarDialog.tsx

import { readFileSync, writeFileSync } from 'node:fs'
import { makeFail } from '../lib/flow-common.mjs'
import { REPLAYS_ROWS_MVD_DEMO, replaysRowsSidecarPath } from '../lib/fixture.mjs'
import { rowFor, openDemosRoot, makeSidecarWaiter } from '../lib/replays-copy-in.mjs'
import { FLOW_WAIT_BUDGET_MS } from '../lib/flow-wait-budget.mjs'

const TIMEOUT_MS = FLOW_WAIT_BUDGET_MS

export const variant = 'replays-rows'

const NAME = 'Replaced for good'
const MOD = 'lithium'

export async function setup() {
  writeFileSync(replaysRowsSidecarPath(REPLAYS_ROWS_MVD_DEMO), '{ this is not json', 'utf8')
}

const waitForSidecar = makeSidecarWaiter(() => {
  try {
    return JSON.parse(readFileSync(replaysRowsSidecarPath(REPLAYS_ROWS_MVD_DEMO), 'utf8'))
  } catch {
    return null // still unreadable
  }
}, makeFail('replays-edit-unreadable-sidecar'))

export default async function replaysEditUnreadableSidecar({ page, shot, step }) {
  await openDemosRoot(page)
  await rowFor(page, REPLAYS_ROWS_MVD_DEMO).click({ timeout: TIMEOUT_MS })
  await page.getByTestId('replays-detail-title').waitFor({ state: 'attached', timeout: TIMEOUT_MS })

  step('a quick edit waiting for the replace dialog keeps showing the new rating')
  const star = page.getByTestId('replays-detail-rating-star-5')
  const wasChecked = await star.getAttribute('aria-checked')
  await star.click({ timeout: TIMEOUT_MS })
  await page
    .getByTestId('replays-replace-sidecar-dialog')
    .waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  await page.waitForFunction(
    ([id, before]) =>
      document.querySelector(`[data-testid="${id}"]`)?.getAttribute('aria-checked') !== before,
    ['replays-detail-rating-star-5', wasChecked],
    { timeout: TIMEOUT_MS },
  )
  await page.keyboard.press('Escape')
  await page
    .getByTestId('replays-replace-sidecar-dialog')
    .waitFor({ state: 'detached', timeout: TIMEOUT_MS })

  step('the first edit asks before replacing an unreadable sidecar')
  const name = page.getByTestId('replays-detail-input-name')
  await name.fill(NAME)
  await name.press('Enter')
  const dialog = page.getByTestId('replays-replace-sidecar-dialog')
  await dialog.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  await shot('replays-edit-unreadable-sidecar')
  await page.getByTestId('replays-replace-confirm').click({ timeout: TIMEOUT_MS })
  await waitForSidecar((sidecar) => sidecar.name === NAME, 'confirming must write the name')

  const mod = page.getByTestId('replays-detail-input-mod')
  await mod.fill(MOD)
  await mod.press('Enter')
  await waitForSidecar((sidecar) => sidecar.mod === MOD, 'a second edit must be written')
  if ((await dialog.count()) !== 0) {
    throw new Error('replays-edit-unreadable-sidecar: the second edit asked again')
  }
}
