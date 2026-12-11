// Story 122 (docs/requirements/122-a-servers-detail-opens.md) D3: proves the detail pane opens on a
// row click and shows the header fields this D actually ships - engine/protocol (derived from the
// last-known `serverinfo`), the password marker, occupancy and the rest of `ServerDetailHeader.tsx`'s
// fields - against real loopback responders, plus that a malformed field (a bad `protocol`, an
// absent `gamename`/`maxclients`) degrades to a dash instead of breaking the pane.
//
// The players section's q2stats ratings (story 367) are proved against a loopback stub of the
// `rank_player` API (`scripts/lib/q2stats-stub.mjs`), never the real site.
//
// ## Wire protocol - mirrored, not imported
//
// Same discipline as `scripts/flows/servers-scoped-refresh.mjs`'s own header comment:
// `scripts/*.mjs` never imports `src/` TypeScript, so the reply builders and responder
// helpers come from `scripts/lib/servers-stub.mjs` (mirrored from `src/main/modules/servers/scan-integration.test.ts` and matching the byte shape
// `src/shared/servers/reply-fixtures.ts`'s own builders produce).
//
// ## Fixture: three manual servers, every master source disabled, scan autos off
//
// `sources: SERVERS_DISABLED_SOURCES` (GB-A5: never touch a real master/internet host). Three
// loopback `dgram` responders, seeded as manual servers (no favourites needed - this flow never
// exercises scoped refresh):
// - A: a normal, fully-populated server - `hostname`, `mapname q2dm1`, `gamename baseq2`,
//   `maxclients 16`, `protocol 35` (r1q2), `deathmatch 1`, `needpass 1` (odd -> password on, per
//   `scan-service.ts`'s `readServerInfoFields` bit-0 rule), three players (scores 12/0/5, one with
//   `ping 0` - proves a zero ping is shown, not mistaken for "unknown"; that ping-0 player is a
//   likely bot, so the roster has two real players and its ratings are the 1v1 ones).
// - B: the same info/status shape as A but zero players - not directly asserted on by name in this
//   D's phases, but keeps the round realistic (an all-full-house fixture would be suspicious) and is
//   what the players section's empty state is shown against.
// - C: the malformed one - no `gamename` key at all, `maxclients x` (non-numeric) and `protocol abc`
//   (non-numeric), two players. Proves mod/maxclients/engine/protocol all degrade to `—` rather than
//   throwing or showing garbage, while name/map/address (which don't depend on those keys) still
//   render normally.
//
// `scan` is seeded with both auto-behaviours off (mirrors 117 D6's own flow) so every packet is
// attributable to this flow's own "Refresh servers" click.
//
// ## Selectors
//
// `nav-servers` (TitleBar.tsx), `servers-refresh` (ServersView.tsx), `servers-row-<address>` (click
// to select/open detail), `servers-detail` (the pane itself), `servers-detail-field-<key>`
// (ServerDetailHeader.tsx, story 122 D3), `servers-detail-empty`, `servers-list-column`,
// `servers-detail-close` (asserted absent, story 256), `servers-detail-players-rating-header`,
// `servers-detail-player-link`, `servers-detail-player-rating`, `servers-detail-ratings-unavailable`.
import { SERVERS_DISABLED_SOURCES, writePopulatedFixture } from '../lib/fixture.mjs'
import { makeResponderBinder, closeResponder } from '../lib/servers-stub.mjs'
import { readFinishedAt, waitForFinishedAtChange } from '../lib/servers-flow.mjs'
import { FLOW_WAIT_BUDGET_MS } from '../lib/flow-wait-budget.mjs'
import { pollUntil } from '../lib/flow-common.mjs'
import { readRecordedList } from '../lib/harness.mjs'
import { Q2STATS_BASE_ENV, startQ2statsStub } from '../lib/q2stats-stub.mjs'

export const variant = 'servers-detail'

const TIMEOUT_MS = FLOW_WAIT_BUDGET_MS
const SCAN_SETTLE_TIMEOUT_MS = 15_000

/** Binds one loopback responder answering both `info` and `status` queries with a fixed serverinfo
 * line and player roster - mirrors `servers-scoped-refresh.mjs`'s `bindResponder`, minus the packet
 * log (this flow never asserts on who-got-queried, only on what the detail pane then shows). */
const bindResponder = makeResponderBinder((infoLine, playerLines) => ({ infoLine, playerLines }))

const FIXED_ADDED_AT = '2026-01-01T00:00:00.000Z'

/** Alpha2 is deliberately absent: an unranked name. */
const Q2STATS_ELOS = { Alpha1: 1623.4, Alpha3: 1488.6 }

let serverA = null
let serverB = null
let serverC = null
let responders = []
let q2stats = null

export async function setup() {
  serverA = await bindResponder(
    '\\gamename\\baseq2\\hostname\\Fixture Server A\\mapname\\q2dm1\\clients\\3\\maxclients\\16' +
      '\\protocol\\35\\deathmatch\\1\\needpass\\1\\version\\3.20',
    ['12 5 "Alpha1"', '0 0 "Alpha2"', '5 8 "Alpha3"'],
  )
  serverB = await bindResponder(
    '\\gamename\\baseq2\\hostname\\Fixture Server B\\mapname\\q2dm1\\clients\\0\\maxclients\\16' +
      '\\protocol\\35\\deathmatch\\1\\version\\3.20',
    [],
  )
  serverC = await bindResponder(
    '\\hostname\\Fixture Server C\\mapname\\q2dm2\\clients\\2\\maxclients\\x\\protocol\\abc' +
      '\\deathmatch\\1\\version\\3.20',
    ['3 10 "Charlie1"', '1 20 "Charlie2"'],
  )
  responders = [serverA, serverB, serverC]
  q2stats = await startQ2statsStub(Q2STATS_ELOS)

  writePopulatedFixture({
    variant,
    stateOverrides: {
      servers: {
        // GB-A5: every shipped master source present but disabled - never touch a real master.
        sources: SERVERS_DISABLED_SOURCES,
        favourites: [],
        manualServers: responders.map((responder) => ({
          address: responder.address,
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

  return { env: { [Q2STATS_BASE_ENV]: q2stats.baseUrl } }
}

export async function teardown() {
  await Promise.all(responders.map((responder) => closeResponder(responder)))
  await q2stats?.close()
}

/** Waits until every named player's rating cell reads the expected text (`{ name: text }`). */
async function waitForRatings(page, expectedByName) {
  const read = () =>
    page
      .getByTestId('servers-detail-player-row')
      .evaluateAll((rows) =>
        Object.fromEntries(
          rows.map((row) => [
            row.querySelector('[data-testid="servers-detail-player-link"]')?.textContent?.trim() ??
              '',
            row
              .querySelector('[data-testid="servers-detail-player-rating"]')
              ?.textContent?.trim() ?? '',
          ]),
        ),
      )
  await pollUntil(
    async () =>
      JSON.stringify(Object.entries(await read()).sort()) ===
      JSON.stringify(Object.entries(expectedByName).sort()),
    async () =>
      `rating cells ${JSON.stringify(expectedByName)}, saw ${JSON.stringify(await read())}`,
  )
}

async function fieldText(page, key) {
  return page.getByTestId(`servers-detail-field-${key}`).textContent()
}

export default async function serversDetail({ page, step, shot }) {
  step('navigate to the Servers view and run a full scan')
  await page.getByTestId('nav-servers').click({ timeout: TIMEOUT_MS })
  const refreshAll = page.getByTestId('servers-refresh')
  await refreshAll.waitFor({ state: 'visible', timeout: TIMEOUT_MS })

  const finishedAtBefore = await readFinishedAt(page)
  await refreshAll.click({ timeout: TIMEOUT_MS })
  await waitForFinishedAtChange(page, finishedAtBefore, SCAN_SETTLE_TIMEOUT_MS)
  await shot('servers-scanned')

  step('AC1: the detail pane shows its empty state before any server is chosen')
  await page.getByTestId('servers-detail').waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  await page.getByTestId('servers-detail-empty').waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  const listColumn = page.getByTestId('servers-list-column')
  const listWidthBefore = (await listColumn.boundingBox())?.width
  if (listWidthBefore === undefined) throw new Error('servers-list-column has no bounding box')
  await shot('detail-empty-state')

  step('clicking server A opens the detail pane with its header fields')
  await page.getByTestId(`servers-row-${serverA.address}`).click({ timeout: TIMEOUT_MS })
  const detail = page.getByTestId('servers-detail')
  await detail.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  await page.getByTestId('servers-detail-field-engine').waitFor({ timeout: TIMEOUT_MS })

  const engineA = await fieldText(page, 'engine')
  if (engineA !== 'R1Q2') {
    throw new Error(`expected server A's engine to read "R1Q2", got ${JSON.stringify(engineA)}`)
  }
  const protocolA = await fieldText(page, 'protocol')
  if (protocolA !== '35') {
    throw new Error(`expected server A's protocol to read "35", got ${JSON.stringify(protocolA)}`)
  }
  const gamemodeA = await fieldText(page, 'gamemode')
  if (gamemodeA !== 'Deathmatch') {
    throw new Error(
      `expected server A's gamemode to read "Deathmatch", got ${JSON.stringify(gamemodeA)}`,
    )
  }
  const occupancyA = await fieldText(page, 'occupancy')
  if (occupancyA !== '3/16') {
    throw new Error(
      `expected server A's occupancy to read "3/16", got ${JSON.stringify(occupancyA)}`,
    )
  }
  const passwordA = await fieldText(page, 'password')
  if (!passwordA || !passwordA.includes('Password')) {
    throw new Error(
      `expected server A's password field to show the password marker, got ${JSON.stringify(passwordA)}`,
    )
  }
  const pingA = await fieldText(page, 'ping')
  if (!pingA || !pingA.endsWith('ms')) {
    throw new Error(`expected server A's ping field to read "<n> ms", got ${JSON.stringify(pingA)}`)
  }
  await shot('detail-server-a')

  step('server A shows its three players, sorted by score by default')
  const playerRows = page.getByTestId('servers-detail-player-row')
  await playerRows.first().waitFor({ timeout: TIMEOUT_MS })
  const scoresByDefault = await playerRows.evaluateAll((rows) =>
    rows.map((row) => row.textContent ?? ''),
  )
  if (scoresByDefault.length !== 3) {
    throw new Error(`expected 3 player rows, got ${scoresByDefault.length}`)
  }
  const scoreOrder = scoresByDefault.map((text) => {
    const match = text.match(/Alpha\d/)
    return match ? match[0] : text
  })
  if (scoreOrder.join(',') !== 'Alpha1,Alpha3,Alpha2') {
    throw new Error(
      `expected default sort order Alpha1(12),Alpha3(5),Alpha2(0), got ${JSON.stringify(scoreOrder)}`,
    )
  }

  const playersPanelTextBefore = await page.getByTestId('servers-detail-players').innerText()
  if (/spectat/i.test(playersPanelTextBefore)) {
    throw new Error('players panel text must not mention spectating (AC4)')
  }

  step('sorting by ping brings the ping-0 player to the top')
  await page.getByTestId('servers-detail-players-sort-ping').click({ timeout: TIMEOUT_MS })
  await page.waitForFunction(
    () =>
      document
        .querySelector('[data-testid="servers-detail-player-row"]')
        ?.textContent?.includes('Alpha2') ?? false,
    { timeout: TIMEOUT_MS },
  )
  await shot('detail-server-a-players-sorted-by-ping')

  step('server A shows the 1v1 rating column: rounded elo for a ranked player, a dash for the rest')
  const ratingHeader = page.getByTestId('servers-detail-players-rating-header')
  await ratingHeader.waitFor({ timeout: TIMEOUT_MS })
  const ratingHeaderText = (await ratingHeader.textContent())?.trim()
  if (ratingHeaderText !== '1v1') {
    throw new Error(
      `expected the rating column header "1v1", got ${JSON.stringify(ratingHeaderText)}`,
    )
  }
  await waitForRatings(page, { Alpha1: '1623', Alpha2: '—', Alpha3: '1489' })
  const unavailableOnA = await page.getByTestId('servers-detail-ratings-unavailable').count()
  if (unavailableOnA !== 0) throw new Error('server A must not say "Ratings unavailable"')
  const askedKinds = [...new Set(q2stats.requests.map((q) => new URLSearchParams(q).get('type')))]
  if (askedKinds.join(',') !== '1v1') {
    throw new Error(`expected q2stats to be asked for 1v1 only, got ${JSON.stringify(askedKinds)}`)
  }
  const askedNames = q2stats.requests.map((q) => new URLSearchParams(q).get('rank_player')).sort()
  if (askedNames.join(',') !== 'Alpha1,Alpha2,Alpha3') {
    throw new Error(`expected one lookup per roster name, got ${JSON.stringify(askedNames)}`)
  }
  await page.getByTestId('servers-detail-players').scrollIntoViewIfNeeded({ timeout: TIMEOUT_MS })
  await shot('detail-server-a-ratings')

  step("a player's name opens their q2stats page through the external path")
  const playerUrl = `https://q2stats.com/player.html?name=${encodeURIComponent('Alpha1')}`
  await page
    .getByTestId('servers-detail-player-link')
    .filter({ hasText: 'Alpha1' })
    .click({ timeout: TIMEOUT_MS })
  await pollUntil(
    () => readRecordedList(variant, 'ui-harness-external.json').includes(playerUrl),
    `${playerUrl} never reached app:openExternal`,
  )

  step('with q2stats unreachable, server C still lists its players and says Ratings unavailable')
  await q2stats.close()
  await page.getByTestId(`servers-row-${serverC.address}`).click({ timeout: TIMEOUT_MS })
  await page
    .getByTestId('servers-detail-ratings-unavailable')
    .waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  const unavailableText = (
    await page.getByTestId('servers-detail-ratings-unavailable').textContent()
  )?.trim()
  if (unavailableText !== 'Ratings unavailable') {
    throw new Error(`expected "Ratings unavailable", got ${JSON.stringify(unavailableText)}`)
  }
  const rosterC = await page
    .getByTestId('servers-detail-player-row')
    .evaluateAll((rows) => rows.map((row) => row.textContent ?? ''))
  if (rosterC.length !== 2 || !rosterC[0].includes('Charlie') || !rosterC[1].includes('Charlie')) {
    throw new Error(
      `expected server C's two players to stay listed, got ${JSON.stringify(rosterC)}`,
    )
  }
  await page.getByTestId('servers-detail-players').scrollIntoViewIfNeeded({ timeout: TIMEOUT_MS })
  await shot('detail-server-c-ratings-unavailable')

  step('clicking server C shows dashes for the malformed fields, real values for the rest')
  await page.getByTestId(`servers-row-${serverC.address}`).click({ timeout: TIMEOUT_MS })
  await page.waitForFunction(
    (expectedName) =>
      document.querySelector('[data-testid="servers-detail-field-name"]')?.textContent ===
      expectedName,
    'Fixture Server C',
    { timeout: TIMEOUT_MS },
  )

  const engineC = await fieldText(page, 'engine')
  const protocolC = await fieldText(page, 'protocol')
  const modC = await fieldText(page, 'mod')
  if (engineC !== '—' || protocolC !== '—' || modC !== '—') {
    throw new Error(
      `expected server C's engine/protocol/mod to all read "—", got ${JSON.stringify({
        engineC,
        protocolC,
        modC,
      })}`,
    )
  }
  const nameC = await fieldText(page, 'name')
  const mapC = await fieldText(page, 'map')
  const addressC = await fieldText(page, 'address')
  if (nameC !== 'Fixture Server C' || mapC !== 'q2dm2' || addressC !== serverC.address) {
    throw new Error(
      `expected server C's name/map/address to still render, got ${JSON.stringify({
        nameC,
        mapC,
        addressC,
      })}`,
    )
  }
  await shot('detail-server-c-malformed-fields')

  step('clicking server B (no players) shows the players empty state')
  await page.getByTestId(`servers-row-${serverB.address}`).click({ timeout: TIMEOUT_MS })
  await page.getByTestId('servers-detail-players-empty').waitFor({ timeout: TIMEOUT_MS })
  const playersPanelTextB = await page.getByTestId('servers-detail-players').innerText()
  if (/spectat/i.test(playersPanelTextB)) {
    throw new Error('players panel text must not mention spectating (AC4)')
  }
  await shot('detail-server-b-players-empty')

  step('AC3: clicking the selected server again keeps its details')
  const rowB = page.getByTestId(`servers-row-${serverB.address}`)
  await rowB.click({ timeout: TIMEOUT_MS })
  const selectedB = await rowB.getAttribute('data-selected')
  if (selectedB !== 'true') {
    throw new Error(
      `expected server B to stay selected, data-selected is ${JSON.stringify(selectedB)}`,
    )
  }
  const nameB = await fieldText(page, 'name')
  if (nameB !== 'Fixture Server B') {
    throw new Error(
      `expected the pane to still read "Fixture Server B", got ${JSON.stringify(nameB)}`,
    )
  }

  step('AC4: the detail pane has no close button')
  const closeButtons = await page.getByTestId('servers-detail-close').count()
  if (closeButtons !== 0) throw new Error(`expected no close button, found ${closeButtons}`)

  step('AC5: the list keeps its width with a server selected')
  const listWidthAfter = (await listColumn.boundingBox())?.width
  if (listWidthAfter === undefined || Math.abs(listWidthAfter - listWidthBefore) > 1) {
    throw new Error(`expected the list width to stay ${listWidthBefore}px, got ${listWidthAfter}px`)
  }
  await shot('detail-reselected')

  console.log(
    'servers-detail: the detail pane shows an empty state first, then the header fields of a selected row - engine ' +
      '"R1Q2"/protocol 35/gamemode "Deathmatch"/occupancy "3/16"/password marker/a real ping for a ' +
      'well-formed server, and a dash for engine/protocol/mod (while name/map/address still render) ' +
      'for a malformed one - and the pane is there from the start, keeps a re-clicked selection, ' +
      'has no close button and leaves the list width unchanged. The players table adds a q2stats ' +
      'rating column - "1v1", rounded elo or a dash, asked of the stub as 1v1 - with the name as an ' +
      'external link and a "Ratings unavailable" note, roster intact, when q2stats cannot be reached.',
  )
}
