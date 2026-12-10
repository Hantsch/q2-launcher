// Shell chrome at the 940px minimum: icon-only nav below `xl`, Settings and the window controls
// always inside the window, the wordmark whole and uncovered. (story 331)
import { resize } from '../lib/harness.mjs'

const TIMEOUT_MS = 15_000

/** Geometry of the right-hand controls against the window and the header, read in one evaluate. */
async function readChrome(page) {
  return page.evaluate(() => {
    const header = document.querySelector('header')
    const headerBottom = header.getBoundingClientRect().bottom
    const find = {
      settings: document.querySelector('[data-testid="nav-settings"]'),
      minimize: header.querySelector('button[aria-label="Minimize"]'),
      maximize: header.querySelector('button[aria-label="Maximize"], button[aria-label="Restore"]'),
      close: document.querySelector('[data-testid="titlebar-close"]'),
    }
    const controls = {}
    for (const [name, el] of Object.entries(find)) {
      if (!el) {
        controls[name] = null
        continue
      }
      const r = el.getBoundingClientRect()
      controls[name] = { x: r.x, right: r.x + r.width, bottom: r.y + r.height }
    }
    return {
      innerWidth: window.innerWidth,
      headerBottom,
      scrollWidth: header.scrollWidth,
      clientWidth: header.clientWidth,
      controls,
    }
  })
}

function assertChromeInside(chrome, where) {
  if (chrome.scrollWidth > chrome.clientWidth) {
    throw new Error(`${where}: header overflows (${chrome.scrollWidth} > ${chrome.clientWidth})`)
  }
  for (const [name, c] of Object.entries(chrome.controls)) {
    if (!c) throw new Error(`${where}: ${name} button missing`)
    if (c.x < 0 || c.right > chrome.innerWidth || c.bottom > chrome.headerBottom + 0.5) {
      throw new Error(
        `${where}: ${name} outside the window/header ${JSON.stringify(c)} in ${chrome.innerWidth}px`,
      )
    }
  }
}

async function readNavLabels(page) {
  return page.evaluate(() =>
    Array.from(document.querySelectorAll('header nav [data-testid^="nav-"]')).map((button) => ({
      testId: button.getAttribute('data-testid'),
      label: button.getAttribute('title'),
      labelWidth: button.querySelector('[data-nav-label]')?.getBoundingClientRect().width ?? -1,
    })),
  )
}

export default async function titleBarMinWidth({ page, app, shot, step }) {
  await page.getByTestId('nav-home').waitFor({ state: 'visible', timeout: TIMEOUT_MS })

  step('Settings and the window controls stay inside the window on every screen at 940x620')
  await resize(app, { width: 940, height: 620 })
  const ids = await page.evaluate(() =>
    Array.from(document.querySelectorAll('header [data-testid^="nav-"]'))
      .map((el) => el.getAttribute('data-testid'))
      .filter((id) => !id.endsWith('-badge')),
  )
  if (ids.length < 3) throw new Error(`expected the nav buttons, found ${JSON.stringify(ids)}`)
  for (const id of ids) {
    await page.getByTestId(id).click({ timeout: TIMEOUT_MS })
    assertChromeInside(await readChrome(page), id)
  }
  await shot('940')

  step('nav items show icons only with their names below xl and labels at 1280')
  const compact = await readNavLabels(page)
  for (const item of compact) {
    if (item.labelWidth > 1) throw new Error(`${item.testId}: label still visible at 940`)
    const resolved = await page
      .getByRole('button', { name: item.label, exact: true })
      .evaluateAll((els) => els.map((el) => el.getAttribute('data-testid')))
    if (!resolved.includes(item.testId)) {
      throw new Error(`${item.testId}: role button "${item.label}" resolves to ${resolved}`)
    }
  }

  step('the wordmark is whole and uncovered at 940')
  const wordmark = await page.getByTestId('titlebar-wordmark').evaluate((el) => {
    const r = el.getBoundingClientRect()
    const h = document.querySelector('header').getBoundingClientRect()
    const probes = [
      [r.left + 2, r.top + 2],
      [r.right - 2, r.top + 2],
      [r.left + 2, r.bottom - 2],
      [r.right - 2, r.bottom - 2],
    ]
    return {
      clipped: el.scrollWidth > el.clientWidth,
      inside:
        r.left >= 0 &&
        r.right <= window.innerWidth &&
        r.left >= h.left &&
        r.right <= h.right &&
        r.top >= h.top &&
        r.bottom <= h.bottom,
      covered: probes.filter(([x, y]) => !el.contains(document.elementFromPoint(x, y))).length,
    }
  })
  if (wordmark.clipped) throw new Error('wordmark content is clipped')
  if (!wordmark.inside) throw new Error('wordmark lies outside the header or window')
  if (wordmark.covered) throw new Error(`${wordmark.covered} wordmark corners are covered`)

  step('1024x700 stays icon-only and the bar still fits')
  await resize(app, { width: 1024, height: 700 })
  for (const item of await readNavLabels(page)) {
    if (item.labelWidth > 1) throw new Error(`${item.testId}: label visible at 1024`)
  }
  assertChromeInside(await readChrome(page), '1024px')

  step('labels return and the bar still fits at 1280x800')
  await resize(app, { width: 1280, height: 800 })
  for (const item of await readNavLabels(page)) {
    if (item.labelWidth <= 1) throw new Error(`${item.testId}: label hidden at 1280`)
  }
  assertChromeInside(await readChrome(page), '1280px')
  await shot('1280')
}
