// Comments in the engine-mode cinema overlay (cinema.html): the demo's comment marks sit on the overlay's
// seek bar and seek there, Add comment pauses and opens the field at the shown time, a saved comment lands
// in the sidecar, on the bar and (through the sidecar-changed push) in the launcher's detail list, and the
// Comments popup lists the comments by time and seeks, edits and deletes them. Escape closes the field
// and the popup but never cinema. Keys are dispatched to the overlay page via Playwright: the harness
// overlay is non-focusable.
//
// Selectors - read `CinemaOverlay.tsx`, `TimelineComments.tsx` and `CommentsList.tsx` before changing:
//   cinema-{root,seek,add-comment,comments} / replays-timeline-comment-{mark,field,time,save}
//   replays-detail-comment[data-at-ms] / replays-comment-{text,input,edit,delete} / replays-detail-comment-play
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  REPLAYS_PLAY_CTF_DEMO,
  REPLAYS_TIMELINE_VARIANT,
  replaysStageFollowEngineFiles,
  writeReplaysTimelineFixture,
} from '../lib/fixture.mjs'
import { waitForWindow } from '../lib/harness.mjs'
import { makeFail, pollUntil } from '../lib/flow-common.mjs'
import {
  commands,
  commentFieldS,
  makeSidecarWaiter,
  openDemos,
  openFolder,
  poll,
} from '../lib/replays-copy-in.mjs'
import { FLOW_WAIT_BUDGET_MS } from '../lib/flow-wait-budget.mjs'

export const variant = REPLAYS_TIMELINE_VARIANT

const TIMEOUT_MS = FLOW_WAIT_BUDGET_MS
const SEEDED = { atMs: 8_000, text: 'opening rush' }
const ADDED = 'cinema note'
const EDITED = 'cinema note edited'

const files = replaysStageFollowEngineFiles()
let sidecarPath = ''

export async function setup() {
  const fixture = writeReplaysTimelineFixture()
  sidecarPath = join(fixture.installRoot, 'ctf', 'demos', `${REPLAYS_PLAY_CTF_DEMO}.json`)
  writeFileSync(sidecarPath, JSON.stringify({ schemaVersion: 1, comments: [SEEDED] }))
  return {
    env: {
      Q2L_UI_ENGINE_COMMAND_LOG: files.commandLog,
      Q2L_UI_ENGINE_QUIT_FILE: files.quitFile,
      Q2L_UI_ENGINE_WINDOW_LOG: files.windowLog,
      Q2L_UI_CINEMA_DISPLAY: 'primary',
    },
  }
}

const fail = makeFail('replays-cinema-comments')
const waitForSidecar = makeSidecarWaiter(() => JSON.parse(readFileSync(sidecarPath, 'utf8')), fail)
const texts = (sidecar) => (sidecar.comments ?? []).map((c) => c.text)

/** Runs `act`, then waits until the stub engine ran `expected` after it. */
async function expectAppended(act, expected, label) {
  const before = commands(files.commandLog).length
  await act()
  const fresh = () => commands(files.commandLog).slice(before)
  await pollUntil(
    async () => fresh().includes(expected),
    async () => `${label}: the engine to run "${expected}" (it ran ${JSON.stringify(fresh())})`,
  )
}

/** The `[atMs, text]` rows the popup lists, in their order. */
const popupRows = (dialog) =>
  dialog
    .getByTestId('replays-detail-comment')
    .evaluateAll((items) =>
      items.map((item) => [
        Number(item.getAttribute('data-at-ms')),
        item.querySelector('[data-testid="replays-comment-text"]')?.textContent?.trim(),
      ]),
    )

/**
 * Requires the overlay to have stayed open after a key that must not leave cinema: a leave would
 * have reached main before the cinema key sent after it, whose engine round trip is awaited here.
 */
async function expectStillInCinema(overlay, what) {
  await expectAppended(
    () => overlay.keyboard.press('ArrowRight'),
    'seek +10',
    `Right after ${what}`,
  )
  if (overlay.isClosed()) fail(`${what} closed the cinema overlay`)
}

export default async function replaysCinemaComments({ page, app, log, step, shot }) {
  await openDemos(page)
  await openFolder(page, 'ctf')
  await page
    .getByTestId('replays-demo-row')
    .filter({ hasText: REPLAYS_PLAY_CTF_DEMO })
    .first()
    .click({ timeout: TIMEOUT_MS })
  const play = page.locator('[data-testid="actionbar-play"][data-action="view"]')
  await play.click({ timeout: TIMEOUT_MS })
  await page.getByTestId('replays-timeline').waitFor({ state: 'visible', timeout: 15_000 })
  const input = page.getByTestId('replays-console-input')
  await poll('the playback session to go live', async () => !(await input.isDisabled()))
  await page.getByTestId('replays-timeline-cinema').click({ timeout: TIMEOUT_MS })
  const overlay = await waitForWindow(app, 'cinema.html', log)
  const root = overlay.getByTestId('cinema-root')
  const seekBar = overlay.getByTestId('cinema-seek')
  await seekBar.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  const marks = overlay.getByTestId('replays-timeline-comment-mark')
  const markCount = (n, why) => poll(why, async () => (await marks.count()) === n)

  step('a comment mark on the cinema seek bar seeks there')
  await markCount(1, 'the seeded comment to show as a mark on the cinema seek bar')
  await expectAppended(
    () => marks.first().click({ timeout: TIMEOUT_MS }),
    `seek ${SEEDED.atMs / 1000}`,
    'mark click',
  )

  step('Add comment pauses and opens the field at the shown time')
  const shownMs = Number(await seekBar.getAttribute('data-position-ms'))
  await expectAppended(
    () => overlay.getByTestId('cinema-add-comment').click({ timeout: TIMEOUT_MS }),
    'pause',
    'Add comment',
  )
  const field = overlay.getByTestId('replays-timeline-comment-field')
  await field.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  const fieldS = await commentFieldS(overlay)
  // The pin is taken at the click; one second covers a position push landing between read and click.
  if (Math.abs(fieldS - Math.floor(shownMs / 1000)) > 1)
    fail(`the field is for ${fieldS} s, the bar showed ${shownMs} ms at the click`)
  if (overlay.isClosed()) fail('Add comment closed the cinema overlay')
  await shot('cinema-comment-field')

  step('a saved comment is in the sidecar and on the cinema seek bar')
  await field.fill(ADDED)
  await overlay.getByTestId('replays-timeline-comment-save').click({ timeout: TIMEOUT_MS })
  const saved = await waitForSidecar(
    (s) => texts(s).includes(ADDED),
    'the cinema comment to reach the sidecar',
  )
  const addedAtMs = saved.comments.find((c) => c.text === ADDED).atMs
  if (Math.floor(addedAtMs / 1000) !== fieldS)
    fail(`the comment was saved at ${addedAtMs} ms, the field said ${fieldS} s`)
  await markCount(2, 'the new comment to show as a mark on the cinema seek bar')
  await poll(
    "the launcher window's detail list to show the cinema comment",
    async () =>
      (await page.getByTestId('replays-detail-comment').filter({ hasText: ADDED }).count()) === 1,
  )

  step('Comments opens the list by time')
  await overlay.getByTestId('cinema-comments').click({ timeout: TIMEOUT_MS })
  const dialog = overlay.getByRole('dialog', { name: 'Comments' })
  await dialog.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  const rows = await popupRows(dialog)
  const expected = [
    [SEEDED.atMs, SEEDED.text],
    [addedAtMs, ADDED],
  ].sort((a, b) => a[0] - b[0])
  if (JSON.stringify(rows) !== JSON.stringify(expected))
    fail(`the popup lists ${JSON.stringify(rows)}, expected ${JSON.stringify(expected)}`)
  await shot('cinema-comments-popup')

  step('the popup seeks, edits and deletes, and the marks follow')
  const row = (text) => dialog.getByTestId('replays-detail-comment').filter({ hasText: text })
  await expectAppended(
    () =>
      row(SEEDED.text).getByTestId('replays-detail-comment-play').click({ timeout: TIMEOUT_MS }),
    `seek ${SEEDED.atMs / 1000}`,
    'the popup seek',
  )
  if (overlay.isClosed()) fail('the popup seek closed the cinema overlay')
  await row(ADDED).getByTestId('replays-comment-edit').click({ timeout: TIMEOUT_MS })
  await dialog.getByTestId('replays-comment-input').fill(EDITED)
  await dialog.getByTestId('replays-comment-input').press('Enter')
  await waitForSidecar(
    (s) => texts(s).includes(EDITED) && !texts(s).includes(ADDED),
    'the popup edit to reach the sidecar',
  )
  await poll('the edited mark to carry the new text', async () =>
    ((await marks.last().getAttribute('aria-label')) ?? '').includes(EDITED),
  )
  await row(SEEDED.text).getByTestId('replays-comment-delete').click({ timeout: TIMEOUT_MS })
  await waitForSidecar(
    (s) => JSON.stringify(texts(s)) === JSON.stringify([EDITED]),
    'the popup delete to reach the sidecar',
  )
  await markCount(1, 'the deleted comment to leave the cinema seek bar')

  step('Escape closes the field and the popup, not cinema')
  await dialog.focus()
  await overlay.keyboard.press('Escape')
  await dialog.waitFor({ state: 'detached', timeout: TIMEOUT_MS })
  await expectStillInCinema(overlay, 'Escape in the popup')
  await overlay.getByTestId('cinema-add-comment').click({ timeout: TIMEOUT_MS })
  await field.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  await field.press('Escape')
  await field.waitFor({ state: 'detached', timeout: TIMEOUT_MS })
  await expectStillInCinema(overlay, 'Escape in the comment field')
  const focused = await overlay.evaluate(() => document.activeElement?.getAttribute('data-testid'))
  if (focused !== 'cinema-add-comment') fail(`after Escape the focus is on ${focused}`)
  await root.focus()
  // The window closes under the key press; the closing is what is asserted below.
  await overlay.keyboard.press('Escape').catch(() => {})
  await poll('Escape on the overlay to leave cinema', async () => overlay.isClosed())
  await poll(
    "the launcher window's detail list to show the edited comment only",
    async () => JSON.stringify(await popupRows(page)) === JSON.stringify([[addedAtMs, EDITED]]),
  )
  if (log.pageErrors.length > 0) fail(`page errors: ${JSON.stringify(log.pageErrors)}`)
}
