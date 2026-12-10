// Demo detail pane acceptance flow: the pane sits beside the list from the first paint, empty
// until a demo is chosen, and neither selecting, deselecting nor filtering moves the list's width.
// Runs against the `replays-rows` fixture variant (`scripts/lib/fixture.mjs`'s
// `writeReplaysRowsFixture()`), so this flow needs no `setup()`/`teardown()` of its own.
//
// Selectors - read `ReplaysView.tsx` and `DemoDetailPanel.tsx` before changing:
//   replays-list-pane          ReplaysView.tsx - the list column
//   replays-detail-pane        ReplaysView.tsx - the pane beside it, always rendered
//   replays-detail-empty       ReplaysView.tsx - the empty state inside the pane
//   replays-detail             DemoDetailPanel.tsx - the panel, only while one demo is selected
//   replays-detail-input-name  DemoDetailPanel.tsx - the name field
//   replays-detail-close       absent - the pane has no close button
//   replays-demo-scroll        VirtualDemoList.tsx - the focusable list container
//   replays-filter-search      DemoListFilterBar.tsx - the free-text filter
//   replays-demo-row           DemoRow.tsx - one demo row; replays-demo-name / -date are its cells

import { resize, variantUserDataDir } from '../lib/harness.mjs'
import { waitForStateJson } from '../lib/state-json.mjs'
import { openDemosRoot, rowFor } from '../lib/replays-copy-in.mjs'
import { FLOW_WAIT_BUDGET_MS } from '../lib/flow-wait-budget.mjs'

const TIMEOUT_MS = FLOW_WAIT_BUDGET_MS
/** The tdm fixture demo's display name, as its row and the pane's name field show it. */
const DEMO_NAME = 'Fixture TDM Match'

export const variant = 'replays-rows'

/** Rows, list scroller and detail pane measured in one evaluate; every rect is a plain object. */
async function readListGeometry(page) {
  return page.evaluate(() => {
    const rect = (el) => {
      if (!el) return null
      const r = el.getBoundingClientRect()
      return { x: r.x, y: r.y, right: r.right, bottom: r.bottom, width: r.width, height: r.height }
    }
    const byId = (id) => document.querySelector(`[data-testid="${id}"]`)
    const rows = [...document.querySelectorAll('[data-testid="replays-demo-row"]')].map((el) => {
      const date = el.querySelector('[data-testid="replays-demo-date"]')
      return {
        id: el.getAttribute('data-demo-id'),
        height: el.getBoundingClientRect().height,
        nameWidth: rect(el.querySelector('[data-testid="replays-demo-name"]').parentElement).width,
        dateShown: date.getClientRects().length > 0,
        dateClipped: date.scrollWidth > date.clientWidth,
      }
    })
    const scroller = byId('replays-demo-scroll')
    return {
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
      rows,
      scroll: { scrollWidth: scroller.scrollWidth, clientWidth: scroller.clientWidth },
      pane: rect(byId('replays-detail-pane')),
      empty: rect(byId('replays-detail-empty')),
    }
  })
}

function assertListGeometry(g, where, wide) {
  const fail = (message) => {
    throw new Error(`replays-detail-always-shown at ${where}: ${message}`)
  }
  if (g.rows.length === 0) fail('no demo rows')
  for (const r of g.rows) {
    if (Math.abs(r.height - 56) > 1) fail(`row ${r.id} is ${r.height}px tall, want 56`)
    if (r.nameWidth < 128) fail(`row ${r.id} name cell is ${r.nameWidth}px, want >= 128`)
    if (r.dateShown !== wide) fail(`row ${r.id} date visible=${r.dateShown}, want ${wide}`)
    if (r.dateShown && r.dateClipped) fail(`row ${r.id} date is cut off`)
  }
  if (g.scroll.scrollWidth > g.scroll.clientWidth) {
    fail(`the list scrolls sideways (${g.scroll.scrollWidth} > ${g.scroll.clientWidth})`)
  }
  const { pane, empty } = g
  if (!pane || !empty) fail('the detail pane or its empty state is missing')
  if (Math.abs(pane.width - 320) > 1) fail(`the detail pane is ${pane.width}px wide, want 320`)
  const within = (inner, outer) =>
    inner.x >= outer.x - 0.5 &&
    inner.y >= outer.y - 0.5 &&
    inner.right <= outer.right + 0.5 &&
    inner.bottom <= outer.bottom + 0.5
  const window = { x: 0, y: 0, right: g.innerWidth, bottom: g.innerHeight }
  if (!within(empty, pane) || !within(empty, window)) {
    fail('the empty state lies outside the pane or the window')
  }
}

export default async function replaysDetailAlwaysShown({ page, app, shot, step }) {
  const pane = page.getByTestId('replays-detail-pane')
  const empty = page.getByTestId('replays-detail-empty')
  const list = page.getByTestId('replays-list-pane')

  const listWidth = async () => (await list.boundingBox()).width
  const expectEmptyPane = async () => {
    await pane.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
    await empty.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
    await pane.getByTestId('replays-detail').waitFor({ state: 'detached', timeout: TIMEOUT_MS })
  }
  const expectSameWidth = async (label, expected) => {
    const width = await listWidth()
    if (Math.abs(width - expected) > 1) {
      throw new Error(
        `replays-detail-always-shown: ${label} moved the list width from ${expected}px to ${width}px`,
      )
    }
  }

  step('the pane is beside the list and empty before any demo is chosen')
  await openDemosRoot(page)
  await expectEmptyPane()
  await shot('replays-detail-empty')

  step('demo rows keep their name and the pane keeps w-80 at 1280x800 and 940x620')
  for (const [size, wide] of [
    [{ width: 1280, height: 800 }, true],
    [{ width: 940, height: 620 }, false],
  ]) {
    await resize(app, size)
    assertListGeometry(await readListGeometry(page), `${size.width}x${size.height}`, wide)
  }
  await resize(app, { width: 1280, height: 800 })
  const width = await listWidth()

  step('selecting a demo fills the pane without moving the list')
  await rowFor(page, DEMO_NAME).click({ timeout: TIMEOUT_MS })
  const detail = pane.getByTestId('replays-detail')
  await detail.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  const name = await detail.getByTestId('replays-detail-input-name').inputValue()
  if (!name.includes(DEMO_NAME)) {
    throw new Error(
      `replays-detail-always-shown: the pane should show "${DEMO_NAME}", got "${name}"`,
    )
  }
  await empty.waitFor({ state: 'detached', timeout: TIMEOUT_MS })
  const closeButtons = await detail.getByTestId('replays-detail-close').count()
  if (closeButtons !== 0) {
    throw new Error(
      `replays-detail-always-shown: the pane should have no close button, found ${closeButtons}`,
    )
  }
  await expectSameWidth('selecting a demo', width)

  step('Escape in the list returns the pane to its empty state')
  await page.getByTestId('replays-demo-scroll').press('Escape')
  await expectEmptyPane()
  await expectSameWidth('Escape', width)

  step('filtering the selected demo out empties the pane without moving the list')
  await rowFor(page, DEMO_NAME).click({ timeout: TIMEOUT_MS })
  await detail.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  const search = page.getByTestId('replays-filter-search')
  await search.fill('no-demo-is-named-like-this')
  await expectEmptyPane()
  await expectSameWidth('a non-matching filter', width)

  // The filter is persisted after a debounce: leave it empty for the flows that follow.
  await search.fill('')
  await waitForStateJson(
    variantUserDataDir(variant),
    (state) => (state.replays?.listFilter?.search ?? '') === '',
    'state.json to persist the cleared search',
  )
}
