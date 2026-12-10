// Story 143 D4 acceptance flow: proves archive-entry demo rows actually surface on the real UI -
// the zip fixture's two real demo entries (one nested a level deep) show up as rows carrying
// `data-archive-entry="true"` and a "<source> › pack.zip › <entry path>" source line, the parsed
// map name renders for the entry whose header parses, the non-demo entry never becomes a row, and
// a loose fixture file still carries no `data-archive-entry` attribute at all. Mirrors
// `scripts/flows/replays-discovered-list.mjs`'s structure.
//
// Selectors, not guesses - read `src/renderer/src/modules/replays/ReplaysView.tsx` and
// `scripts/lib/fixture.mjs`'s `writeReplaysDemosFixture()`/`REPLAYS_FIXTURE_DEMOS` before changing
// any of these:
//   nav-replays              TitleBar.tsx - primary nav entry, `nav-${module.id}`
//   replays-demo-list        ReplaysView.tsx - the `<ul>` of discovered demos
//   replays-demo-row         ReplaysView.tsx - one `<li>` per demo, `data-archive-entry="true"`
//                             only when the row came from inside a zip
//   replays-demo-name        ReplaysView.tsx - the row's file name text
//   replays-demo-source      ReplaysView.tsx - "<base> › <archive> › <entry>" for an archive row
//   replays-demo-map         ReplaysView.tsx - the parsed map name, only present when known

import {
  REPLAYS_FIXTURE_DEMOS,
  removeReplaysZipPackArchive,
  vendoredExtractorExists,
  writeReplaysZipPackArchive,
} from '../lib/fixture.mjs'
import { openAllDemos, openFolder } from '../lib/replays-copy-in.mjs'
import { FLOW_WAIT_BUDGET_MS } from '../lib/flow-wait-budget.mjs'

const TIMEOUT_MS = FLOW_WAIT_BUDGET_MS

// Regression note (sprint S26 gate): `pack.zip` used to be built unconditionally by
// `scripts/lib/fixture.mjs`'s `writeReplaysDemosFixture()`, straight into the shared `populated`
// fixture's `INSTALL_ONE_ID`/`baseq2/demos` folder - which leaked its two real demo entries into
// every OTHER flow reading that same folder (`replays-discovered-list.mjs`/
// `replays-incremental-scan.mjs`'s "exactly 5 files" assertions). This flow is the only one that
// needs the archive, so it now builds it itself, right before the app launches (`setup()`), and
// removes it again right after (`teardown()`) - the shared fixture stays archive-free at rest, for
// every flow that isn't this one.
export async function setup() {
  writeReplaysZipPackArchive()
  return {}
}

export async function teardown() {
  removeReplaysZipPackArchive()
}

export default async function replaysZipEntries({ page, shot, step }) {
  if (!vendoredExtractorExists()) {
    throw new Error(
      'resources/bin/7za.exe is missing - the fixture only writes pack.zip with the REAL vendored ' +
        'extractor, and this flow will not pretend the archive-entry rows exist without it. Run ' +
        '`npm run fetch:7za` first.',
    )
  }

  step('opening the demos root renders the discovered list')
  await openAllDemos(page)
  await openFolder(page, 'Fixture Favorite Install')

  step('a loose fixture file carries no data-archive-entry attribute')
  const looseName = REPLAYS_FIXTURE_DEMOS.find((demo) => demo.fileName === 'FINAL.DM2').fileName
  const looseRow = page.getByTestId('replays-demo-row').filter({ hasText: looseName })
  const looseArchiveEntry = await looseRow.getAttribute('data-archive-entry')
  if (looseArchiveEntry !== null) {
    throw new Error(
      `replays-zip-entries: loose row ${looseName} must have no data-archive-entry attribute, got "${looseArchiveEntry}"`,
    )
  }

  step('pack.zip opens like a folder; its test.dm2 entry is an archive row')
  await openFolder(page, 'pack.zip')
  const zipRows = page
    .getByTestId('replays-demo-row')
    .filter({ has: page.getByTestId('replays-demo-source').filter({ hasText: 'pack.zip ›' }) })
  const topCount = await zipRows.count()
  if (topCount !== 1) {
    throw new Error(
      `replays-zip-entries: expected 1 entry row at the top of pack.zip, got ${topCount}`,
    )
  }

  step('the test.dm2 archive entry shows its parsed map name')
  const dm2Row = zipRows.filter({
    has: page.getByTestId('replays-demo-name').filter({ hasText: 'test.dm2' }),
  })
  const dm2Map = await dm2Row.getByTestId('replays-demo-map').textContent()
  if (dm2Map !== 'q2rdm2') {
    throw new Error(`replays-zip-entries: test.dm2 map expected "q2rdm2", got "${dm2Map}"`)
  }

  step('the non-demo readme.txt entry never becomes a row')
  const readmeRows = await page
    .getByTestId('replays-demo-name')
    .filter({ hasText: 'readme.txt' })
    .count()
  if (readmeRows !== 0) {
    throw new Error('replays-zip-entries: readme.txt must never appear as a demo row')
  }

  step('the nested entry one folder down is the second pack.zip row')
  await openFolder(page, 'sub')
  const nestedCount = await zipRows.count()
  if (topCount + nestedCount !== 2) {
    throw new Error(
      `replays-zip-entries: expected exactly 2 rows from pack.zip, got ${topCount + nestedCount}`,
    )
  }

  step('both pack.zip rows carry data-archive-entry="true"')
  for (const row of [zipRows.first()]) {
    await row.evaluate((el) => {
      if (el.getAttribute('data-archive-entry') !== 'true') {
        throw new Error('replays-zip-entries: nested row is missing data-archive-entry="true"')
      }
    })
  }
  await page
    .getByTestId('replays-crumb')
    .filter({ hasText: 'pack.zip' })
    .click({ timeout: TIMEOUT_MS })
  await zipRows.first().evaluate((el) => {
    if (el.getAttribute('data-archive-entry') !== 'true') {
      throw new Error('replays-zip-entries: test.dm2 row is missing data-archive-entry="true"')
    }
  })

  await shot('replays-zip-entries')
}
