// Story 241: comment a moment of a demo on its timeline. The demo plays in the integrated stage on the
// renderer's fake engine (`__q2lFakeEngine`): assertions read its paused flag and seek calls, the
// strip's position and the demo's `.json` sidecar on disk, not only the UI's own state. The demo starts
// with a legacy sidecar (schemaVersion 1, no comments).
//
// Selectors - read `DemoTimeline.tsx`, `TimelineComments.tsx` and `DemoCommentsList.tsx` before changing:
//   replays-timeline / replays-timeline-{seek,toggle,add-comment,comment-form,comment-time,comment-field,comment-error,comment-mark,comment-bubble,stop}
//   replays-detail-comment-play
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  REPLAYS_INTEGRATED_VARIANT,
  REPLAYS_PLAY_CTF_DEMO,
  writeReplaysIntegratedFixture,
} from '../lib/fixture.mjs'
import { fakeEngineCounters, setFakeDemoLength } from '../lib/fake-engine.mjs'
import {
  commentFieldS,
  expectFrozen,
  openDemos,
  openFolder,
  poll,
  positionS,
  rowFor,
  waitForFrozen,
  waitForScan,
  waitForToggleFace,
} from '../lib/replays-copy-in.mjs'
import { FLOW_WAIT_BUDGET_MS } from '../lib/flow-wait-budget.mjs'

export const variant = REPLAYS_INTEGRATED_VARIANT

const TIMEOUT_MS = FLOW_WAIT_BUDGET_MS
// The row shows the sidecar's name, not the file name.
const DEMO_NAME = 'Comment night'
const LEGACY_SIDECAR = { schemaVersion: 1, name: DEMO_NAME, tags: ['ctf'], rating: 6 }
// Longer than the whole flow: a finished demo disables the paused controls.
const DEMO_LENGTH_MS = 600_000

let sidecarPath = ''

export async function setup() {
  const fixture = writeReplaysIntegratedFixture()
  sidecarPath = join(fixture.installRoot, 'ctf', 'demos', `${REPLAYS_PLAY_CTF_DEMO}.json`)
  writeFileSync(sidecarPath, JSON.stringify(LEGACY_SIDECAR))
  return { env: fixture.env }
}

const fail = (message) => {
  throw new Error(`replays-demo-comments: ${message}`)
}

const readSidecar = () => JSON.parse(readFileSync(sidecarPath, 'utf8'))

const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

export default async function replaysDemoComments({ page, step, shot }) {
  const seekBar = page.getByTestId('replays-timeline-seek')
  const toggle = page.getByTestId('replays-timeline-toggle')
  const addComment = page.getByTestId('replays-timeline-add-comment')
  const field = page.getByTestId('replays-timeline-comment-field')
  const timeField = page.getByTestId('replays-timeline-comment-time')
  const fieldError = page.getByTestId('replays-timeline-comment-error')
  const marks = page.getByTestId('replays-timeline-comment-mark')
  const bubble = page.getByTestId('replays-timeline-comment-bubble')
  const timeline = page.getByTestId('replays-timeline')

  const enginePaused = (paused) =>
    poll(
      `the engine to be ${paused ? 'paused' : 'playing'}`,
      async () => (await page.evaluate(() => globalThis.__q2lFakeEngine?.state.paused)) === +paused,
      TIMEOUT_MS,
    )
  const seekCalls = async () =>
    (await fakeEngineCounters(page)).bridgeCalls.filter((c) => c[0] === 'q2l_seek').length
  const waitForPosition = (predicate, label) =>
    poll(label, async () => predicate(await positionS(page)), TIMEOUT_MS)

  async function playFromActionBar() {
    await rowFor(page, DEMO_NAME).first().click({ timeout: TIMEOUT_MS })
    const play = page.locator('[data-testid="actionbar-play"][data-action="view"]')
    await play.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
    await poll('Play to be enabled', async () => !(await play.isDisabled()), TIMEOUT_MS)
    await play.click({ timeout: TIMEOUT_MS })
    await timeline.waitFor({ state: 'visible', timeout: 15_000 })
  }

  await openDemos(page)
  await openFolder(page, 'ctf')
  await waitForScan(page, { label: 'replays-demo-comments' })
  await setFakeDemoLength(page, DEMO_LENGTH_MS)
  await playFromActionBar()
  await waitForPosition((s) => s >= 3, 'the engine clock reaching 3 s')

  step('Add comment pauses the demo and opens a field at the current position')
  const clickedS = await positionS(page)
  await addComment.click({ timeout: TIMEOUT_MS })
  await enginePaused(true)
  await field.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  const shownS = await commentFieldS(page)
  if (Math.abs(shownS - clickedS) > 1)
    fail(`the field says ${mmss(shownS)}, the strip showed ${mmss(clickedS)} at the click`)
  await expectFrozen(page, await waitForFrozen(page, 'Add comment'), 'Add comment')
  await shot('comment-field-open')

  step('a saved comment is in the sidecar on disk with its time and text')
  await field.fill('flag grab', { timeout: TIMEOUT_MS })
  await field.press('Enter')
  const readSaved = () => {
    const sidecar = readSidecar()
    return Array.isArray(sidecar.comments) && sidecar.comments.length === 1 ? sidecar : null
  }
  await poll('the comment in the sidecar', async () => readSaved() !== null, TIMEOUT_MS)
  const saved = readSaved()
  const [comment] = saved.comments
  if (comment.text !== 'flag grab') fail(`saved text ${JSON.stringify(comment.text)}`)
  if (Math.floor(comment.atMs / 1000) !== shownS)
    fail(`saved at ${comment.atMs} ms, the field said ${mmss(shownS)}`)
  await field.waitFor({ state: 'detached', timeout: TIMEOUT_MS })

  step('adding the first comment keeps every existing sidecar field')
  for (const [key, value] of Object.entries(LEGACY_SIDECAR)) {
    if (key === 'schemaVersion') continue
    if (JSON.stringify(saved[key]) !== JSON.stringify(value))
      fail(`${key} became ${JSON.stringify(saved[key])}, was ${JSON.stringify(value)}`)
  }
  if (typeof saved.schemaVersion !== 'number') fail('the sidecar lost its schemaVersion')

  /** Add comment on a paused demo changes nothing: the field opens at the frozen time (story 358). */
  async function expectCommentOnPausedDemo(pausedS, label) {
    await addComment.click({ timeout: TIMEOUT_MS })
    await field.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
    const openedS = await commentFieldS(page)
    if (Math.abs(openedS - pausedS) > 1)
      fail(`${label}: the field says ${mmss(openedS)}, the demo is paused at ${mmss(pausedS)}`)
    await enginePaused(true)
    await expectFrozen(page, pausedS, label)
    await field.press('Escape')
    await field.waitFor({ state: 'detached', timeout: TIMEOUT_MS })
  }

  step('a demo paused with the timeline button stays paused when a comment starts')
  await waitForToggleFace(toggle, 'Play')
  await toggle.click({ timeout: TIMEOUT_MS })
  await enginePaused(false)
  await waitForToggleFace(toggle, 'Pause')
  const resumedS = await positionS(page)
  await waitForPosition((s) => s > resumedS, 'the resumed demo moving on')
  await toggle.click({ timeout: TIMEOUT_MS })
  await enginePaused(true)
  await waitForToggleFace(toggle, 'Play')
  await expectCommentOnPausedDemo(
    await waitForFrozen(page, 'the timeline pause'),
    'Add comment after a timeline pause',
  )

  step('each comment is a mark on the seek bar and shows its text on hover and focus')
  await marks.first().waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  if ((await marks.count()) !== 1) fail(`${await marks.count()} marks for one comment`)
  const mark = marks.first()
  if (Number(await mark.getAttribute('data-at-ms')) !== comment.atMs)
    fail('the mark is not at the saved comment')
  const durationS = Number(await seekBar.getAttribute('aria-valuemax'))
  const bar = await seekBar.boundingBox()
  const markBox = await mark.boundingBox()
  if (!bar || !markBox) fail('the seek bar or the mark has no box')
  const expectedX = bar.x + (bar.width * comment.atMs) / (durationS * 1000)
  if (Math.abs(markBox.x + markBox.width / 2 - expectedX) > 4)
    fail(`the mark sits at x=${markBox.x + markBox.width / 2}, its time is at x=${expectedX}`)
  if (await bubble.isVisible()) fail('a bubble shows before any hover')
  await mark.hover({ timeout: TIMEOUT_MS })
  await bubble.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  if (!((await bubble.textContent()) ?? '').includes('flag grab'))
    fail('hover bubble lacks the text')
  const strip = await page.getByTestId('replays-timeline').boundingBox()
  const bubbleBox = await bubble.boundingBox()
  if (
    !strip ||
    !bubbleBox ||
    bubbleBox.y < strip.y ||
    bubbleBox.y + bubbleBox.height > strip.y + strip.height
  )
    fail('the bubble leaves the strip')
  await shot('comment-mark-hover')
  await page.mouse.move(bar.x + bar.width / 2, bar.y - 60)
  await bubble.waitFor({ state: 'detached', timeout: TIMEOUT_MS })
  await mark.focus()
  await bubble.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  if (!((await bubble.textContent()) ?? '').includes('flag grab'))
    fail('focus bubble lacks the text')

  step('activating a mark seeks the demo to its time')
  const markS = Math.floor(comment.atMs / 1000)
  // Move away from the comment first, so the seek is visible in the position too.
  let seeks = await seekCalls()
  await page.mouse.click(bar.x + bar.width * 0.9, bar.y + bar.height / 2)
  await waitForPosition((s) => s >= durationS * 0.8, 'seeking away from the comment')
  seeks = await seekCalls()
  await mark.focus()
  await page.keyboard.press('Enter')
  await waitForPosition((s) => Math.abs(s - markS) <= 1, 'the mark seeking by Enter')
  if ((await seekCalls()) !== seeks + 1) fail('Enter on the mark did not seek exactly once')
  seeks = await seekCalls()
  await page.mouse.click(bar.x + bar.width * 0.9, bar.y + bar.height / 2)
  await waitForPosition((s) => s >= durationS * 0.8, 'seeking away again')
  seeks = await seekCalls()
  await mark.click({ timeout: TIMEOUT_MS })
  await waitForPosition((s) => Math.abs(s - markS) <= 1, 'the mark seeking by click')
  // Exactly one more seek: the mark's, and not also the bar's own click seek.
  if ((await seekCalls()) !== seeks + 1) fail('clicking the mark did not seek exactly once')

  step("a new comment's time can be typed")
  const sidecarBefore = readFileSync(sidecarPath, 'utf8')
  await addComment.click({ timeout: TIMEOUT_MS })
  await field.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  await timeField.fill('abc', { timeout: TIMEOUT_MS })
  await field.fill('rush', { timeout: TIMEOUT_MS })
  await field.press('Enter')
  await fieldError.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  if (readFileSync(sidecarPath, 'utf8') !== sidecarBefore)
    fail('a refused time still changed the sidecar')
  await shot('comment-time-refused')
  await timeField.fill('0:05', { timeout: TIMEOUT_MS })
  await field.fill('rush', { timeout: TIMEOUT_MS })
  await field.press('Enter')
  await poll(
    'the typed-time comment in the sidecar',
    async () => readSidecar().comments?.length === 2,
    TIMEOUT_MS,
  )
  const typed = readSidecar()
  if (!typed.comments.some((c) => c.atMs === 5000 && c.text === 'rush'))
    fail(`no comment at 5000 ms with its text in ${JSON.stringify(typed.comments)}`)
  await field.waitFor({ state: 'detached', timeout: TIMEOUT_MS })
  await page
    .locator('[data-testid="replays-timeline-comment-mark"][data-at-ms="5000"]')
    .first()
    .waitFor({ state: 'visible', timeout: TIMEOUT_MS })

  step('Play from here starts the demo and seeks to the comment')
  // The engine instance outlives the session, so a demo left paused would start the next one paused.
  await toggle.click({ timeout: TIMEOUT_MS })
  await enginePaused(false)
  await page.getByTestId('replays-timeline-stop').click({ timeout: TIMEOUT_MS })
  await timeline.waitFor({ state: 'detached', timeout: 10_000 })
  const playHere = page
    .getByTestId('replays-detail-comment')
    .filter({ hasText: comment.text })
    .getByTestId('replays-detail-comment-play')
  await playHere.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  await poll('Play from here to be enabled', async () => !(await playHere.isDisabled()), TIMEOUT_MS)
  await playHere.click({ timeout: TIMEOUT_MS })
  await timeline.waitFor({ state: 'visible', timeout: 15_000 })
  await waitForPosition((s) => s >= markS && s <= markS + 3, 'starting at the comment')
  await shot('play-from-here')
  await page.getByTestId('replays-timeline-stop').click({ timeout: TIMEOUT_MS })
  await timeline.waitFor({ state: 'detached', timeout: 10_000 })
}
