// Collection frame flow: the config list takes Library's frame; the profile editor
// keeps the wide frame (story 337).
//
// Selectors: nav-library, nav-config, page-header (PageHeader.tsx), config-profile-row (ConfigView
// list), config-profile-header (the editor's header).
import { FLOW_WAIT_BUDGET_MS } from '../lib/flow-wait-budget.mjs'
const TIMEOUT_MS = FLOW_WAIT_BUDGET_MS
const TOLERANCE_PX = 1
const WIDE_MARGIN_PX = 64

async function headerBox(page) {
  const header = page.getByTestId('page-header').first()
  await header.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  const box = await header.boundingBox()
  if (!box) throw new Error('page-header has no bounding box')
  return box
}

export default async function collectionFrame({ page, shot, step }) {
  step("the config list's header sits where Library's does")
  await page.getByTestId('nav-library').click({ timeout: TIMEOUT_MS })
  const library = await headerBox(page)
  await page.getByTestId('nav-config').click({ timeout: TIMEOUT_MS })
  await page
    .getByTestId('config-profile-row')
    .first()
    .waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  const list = await headerBox(page)
  for (const key of ['x', 'y', 'width']) {
    if (Math.abs(library[key] - list[key]) > TOLERANCE_PX) {
      throw new Error(`page-header ${key}: library ${library[key]}, config list ${list[key]}`)
    }
  }
  await shot('config-list-frame')

  step("the active installation's default profile is marked")
  const marked = page.locator('[data-testid="config-profile-row"][aria-current="true"]')
  const plain = page.getByTestId('config-profile-row').filter({ hasText: 'Plain Profile' })
  if ((await marked.count()) !== 1)
    throw new Error(`expected one active row, got ${await marked.count()}`)
  if ((await plain.first().getAttribute('aria-current')) !== 'true') {
    throw new Error('Plain Profile row is not aria-current')
  }
  if ((await plain.first().getByTestId('config-profile-active').count()) !== 1) {
    throw new Error('Plain Profile row has no active marker')
  }

  step('both panels pad at the panel step')
  for (const id of ['config-profiles-panel', 'config-installations-panel']) {
    const panel = page.getByTestId(id)
    const pad = await panel.evaluate((el) => {
      const cs = getComputedStyle(el)
      return [cs.paddingTop, cs.paddingLeft]
    })
    if (pad.some((v) => v !== '20px'))
      throw new Error(`${id} padding ${pad.join(' / ')}, want 20px`)
    const h2 = await panel.locator('h2').count()
    if (h2 !== 1) throw new Error(`${id} has ${h2} h2, want 1`)
  }

  step('the profile editor keeps the wide frame')
  await page
    .getByTestId('config-profile-row')
    .filter({ hasText: 'Plain Profile' })
    .first()
    .click({ timeout: TIMEOUT_MS })
  const editorHeader = page.getByTestId('config-profile-header')
  await editorHeader.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  const editor = await editorHeader.boundingBox()
  if (!editor) throw new Error('config-profile-header has no bounding box')
  if (editor.width <= list.width + WIDE_MARGIN_PX) {
    throw new Error(`editor width ${editor.width} is not wider than list ${list.width} + 64`)
  }
  await shot('config-editor-frame')
}
