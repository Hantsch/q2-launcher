// Story 241: a demo inside a zip cannot carry comments. It plays in the integrated stage on the
// renderer's fake engine; the timeline keeps Add comment visible and focusable but refused, and the
// detail's comments section says why - both as visible text. In cinema the Add comment is refused the
// same way and its Comments popup carries the read-only note. An archive entry has no sidecar (main
// answers its read with none and refuses its write), so it never holds a comment to list.
//
// Selectors - read `DemoTimeline.tsx` and `DemoCommentsList.tsx` before changing:
//   replays-timeline / replays-timeline-{add-comment,comment-reason,comment-mark,cinema,stop}
//   replays-detail-comments
//   cinema-{root,add-comment,comment-reason,comments} / replays-detail-comments-readonly
import {
  REPLAYS_INTEGRATED_VARIANT,
  REPLAYS_INTEGRATED_ZIP,
  REPLAYS_INTEGRATED_ZIP_ENTRY,
  vendoredExtractorExists,
  writeReplaysIntegratedPlayFixture,
} from '../lib/fixture.mjs'
import { openDemos, openFolder, rowFor, waitForScan } from '../lib/replays-copy-in.mjs'
import { FLOW_WAIT_BUDGET_MS } from '../lib/flow-wait-budget.mjs'

export const variant = REPLAYS_INTEGRATED_VARIANT

const TIMEOUT_MS = FLOW_WAIT_BUDGET_MS
const REASON = 'Demos inside a zip cannot carry comments'

export async function setup() {
  return { env: writeReplaysIntegratedPlayFixture().env }
}

const fail = (message) => {
  throw new Error(`replays-demo-comments-archive: ${message}`)
}

export default async function replaysDemoCommentsArchive({ page, step, shot }) {
  if (!vendoredExtractorExists()) {
    fail('resources/bin/7za.exe is missing - run `npm run fetch:7za` first')
  }

  step("a zip demo's Add comment is disabled and says why")
  await openDemos(page)
  await openFolder(page, 'baseq2', REPLAYS_INTEGRATED_ZIP)
  await waitForScan(page, { label: 'replays-demo-comments-archive' })
  await rowFor(page, REPLAYS_INTEGRATED_ZIP_ENTRY).first().click({ timeout: TIMEOUT_MS })

  const detail = page.getByTestId('replays-detail-comments')
  await detail.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  if (!((await detail.textContent()) ?? '').includes(REASON))
    fail(
      `the detail comments section lacks "${REASON}": ${JSON.stringify(await detail.textContent())}`,
    )

  const play = page.locator('[data-testid="actionbar-play"][data-action="view"]')
  await play.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  await play.click({ timeout: TIMEOUT_MS })
  await page.getByTestId('replays-timeline').waitFor({ state: 'visible', timeout: 15_000 })

  const add = page.getByTestId('replays-timeline-add-comment')
  await add.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  if ((await add.getAttribute('aria-disabled')) !== 'true') fail('Add comment is not aria-disabled')
  const reason = page.getByTestId('replays-timeline-comment-reason')
  await reason.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  if (!((await reason.textContent()) ?? '').includes(REASON))
    fail(`the timeline reason is ${JSON.stringify(await reason.textContent())}`)
  await add.click({ force: true, timeout: TIMEOUT_MS })
  if ((await page.getByTestId('replays-timeline-comment-field').count()) !== 0)
    fail('clicking the refused Add comment opened a field')
  if ((await page.getByTestId('replays-timeline-comment-mark').count()) !== 0)
    fail('a zip demo shows comment marks')
  await shot('zip-add-comment-disabled')

  step("in cinema a zip demo's Add comment is refused and the popup says it is read-only")
  await page.getByTestId('replays-timeline-cinema').click({ timeout: TIMEOUT_MS })
  const root = page.getByTestId('cinema-root')
  await root.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  // Controls show only while the pointer moves over the stage.
  const box = await root.boundingBox()
  if (box) await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  const cinemaAdd = page.getByTestId('cinema-add-comment')
  await cinemaAdd.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  if ((await cinemaAdd.getAttribute('aria-disabled')) !== 'true')
    fail('the cinema Add comment is not aria-disabled')
  const cinemaReason = page.getByTestId('cinema-comment-reason')
  await cinemaReason.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  if (!((await cinemaReason.textContent()) ?? '').includes(REASON))
    fail(`the cinema reason is ${JSON.stringify(await cinemaReason.textContent())}`)
  await cinemaAdd.click({ force: true, timeout: TIMEOUT_MS })
  if ((await root.getByTestId('replays-timeline-comment-field').count()) !== 0)
    fail('clicking the refused cinema Add comment opened a field')
  await page.getByTestId('cinema-comments').click({ timeout: TIMEOUT_MS })
  const dialog = page.getByRole('dialog', { name: 'Comments' })
  await dialog.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  const readOnly = dialog.getByTestId('replays-detail-comments-readonly')
  if (!((await readOnly.textContent()) ?? '').includes(REASON))
    fail(`the popup's read-only note is ${JSON.stringify(await readOnly.textContent())}`)
  await shot('zip-cinema-comments-read-only')
  await dialog.focus()
  await page.keyboard.press('Escape')
  await dialog.waitFor({ state: 'detached', timeout: TIMEOUT_MS })
  await page.keyboard.press('Escape')
  await root.waitFor({ state: 'detached', timeout: TIMEOUT_MS })

  await page.getByTestId('replays-timeline-stop').click({ timeout: TIMEOUT_MS })
  await page.getByTestId('replays-timeline').waitFor({ state: 'detached', timeout: 10_000 })
}
