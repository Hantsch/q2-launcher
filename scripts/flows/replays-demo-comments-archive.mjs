// Story 241: a demo inside a zip cannot carry comments. It plays in the fixture's stub engine; the
// timeline keeps Add comment visible and focusable but refused, and the detail's comments section
// says why - both as visible text. In cinema the overlay's Add comment is refused the same way and its
// Comments popup carries the read-only note. An archive entry has no sidecar (main answers its read
// with none and refuses its write), so it never holds a comment to list.
//
// Selectors - read `DemoTimeline.tsx` and `DemoCommentsList.tsx` before changing:
//   replays-timeline / replays-timeline-{add-comment,comment-reason,comment-mark}
//   replays-detail-comments
//   cinema-{root,add-comment,comment-reason,comments} / replays-detail-comments-readonly
import { existsSync, rmSync, writeFileSync } from 'node:fs'
import {
  REPLAYS_COMMENTS_ZIP,
  REPLAYS_COMMENTS_ZIP_ENTRY,
  REPLAYS_TIMELINE_VARIANT,
  replaysStageFollowEngineFiles,
  vendoredExtractorExists,
  writeReplaysCommentsArchiveFixture,
} from '../lib/fixture.mjs'
import { waitForWindow } from '../lib/harness.mjs'
import { openDemos, openFolder, poll, rowFor, waitForScan } from '../lib/replays-copy-in.mjs'
import { FLOW_WAIT_BUDGET_MS } from '../lib/flow-wait-budget.mjs'

export const variant = REPLAYS_TIMELINE_VARIANT

const TIMEOUT_MS = FLOW_WAIT_BUDGET_MS
const REASON = 'Demos inside a zip cannot carry comments'

const files = replaysStageFollowEngineFiles()

export async function setup() {
  writeReplaysCommentsArchiveFixture()
  return {
    env: {
      Q2L_UI_ENGINE_COMMAND_LOG: files.commandLog,
      Q2L_UI_ENGINE_QUIT_FILE: files.quitFile,
      Q2L_UI_ENGINE_WINDOW_LOG: files.windowLog,
      Q2L_UI_CINEMA_DISPLAY: 'primary',
    },
  }
}

const fail = (message) => {
  throw new Error(`replays-demo-comments-archive: ${message}`)
}

export default async function replaysDemoCommentsArchive({ page, app, log, step, shot }) {
  if (!vendoredExtractorExists()) {
    fail('resources/bin/7za.exe is missing - run `npm run fetch:7za` first')
  }

  step("a zip demo's Add comment is disabled and says why")
  await openDemos(page)
  await openFolder(page, 'baseq2', REPLAYS_COMMENTS_ZIP)
  await waitForScan(page, { label: 'replays-demo-comments-archive' })
  await rowFor(page, REPLAYS_COMMENTS_ZIP_ENTRY).first().click({ timeout: TIMEOUT_MS })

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
  const overlay = await waitForWindow(app, 'cinema.html', log)
  const cinemaAdd = overlay.getByTestId('cinema-add-comment')
  await cinemaAdd.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  if ((await cinemaAdd.getAttribute('aria-disabled')) !== 'true')
    fail('the cinema Add comment is not aria-disabled')
  const cinemaReason = overlay.getByTestId('cinema-comment-reason')
  await cinemaReason.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  if (!((await cinemaReason.textContent()) ?? '').includes(REASON))
    fail(`the cinema reason is ${JSON.stringify(await cinemaReason.textContent())}`)
  await cinemaAdd.click({ force: true, timeout: TIMEOUT_MS })
  if ((await overlay.getByTestId('replays-timeline-comment-field').count()) !== 0)
    fail('clicking the refused cinema Add comment opened a field')
  await overlay.getByTestId('cinema-comments').click({ timeout: TIMEOUT_MS })
  const dialog = overlay.getByRole('dialog', { name: 'Comments' })
  await dialog.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  const readOnly = dialog.getByTestId('replays-detail-comments-readonly')
  if (!((await readOnly.textContent()) ?? '').includes(REASON))
    fail(`the popup's read-only note is ${JSON.stringify(await readOnly.textContent())}`)
  await shot('zip-cinema-comments-read-only')
  await dialog.focus()
  await overlay.keyboard.press('Escape')
  await dialog.waitFor({ state: 'detached', timeout: TIMEOUT_MS })
  await overlay.getByTestId('cinema-root').focus()
  // The window closes under the key press.
  await overlay.keyboard.press('Escape').catch(() => {})
  await poll(
    'Escape to close the cinema overlay',
    async () => !app.windows().some((w) => w.url().includes('cinema.html')),
  )

  writeFileSync(files.quitFile, '')
  await page.getByTestId('replays-timeline').waitFor({ state: 'detached', timeout: 10_000 })
  if (existsSync(files.quitFile)) rmSync(files.quitFile)
}
