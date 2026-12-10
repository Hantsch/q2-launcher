// Every top-level screen's title line is the kit `PageHeader`: one h1 inside
// `[data-testid="page-header"]`, and on the collection pages the same title / status line /
// actions geometry. Measured from the real layout (rects and computed styles), not from classes.
//
// To cover another screen, add a row to PAGES (`collection: true` for a header with a status line, `frame: true` for Library's column).
import { FLOW_WAIT_BUDGET_MS } from '../lib/flow-wait-budget.mjs'

// Mods shows its installation as the status line, so the fixture needs one.
export const variant = 'populated'

const TIMEOUT_MS = FLOW_WAIT_BUDGET_MS
const TOLERANCE_PX = 1

const PAGES = [
  { name: 'library', frame: true, nav: 'nav-library', collection: true, actions: true },
  { name: 'config-list', frame: true, nav: 'nav-config', collection: true, actions: true },
  { name: 'downloads', frame: true, nav: 'nav-downloads', collection: true, actions: false },
  { name: 'settings', nav: 'nav-settings', collection: false },
  { name: 'mods', nav: 'nav-mods', collection: true, actions: false, installation: true },
  { name: 'demos', nav: 'nav-replays', collection: true, actions: true },
  { name: 'servers', nav: 'nav-servers', collection: true, actions: true },
  { name: 'assets', frame: true, nav: 'nav-assets', collection: true, actions: false },
]

/** One round trip: the header, its h1, status line and actions, all in viewport coordinates. */
function readHeader() {
  const rect = (el) => {
    if (!el) return null
    const r = el.getBoundingClientRect()
    return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }
  }
  const headers = document.querySelectorAll('[data-testid="page-header"]')
  const h1s = document.querySelectorAll('main h1, [data-testid="page-header"] h1')
  const header = headers[0] ?? null
  const h1 = header?.querySelector('h1') ?? null
  const style = h1 ? getComputedStyle(h1) : null
  return {
    headerCount: headers.length,
    h1Count: new Set(h1s).size,
    h1InHeader: Boolean(h1 && h1.closest('[data-testid="page-header"]')),
    header: rect(header),
    pad: header
      ? (({ paddingLeft, paddingRight, paddingBottom }) => ({
          left: parseFloat(paddingLeft),
          right: parseFloat(paddingRight),
          bottom: parseFloat(paddingBottom),
        }))(getComputedStyle(header))
      : { left: 0, right: 0, bottom: 0 },
    h1: rect(h1),
    fontSize: style?.fontSize ?? null,
    lineHeight: style?.lineHeight ?? null,
    status: rect(header?.querySelector('h1 + p')),
    actions: rect(header?.querySelector(':scope > div:last-child:not(:first-child)')),
  }
}

function near(a, b, what, page) {
  if (Math.abs(a - b) > TOLERANCE_PX) {
    throw new Error(`${page}: ${what} differs by ${Math.abs(a - b).toFixed(1)}px (${a} vs ${b})`)
  }
}

export default async function pageHeaderGeometry({ page, shot, step }) {
  const measured = {}

  for (const spec of PAGES) {
    step(`open ${spec.name}`)
    await page.getByTestId(spec.nav).click({ timeout: TIMEOUT_MS })
    await page.locator('[data-testid="page-header"] h1').first().waitFor({
      state: 'visible',
      timeout: TIMEOUT_MS,
    })
    await shot(spec.name)

    const m = await page.evaluate(readHeader)
    measured[spec.name] = m

    if (m.h1Count !== 1) throw new Error(`${spec.name}: expected exactly one h1, got ${m.h1Count}`)
    if (!m.h1InHeader) throw new Error(`${spec.name}: the h1 is not inside the page header`)
    if (!spec.collection) continue

    near(m.h1.left, m.header.left + m.pad.left, 'h1 left vs header content left', spec.name)
    if (!m.status) throw new Error(`${spec.name}: no status line under the h1`)
    near(m.status.left, m.h1.left, 'status line left vs h1 left', spec.name)
    if (spec.actions) {
      if (!m.actions) throw new Error(`${spec.name}: no actions in the header`)
      near(
        m.actions.right,
        m.header.right - m.pad.right,
        'actions right vs header content right',
        spec.name,
      )
      near(
        m.actions.bottom,
        m.header.bottom - m.pad.bottom,
        'actions bottom vs header content bottom',
        spec.name,
      )
    }
  }

  step("the collection pages share Library's column")
  const libraryHeader = measured.library.header
  for (const spec of PAGES.filter((row) => row.frame)) {
    const { header } = measured[spec.name]
    near(header.left, libraryHeader.left, 'page header left vs library', spec.name)
    near(header.right, libraryHeader.right, 'page header right vs library', spec.name)
  }

  step('compare the collection pages')
  const collection = PAGES.filter((spec) => spec.collection).map((spec) => ({
    name: spec.name,
    m: measured[spec.name],
  }))
  const [first, ...rest] = collection
  const gap = (m) => m.status.top - m.h1.bottom
  for (const { name, m } of rest) {
    if (m.fontSize !== first.m.fontSize) {
      throw new Error(`${name}: h1 font-size ${m.fontSize} vs ${first.name} ${first.m.fontSize}`)
    }
    if (m.lineHeight !== first.m.lineHeight) {
      throw new Error(
        `${name}: h1 line-height ${m.lineHeight} vs ${first.name} ${first.m.lineHeight}`,
      )
    }
    near(gap(m), gap(first.m), `status gap vs ${first.name}`, name)
  }
}
