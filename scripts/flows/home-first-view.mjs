// Story 333 acceptance flow: the two default dashboard tiles fit the home first view at 1280x800 -
// no page scroll, no nested scroll, filling the row from the hero's left edge to the grid's right.
//
// Runs against the `populated` fixture (the flow runner's default variant). It resets the layout to
// the default first, so it is independent of what a previous flow left behind, and it leaves that
// reset layout in place: `npm run ui:seed` before `ui:flow home-dashboard-arrange` (which asserts
// the seeded layout byte for byte), same as `home-dashboard-keyboard.mjs`.
import { resize } from '../lib/harness.mjs'
import { FLOW_WAIT_BUDGET_MS } from '../lib/flow-wait-budget.mjs'

const TIMEOUT_MS = FLOW_WAIT_BUDGET_MS
const EPSILON_PX = 1

/** Mirrors src/shared/modules/home.ts's `DEFAULT_HOME_LAYOUT` (`.mjs` flows cannot import TS). */
const DEFAULT_HOME_LAYOUT = {
  tiles: [
    { moduleId: 'playtime', x: 0, y: 0, w: 6, h: 5 },
    { moduleId: 'configProfiles', x: 6, y: 0, w: 6, h: 5 },
  ],
}

async function waitForTileAtCells(page, expected) {
  await page.waitForFunction(
    ({ testId, column, row }) => {
      const el = document.querySelector(`[data-testid="${testId}"]`)
      return el instanceof HTMLElement && el.style.gridColumn === column && el.style.gridRow === row
    },
    {
      testId: `dashboard-tile-${expected.moduleId}`,
      column: `${expected.x + 1} / span ${expected.w}`,
      row: `${expected.y + 1} / span ${expected.h}`,
    },
    { timeout: TIMEOUT_MS },
  )
}

async function resetToDefaultLayout(page) {
  await page.getByTestId('dashboard-arrange-toggle').click({ timeout: TIMEOUT_MS })
  await page.getByTestId('dashboard-catalog').waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  await page.getByTestId('dashboard-reset-trigger').click({ timeout: TIMEOUT_MS })
  const resetDialog = page.getByRole('dialog')
  await resetDialog.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  await resetDialog.getByRole('button', { name: 'Reset to default' }).click({ timeout: TIMEOUT_MS })
  await resetDialog.waitFor({ state: 'hidden', timeout: TIMEOUT_MS })
  for (const expected of DEFAULT_HOME_LAYOUT.tiles) await waitForTileAtCells(page, expected)
  await page.getByTestId('dashboard-arrange-toggle').click({ timeout: TIMEOUT_MS })
  await page.getByTestId('dashboard-catalog').waitFor({ state: 'hidden', timeout: TIMEOUT_MS })
}

/** Everything the three steps compare, read in one paint. */
async function measure(page) {
  return page.evaluate(() => {
    const rect = (el) => {
      const r = el.getBoundingClientRect()
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, height: r.height }
    }
    const byId = (id) => document.querySelector(`[data-testid="${id}"]`)
    const hero = byId('home-hero')
    const scroller = hero?.parentElement
    const playtime = byId('dashboard-tile-playtime')
    const config = byId('dashboard-tile-configProfiles')
    const grid = byId('home-dashboard')
    const content = hero?.querySelector('.home-hero-content')
    if (!hero || !scroller || !playtime || !config || !grid || !content) return null
    const clipped = (tile) =>
      [tile, ...tile.querySelectorAll('*')]
        .filter((el) => getComputedStyle(el).overflowY !== 'visible')
        .filter((el) => el.scrollHeight > el.clientHeight + 1)
        .map((el) => el.getAttribute('data-testid') ?? el.tagName.toLowerCase())
    return {
      scroller: {
        scrollTop: scroller.scrollTop,
        scrollHeight: scroller.scrollHeight,
        clientHeight: scroller.clientHeight,
        bottom: scroller.getBoundingClientRect().bottom,
      },
      heroBottom: hero.getBoundingClientRect().bottom,
      heroContentLeft: content.getBoundingClientRect().left,
      gridRight: grid.getBoundingClientRect().right,
      playtime: rect(playtime),
      configProfiles: rect(config),
      overflowing: { playtime: clipped(playtime), configProfiles: clipped(config) },
    }
  })
}

export default async function homeFirstView({ page, app, shot, step }) {
  await resize(app, { width: 1280, height: 800 })
  await page.getByTestId('nav-home').click({ timeout: TIMEOUT_MS })
  await page.getByTestId('home-dashboard').waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  await resetToDefaultLayout(page)
  await page
    .getByTestId('dashboard-tile-frame-filled')
    .nth(1)
    .waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  await shot('first-view')

  const m = await measure(page)
  if (!m) throw new Error('could not measure the home hero, scroller, grid and both default tiles')

  step('both default tiles are fully visible at 1280x800 without scrolling')
  const { scroller } = m
  if (scroller.scrollTop !== 0 || scroller.scrollHeight > scroller.clientHeight + EPSILON_PX) {
    throw new Error(
      `the home scroller scrolls: scrollTop=${scroller.scrollTop} ` +
        `scrollHeight=${scroller.scrollHeight} clientHeight=${scroller.clientHeight}`,
    )
  }
  for (const id of ['playtime', 'configProfiles']) {
    const tile = m[id]
    if (tile.bottom > scroller.bottom + EPSILON_PX || tile.top < m.heroBottom - EPSILON_PX) {
      throw new Error(
        `${id} is not inside the first view: top=${tile.top} bottom=${tile.bottom} ` +
          `heroBottom=${m.heroBottom} scrollerBottom=${scroller.bottom}`,
      )
    }
  }

  step("the default tiles fill the row from the hero's left edge")
  if (Math.abs(m.playtime.left - m.heroContentLeft) > EPSILON_PX) {
    throw new Error(
      `playtime's left (${m.playtime.left}) is not the hero content's left (${m.heroContentLeft})`,
    )
  }
  if (Math.abs(m.configProfiles.right - m.gridRight) > EPSILON_PX) {
    throw new Error(
      `configProfiles' right (${m.configProfiles.right}) is not the grid's right (${m.gridRight})`,
    )
  }
  if (
    Math.abs(m.playtime.top - m.configProfiles.top) > EPSILON_PX ||
    Math.abs(m.playtime.height - m.configProfiles.height) > EPSILON_PX
  ) {
    throw new Error(
      `the tiles differ in top/height: playtime ${m.playtime.top}/${m.playtime.height}, ` +
        `configProfiles ${m.configProfiles.top}/${m.configProfiles.height}`,
    )
  }

  step('no tile content overflows its box')
  for (const id of ['playtime', 'configProfiles']) {
    if (m.overflowing[id].length > 0) {
      throw new Error(`${id} has scrolling content: ${m.overflowing[id].join(', ')}`)
    }
  }
}
