// Settings cvar rows stay calm: label block, range and number field never overlap, and every
// control sits inside its row, at the default and at the minimum window size. Later steps of this
// flow cover the Controls rows. Needs a clean fixture - run `npm run ui:seed` first.
import { resize } from '../lib/harness.mjs'
import { FLOW_WAIT_BUDGET_MS } from '../lib/flow-wait-budget.mjs'

const TIMEOUT_MS = FLOW_WAIT_BUDGET_MS
const SMALL_VIEWPORT = { width: 940, height: 620 }

function intersects(a, b) {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
}

function inside(inner, outer) {
  return (
    inner.x >= outer.x - 0.5 &&
    inner.y >= outer.y - 0.5 &&
    inner.x + inner.width <= outer.x + outer.width + 0.5 &&
    inner.y + inner.height <= outer.y + outer.height + 0.5
  )
}

/** Rects of every visible cvar row's label block and controls, read from the live DOM. */
async function measureRows(page) {
  return page.evaluate(() => {
    const rect = (el) => {
      const r = el.getBoundingClientRect()
      return { x: r.x, y: r.y, width: r.width, height: r.height }
    }
    const rows = []
    for (const label of document.querySelectorAll('[id][class*="text-ink"]')) {
      const control = document.querySelector(`[aria-labelledby~="${CSS.escape(label.id)}"]`)
      if (!control) continue
      const row = control.closest('div[class*="border-l-2"]')
      if (!row) continue
      const block = label.parentElement.parentElement
      const range = row.querySelector('input[type="range"]')
      const number = range ? range.parentElement.querySelector('input:not([type="range"])') : null
      rows.push({
        name: label.textContent,
        row: rect(row),
        block: rect(block),
        controls: [...row.querySelectorAll('input, select, button[role="switch"]')].map(rect),
        range: range ? rect(range) : null,
        number: number ? rect(number) : null,
        isSensitivity: label.parentElement.textContent.includes('sensitivity'),
      })
    }
    return rows
  })
}

function assertCalm(rows, where) {
  if (rows.length === 0) throw new Error(`${where}: no cvar rows measured`)
  const sensitivity = rows.find((row) => row.isSensitivity && row.range)
  if (!sensitivity) throw new Error(`${where}: sensitivity row with a slider not found`)
  for (const entry of rows) {
    const parts = [entry.block, ...entry.controls]
    for (let i = 0; i < parts.length; i++) {
      for (let j = i + 1; j < parts.length; j++) {
        if (intersects(parts[i], parts[j])) {
          throw new Error(`${where}: "${entry.name}" has overlapping boxes (${i} and ${j})`)
        }
      }
    }
    for (const control of entry.controls) {
      if (!inside(control, entry.row)) {
        throw new Error(`${where}: "${entry.name}" has a control outside its row`)
      }
    }
    if (entry.range && entry.number) {
      if (intersects(entry.range, entry.number) || intersects(entry.range, entry.block)) {
        throw new Error(`${where}: "${entry.name}" range overlaps its number or label`)
      }
    }
  }
}

export default async function configRowsCalm({ page, app, shot, step }) {
  step('open Plain Profile Settings')
  await page.getByTestId('nav-config').click({ timeout: TIMEOUT_MS })
  await page
    .getByTestId('config-profile-row')
    .filter({ hasText: 'Plain Profile' })
    .first()
    .click({ timeout: TIMEOUT_MS })
  await page.getByTestId('config-tab-settings').click({ timeout: TIMEOUT_MS })
  await page
    .locator('input[aria-labelledby]')
    .first()
    .waitFor({ state: 'visible', timeout: TIMEOUT_MS })

  step('cvar rows do not overlap at 1280x800 and 940x620')
  assertCalm(await measureRows(page), '1280x800')
  await shot('rows-1280x800')
  await resize(app, SMALL_VIEWPORT)
  assertCalm(await measureRows(page), '940x620')
  await shot('rows-940x620')

  step('the settings panel is one header, then the filter, then the rows')
  await resize(app, { width: 1280, height: 800 })
  const layout = await page.evaluate(() => {
    const panel = document.querySelector('[data-testid="config-settings-panel"]')
    if (!panel) return null
    const h2 = [...panel.querySelectorAll('h2')].find((el) => el.textContent.trim() === 'Settings')
    const filter = panel.querySelector('input[type="text"]')
    const row = panel.querySelector('input[aria-labelledby]')
    const top = (el) => (el ? el.getBoundingClientRect().top : null)
    return {
      h2: top(h2),
      filter: top(filter),
      row: top(row),
      border: filter ? getComputedStyle(filter.parentElement).borderTopWidth : null,
    }
  })
  if (!layout || layout.h2 === null) throw new Error('settings panel or its "Settings" h2 missing')
  if (!(layout.h2 < layout.filter && layout.filter < layout.row)) {
    throw new Error(`settings panel order wrong: ${JSON.stringify(layout)}`)
  }
  if (parseFloat(layout.border) !== 0) {
    throw new Error(`filter row has a border: ${layout.border}`)
  }
  await shot('settings-panel')

  step('every controls row shows the same action buttons')
  await page.getByTestId('config-tab-controls').click({ timeout: TIMEOUT_MS })
  const multi = page.locator('.ctrl-row', { hasText: 'Multi Bind' }).first()
  await multi.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  const other = page.locator('.ctrl-row').filter({ hasNotText: 'Multi Bind' }).first()
  const buttonNames = (row) =>
    row
      .getByRole('button')
      .evaluateAll((els) =>
        els
          .filter((el) => el.getClientRects().length > 0 && !el.classList.contains('ctrl-slot'))
          .map((el) =>
            (el.getAttribute('aria-label') ?? el.textContent.trim()).replace(/“[^”]*”/, '').trim(),
          ),
      )
  // The fold toggle of a row with extra keys is data-driven, not an action button.
  const actionNames = async (row) =>
    (await buttonNames(row))
      .map((name) => name.replace(/^(Actions for).*/, '$1'))
      .filter((name) => !/^(Show|Hide) \d+ (more|extra)/.test(name))
  const multiNames = await actionNames(multi)
  const otherNames = await actionNames(other)
  if (JSON.stringify(multiNames) !== JSON.stringify(otherNames)) {
    throw new Error(
      `row buttons differ: ${JSON.stringify(multiNames)} vs ${JSON.stringify(otherNames)}`,
    )
  }
  for (const row of [multi, other]) {
    if ((await row.locator('button[class*="danger"]').count()) > 0) {
      throw new Error('a controls row shows a danger button')
    }
  }
  await multi.getByRole('button', { name: /^Actions for/ }).click({ timeout: TIMEOUT_MS })
  await page
    .getByRole('menuitem', { name: 'Remove…' })
    .waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  await shot('controls-row-menu')
  await page.keyboard.press('Escape')
  step('a bound key slot uses the selected tint, not a flame fill')
  const slot = page.locator('.ctrl-slot.is-primary-bound').first()
  await slot.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  const look = await slot.evaluate((el) => {
    const probe = document.createElement('span')
    probe.style.color = 'var(--color-flame-200)'
    document.body.appendChild(probe)
    const expected = getComputedStyle(probe).color
    probe.remove()
    const style = getComputedStyle(el)
    return {
      image: style.backgroundImage,
      bg: style.backgroundColor,
      color: style.color,
      expected,
    }
  })
  if (look.image !== 'none') throw new Error(`bound slot has a background image: ${look.image}`)
  const alpha = /\/\s*([\d.]+)\s*\)|rgba\([^)]*,\s*([\d.]+)\)/.exec(look.bg)
  const bgAlpha = alpha ? Number(alpha[1] ?? alpha[2]) : 1
  if (bgAlpha >= 0.5) throw new Error(`bound slot background is a solid fill: ${look.bg}`)
  if (look.color !== look.expected) {
    throw new Error(`bound slot colour ${look.color} is not flame-200 (${look.expected})`)
  }
  await shot('bound-slot')
}
