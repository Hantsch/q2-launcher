// Story 118 (docs/requirements/118-a-server-row-says-whats-going-on.md) D3: the row-marker e2e
// proof on the real Servers surface - four genuine loopback `dgram` responders (A/B/C/D) plus a
// fifth manual address with no responder at all, proving every marker `ServerRow.tsx` can show
// (password/gamemode/favourite/stale/waiting/pending) actually appears on real scan data, not just
// in the component's own unit tests.
//
// Mirrors `servers-scoped-refresh.mjs`'s `bindResponder`/fixture-seeding/`waitForFinishedAtChange`
// pattern verbatim (copied, not imported - `scripts/*.mjs` never imports another flow file, same
// discipline as that file's own header comment about not importing `src/` TypeScript).
import { createSocket } from 'node:dgram'
import { resize } from '../lib/harness.mjs'
import { SERVERS_DISABLED_SOURCES, writePopulatedFixture } from '../lib/fixture.mjs'
import { makeResponderBinder, closeResponder } from '../lib/servers-stub.mjs'
import { readFinishedAt, waitForFinishedAtChange } from '../lib/servers-flow.mjs'
import { FLOW_WAIT_BUDGET_MS } from '../lib/flow-wait-budget.mjs'

export const variant = 'servers-row-markers'

const TIMEOUT_MS = FLOW_WAIT_BUDGET_MS
const SCAN_SETTLE_TIMEOUT_MS = 15_000

/** Binds one loopback responder. `extraInfoFlags` is appended verbatim to the `info`/`status`
 * serverinfo line (e.g. `\deathmatch\1\ctf\1`) and `needpass` toggles the `\needpass\1` key -
 * both feed `deriveGamemode`/the password marker on the real row. */
const bindResponder = makeResponderBinder(
  (hostname, playerLines, { extraInfoFlags = '', needpass = false } = {}) => ({
    infoLine:
      `\\gamename\\baseq2\\hostname\\${hostname}\\mapname\\q2dm1\\clients\\${playerLines.length}` +
      `\\maxclients\\8\\version\\3.20${needpass ? '\\needpass\\1' : ''}${extraInfoFlags}`,
    playerLines,
    extra: { hostname },
  }),
  { counted: true },
)

const FIXED_ADDED_AT = '2026-01-01T00:00:00.000Z'

let serverA = null
let serverB = null
let serverC = null
let serverD = null
/** The fifth manual address: a real, bound-then-closed loopback port, so it is a syntactically
 * valid, currently-unreachable address rather than a guessed free port that might collide. */
let ghostAddress = null
let ghostSocket = null
let responders = []

export async function setup() {
  serverA = await bindResponder('Fixture Server A (Favourite)', ['5 20 "Alpha1"'], {
    needpass: true,
    extraInfoFlags: '\\deathmatch\\1\\ctf\\1',
  })
  serverB = await bindResponder('Fixture Server B', ['7 15 "Bravo1"', '3 9 "Bravo2"'], {
    extraInfoFlags: '\\deathmatch\\1',
  })
  serverC = await bindResponder('Fixture Server C', [])
  serverD = await bindResponder('Fixture Server D', ['1 1 "Delta1"'], {
    extraInfoFlags: '\\deathmatch\\1',
  })
  responders = [serverA, serverB, serverC, serverD]

  // Bind a socket only to mint a real, currently-free loopback port, then close it immediately -
  // the fifth manual address answers nobody, ever.
  ghostSocket = createSocket('udp4')
  await new Promise((resolve) => ghostSocket.bind(0, '127.0.0.1', resolve))
  const ghostPort = ghostSocket.address().port
  ghostAddress = `127.0.0.1:${ghostPort}`
  await new Promise((resolve) => ghostSocket.close(() => resolve()))

  writePopulatedFixture({
    variant,
    stateOverrides: {
      servers: {
        sources: SERVERS_DISABLED_SOURCES,
        favourites: [{ address: serverA.address, addedAt: FIXED_ADDED_AT }],
        manualServers: [...responders, { address: ghostAddress }].map((entry) => ({
          address: entry.address,
          origin: 'manual',
          addedAt: FIXED_ADDED_AT,
        })),
        history: [],
        scan: {
          concurrency: 4,
          timeoutMs: 500,
          retries: 0,
          minSpacingMs: 0,
          autoScanOnOpen: false,
          autoRefreshEnabled: false,
          autoRefreshIntervalMs: 60_000,
        },
      },
    },
  })

  return {}
}

export async function teardown() {
  await Promise.all(responders.map((responder) => closeResponder(responder)))
}

/** Waits for the element to actually appear (the initial `readScan()` after mount, and each
 * post-round `readScan()` after a `scan.changed` push, are both async) before asserting on it -
 * an instant `.count()` would race a render that just hasn't landed yet. */
async function assertExists(page, testId, label) {
  try {
    await page.getByTestId(testId).first().waitFor({ state: 'attached', timeout: TIMEOUT_MS })
  } catch {
    throw new Error(`expected ${label} (${testId}) to be present`)
  }
}

async function assertAbsent(page, testId, label) {
  const count = await page.getByTestId(testId).count()
  if (count > 0) throw new Error(`expected ${label} (${testId}) to be absent`)
}

/** Row, list-scroller and detail-pane geometry in one evaluate; every rect is a plain object. */
async function readListGeometry(page) {
  return page.evaluate(() => {
    const rect = (el) => {
      if (!el) return null
      const r = el.getBoundingClientRect()
      return { x: r.x, y: r.y, right: r.right, bottom: r.bottom, width: r.width, height: r.height }
    }
    const visible = (testId) => {
      const el = document.querySelector(`[data-testid="${testId}"]`)
      return !!el && el.getClientRects().length > 0
    }
    const rows = [...document.querySelectorAll('[role="button"][data-testid^="servers-row-"]')].map(
      (el) => {
        const address = el.getAttribute('data-testid').slice('servers-row-'.length)
        const nameCell = el.firstElementChild
        const addressSpan = [...el.querySelectorAll('span')].find(
          (span) => span.textContent === address,
        )
        return {
          address,
          row: rect(el),
          name: rect(nameCell),
          addressSpan: rect(addressSpan),
          copy: rect(document.querySelector(`[data-testid="servers-row-copy-${address}"]`)),
          waiting: rect(document.querySelector(`[data-testid="servers-row-waiting-${address}"]`)),
        }
      },
    )
    const scroller = document.querySelector('[data-testid="servers-list-column"] > div:last-child')
    const empty = document.querySelector('[data-testid="servers-detail-empty"]')
    let pane = empty
    while (pane && pane.tabIndex !== 0) pane = pane.parentElement
    return {
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
      rows,
      scroller: scroller && {
        scrollWidth: scroller.scrollWidth,
        clientWidth: scroller.clientWidth,
      },
      empty: rect(empty),
      pane: rect(pane),
      shown: {
        rowLocation: visible('servers-row-location'),
        rowPing: visible('servers-row-ping'),
        sortLocation: visible('servers-sort-location'),
        sortPing: visible('servers-sort-ping'),
        sortMod: visible('servers-sort-mod'),
        sortMap: visible('servers-sort-map'),
      },
    }
  })
}

const intersects = (a, b) => a.x < b.right && b.x < a.right && a.y < b.bottom && b.y < a.bottom

function assertListGeometry(g, where, wide) {
  if (g.rows.length === 0) throw new Error(`${where}: no server rows`)
  for (const r of g.rows) {
    if (r.name.width < 128)
      throw new Error(`${where}: ${r.address} name cell ${r.name.width}px < 128`)
    if (!r.addressSpan || r.addressSpan.width <= 0) {
      throw new Error(`${where}: ${r.address} address has no width`)
    }
    if (r.row.height < 56) throw new Error(`${where}: ${r.address} row ${r.row.height}px < 56`)
    if (r.copy && r.waiting && intersects(r.copy, r.waiting)) {
      throw new Error(`${where}: ${r.address} copy button overlaps the waiting marker`)
    }
  }
  if (g.scroller.scrollWidth > g.scroller.clientWidth) {
    throw new Error(
      `${where}: list scrolls sideways (${g.scroller.scrollWidth} > ${g.scroller.clientWidth})`,
    )
  }
  const { empty, pane } = g
  if (!empty || !pane) throw new Error(`${where}: detail pane or its empty state is missing`)
  if (Math.abs(pane.width - 320) > 1)
    throw new Error(`${where}: detail pane ${pane.width}px, want 320`)
  const inside = (inner, outer) =>
    inner.x >= outer.x - 0.5 && inner.right <= outer.right + 0.5 && inner.y >= outer.y - 0.5
  if (!inside(empty, pane) || empty.right > g.innerWidth || empty.bottom > g.innerHeight) {
    throw new Error(`${where}: detail empty state outside the pane or window`)
  }
  const s = g.shown
  const expectWide = { rowLocation: wide, rowPing: wide, sortLocation: wide, sortPing: wide }
  for (const [key, want] of Object.entries(expectWide)) {
    if (s[key] !== want) throw new Error(`${where}: ${key} visible=${s[key]}, want ${want}`)
  }
  if (!wide && (s.sortMod || s.sortMap)) throw new Error(`${where}: mod/map headers still visible`)
}

export default async function serversRowMarkers({ page, app, step, shot }) {
  step('navigate to the Servers view')
  await page.getByTestId('nav-servers').click({ timeout: TIMEOUT_MS })
  const refreshAll = page.getByTestId('servers-refresh')
  await refreshAll.waitFor({ state: 'visible', timeout: TIMEOUT_MS })

  step('AC4/AC7: before any scan, the ghost address is pending-with-dashes and A shows favourite')
  await assertExists(page, `servers-row-${serverA.address}`, "A's row")
  await assertExists(page, `servers-row-${ghostAddress}`, "the ghost address's row")
  await assertExists(
    page,
    `servers-row-pending-${ghostAddress}`,
    'the pending marker on the ghost row',
  )
  const ghostRowBefore = page.getByTestId(`servers-row-${ghostAddress}`)
  const ghostTextBefore = await ghostRowBefore.textContent()
  if (!ghostTextBefore || !ghostTextBefore.includes('—/—')) {
    throw new Error(
      `expected the ghost row to show dashes before any scan, got "${ghostTextBefore}"`,
    )
  }
  await assertExists(
    page,
    `servers-row-favourite-${serverA.address}`,
    "the favourite marker on A's row",
  )
  await shot('before-scan')

  step('click "Refresh servers" and wait for the round to finish')
  const finishedAtBefore = await readFinishedAt(page)
  await refreshAll.click({ timeout: TIMEOUT_MS })
  await waitForFinishedAtChange(page, finishedAtBefore, SCAN_SETTLE_TIMEOUT_MS)

  step("AC1: B's row shows all five known fields")
  await assertExists(page, `servers-row-${serverB.address}`, "B's row")
  const rowB = page.getByTestId(`servers-row-${serverB.address}`)
  const textB = await rowB.textContent()
  for (const expected of ['Fixture Server B', serverB.address, 'baseq2', '2/8', 'q2dm1', 'ms']) {
    if (!textB || !textB.includes(expected)) {
      throw new Error(`expected B's row to contain "${expected}", got "${textB}"`)
    }
  }

  step('AC2: password marker present on A only')
  await assertExists(page, `servers-row-password-${serverA.address}`, "A's password marker")
  await assertAbsent(page, `servers-row-password-${serverB.address}`, "B's password marker")
  await assertAbsent(page, `servers-row-password-${serverC.address}`, "C's password marker")

  step('AC3: ctf marker on A, deathmatch marker on B')
  const gamemodeA = await page.getByTestId(`servers-row-gamemode-${serverA.address}`).textContent()
  if (gamemodeA !== 'CTF')
    throw new Error(`expected A's gamemode marker to read "CTF", got "${gamemodeA}"`)
  const gamemodeB = await page.getByTestId(`servers-row-gamemode-${serverB.address}`).textContent()
  if (gamemodeB !== 'Deathmatch') {
    throw new Error(`expected B's gamemode marker to read "Deathmatch", got "${gamemodeB}"`)
  }

  step('AC4: favourite marker on A only')
  await assertExists(page, `servers-row-favourite-${serverA.address}`, "A's favourite marker")
  await assertAbsent(page, `servers-row-favourite-${serverB.address}`, "B's favourite marker")
  await assertAbsent(page, `servers-row-favourite-${serverC.address}`, "C's favourite marker")

  step('AC6: waiting marker on A (1 player) only, not B (2 players) or C (0 players)')
  await assertExists(page, `servers-row-waiting-${serverA.address}`, "A's waiting marker")
  await assertAbsent(page, `servers-row-waiting-${serverB.address}`, "B's waiting marker")
  await assertAbsent(page, `servers-row-waiting-${serverC.address}`, "C's waiting marker")
  await shot('after-first-refresh')

  step('every row keeps its name, address and copy button clear at 1280x800 and 940x620')
  for (const [size, wide] of [
    [{ width: 1280, height: 800 }, true],
    [{ width: 940, height: 620 }, false],
  ]) {
    await resize(app, size)
    const where = `${size.width}x${size.height}`
    assertListGeometry(await readListGeometry(page), where, wide)
  }
  await resize(app, { width: 1280, height: 800 })

  step("close D's responder, then refresh again")
  await closeResponder(serverD)
  const finishedAtBeforeSecond = await readFinishedAt(page)
  await refreshAll.click({ timeout: TIMEOUT_MS })
  await waitForFinishedAtChange(page, finishedAtBeforeSecond, SCAN_SETTLE_TIMEOUT_MS)

  step('AC5: D is stale but keeps its last-known hostname/map')
  await assertExists(page, `servers-row-stale-${serverD.address}`, "D's stale marker")
  const rowD = page.getByTestId(`servers-row-${serverD.address}`)
  const textD = await rowD.textContent()
  for (const expected of ['Fixture Server D', 'q2dm1']) {
    if (!textD || !textD.includes(expected)) {
      throw new Error(`expected D's stale row to still contain "${expected}", got "${textD}"`)
    }
  }

  step('the ghost address is stale-with-dashes after a second round with no responder')
  await assertExists(page, `servers-row-stale-${ghostAddress}`, "the ghost row's stale marker")
  const ghostRowAfter = page.getByTestId(`servers-row-${ghostAddress}`)
  const ghostTextAfter = await ghostRowAfter.textContent()
  if (!ghostTextAfter || !ghostTextAfter.includes('—/—')) {
    throw new Error(
      `expected the ghost row to still show dashes after a scan, got "${ghostTextAfter}"`,
    )
  }
  await shot('after-second-refresh')

  console.log(
    'servers-row-markers: pending/favourite show before any scan (AC4/AC7), a full refresh ' +
      'populated every field and every marker (AC1-AC3, AC6), and a responder going away flips ' +
      'its row to stale while keeping its last-known values (AC5)',
  )
}
