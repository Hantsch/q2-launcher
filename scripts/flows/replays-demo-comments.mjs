// Story 241: comment a moment of a demo on its timeline. A demo plays in the fixture's stub engine
// (`scripts/lib/stub-engine.cjs`), which records every command it actually ran in
// `Q2L_UI_ENGINE_COMMAND_LOG`; assertions read that log and the demo's `.json` sidecar on disk, not
// only the UI's own state. The demo starts with a legacy sidecar (schemaVersion 1, no comments).
//
// Selectors - read `DemoTimeline.tsx`, `TimelineComments.tsx` and `DemoCommentsList.tsx` before changing:
//   replays-timeline / replays-timeline-{seek,toggle,add-comment,comment-form,comment-time,comment-field,comment-error,comment-mark,comment-bubble}
//   replays-detail-comment-play
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  REPLAYS_PLAY_CTF_DEMO,
  REPLAYS_PLAY_DEMO_MS,
  REPLAYS_TIMELINE_VARIANT,
  replaysTimelineEngineFiles,
  writeReplaysTimelineFixture,
} from '../lib/fixture.mjs'
import { sleep } from '../lib/flow-common.mjs'
import {
  commands,
  commentFieldS,
  expectFrozen,
  makeEngineCommandsExpecter,
  openDemos,
  openFolder,
  positionS,
  rowFor,
  waitForFrozen,
  waitForScan,
  waitForToggleFace,
} from '../lib/replays-copy-in.mjs'
import { FLOW_WAIT_BUDGET_MS } from '../lib/flow-wait-budget.mjs'

export const variant = REPLAYS_TIMELINE_VARIANT

const TIMEOUT_MS = FLOW_WAIT_BUDGET_MS
/** Control cfg poll + ACK + logfile tail + position push, with headroom. */
const ENGINE_TIMEOUT_MS = 5_000
// The row shows the sidecar's name, not the file name.
const DEMO_NAME = 'Comment night'
const LEGACY_SIDECAR = { schemaVersion: 1, name: DEMO_NAME, tags: ['ctf'], rating: 6 }

const files = replaysTimelineEngineFiles()
let sidecarPath = ''

export async function setup() {
  const fixture = writeReplaysTimelineFixture()
  sidecarPath = join(fixture.installRoot, 'ctf', 'demos', `${REPLAYS_PLAY_CTF_DEMO}.json`)
  writeFileSync(sidecarPath, JSON.stringify(LEGACY_SIDECAR))
  return {
    env: {
      Q2L_UI_ENGINE_COMMAND_LOG: files.commandLog,
      Q2L_UI_ENGINE_QUIT_FILE: files.quitFile,
      Q2L_UI_ENGINE_KEYS_FILE: files.keysFile,
    },
  }
}

const fail = (message) => {
  throw new Error(`replays-demo-comments: ${message}`)
}

const readSidecar = () => JSON.parse(readFileSync(sidecarPath, 'utf8'))

async function waitFor(what, read, predicate) {
  const deadline = Date.now() + ENGINE_TIMEOUT_MS
  let value = read()
  while (!predicate(value)) {
    if (Date.now() >= deadline)
      fail(`timed out waiting for ${what}; last saw ${JSON.stringify(value)}`)
    await sleep(100)
    value = read()
  }
  return value
}

const expectCommands = makeEngineCommandsExpecter(files.commandLog, fail)

/** Waits until the engine ran exactly `count` commands in all, and returns the last one. */
const lastCommand = async (count, label) => (await expectCommands(count, label)).at(-1)

async function waitForPosition(page, predicate, label) {
  const deadline = Date.now() + ENGINE_TIMEOUT_MS
  let seen = await positionS(page)
  while (!predicate(seen)) {
    if (Date.now() >= deadline) fail(`${label}: position stuck at ${seen} s`)
    await sleep(100)
    seen = await positionS(page)
  }
  return seen
}

const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

async function playFromActionBar(page) {
  await rowFor(page, DEMO_NAME).first().click({ timeout: TIMEOUT_MS })
  const play = page.locator('[data-testid="actionbar-play"][data-action="view"]')
  await play.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  await play.click({ timeout: TIMEOUT_MS })
  await page.getByTestId('replays-timeline').waitFor({ state: 'visible', timeout: 15_000 })
}

async function quitGame(page) {
  writeFileSync(files.quitFile, '')
  await page.getByTestId('replays-timeline').waitFor({ state: 'detached', timeout: 10_000 })
  // The next stub would see the file at once and quit before its first frame.
  if (existsSync(files.quitFile)) rmSync(files.quitFile)
}

export default async function replaysDemoComments({ page, step, shot }) {
  const seekBar = page.getByTestId('replays-timeline-seek')
  const toggle = page.getByTestId('replays-timeline-toggle')
  const addComment = page.getByTestId('replays-timeline-add-comment')
  const field = page.getByTestId('replays-timeline-comment-field')
  const timeField = page.getByTestId('replays-timeline-comment-time')
  const fieldError = page.getByTestId('replays-timeline-comment-error')
  const marks = page.getByTestId('replays-timeline-comment-mark')
  const bubble = page.getByTestId('replays-timeline-comment-bubble')
  const durationS = Math.floor(REPLAYS_PLAY_DEMO_MS / 1000)
  let n = 0

  await openDemos(page)
  await openFolder(page, 'ctf')
  await waitForScan(page, { label: 'replays-demo-comments' })
  await playFromActionBar(page)
  await waitForPosition(page, (s) => s >= 3, 'the engine clock reaching 3 s')

  step('Add comment pauses the demo and opens a field at the current position')
  const clickedS = await positionS(page)
  await addComment.click({ timeout: TIMEOUT_MS })
  n += 2
  await expectCommands(['pause', 'stopsound'], 'Add comment')
  await field.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  const shownS = await commentFieldS(page)
  if (Math.abs(shownS - clickedS) > 1)
    fail(`the field says ${mmss(shownS)}, the strip showed ${mmss(clickedS)} at the click`)
  const frozen = await positionS(page)
  await sleep(1_200)
  if ((await positionS(page)) !== frozen) fail('the demo kept playing after Add comment')
  await shot('comment-field-open')

  step('a saved comment is in the sidecar on disk with its time and text')
  await field.fill('flag grab', { timeout: TIMEOUT_MS })
  await field.press('Enter')
  const saved = await waitFor(
    'the comment in the sidecar',
    readSidecar,
    (sidecar) => Array.isArray(sidecar.comments) && sidecar.comments.length === 1,
  )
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

  /** Add comment on a paused demo sends no command: the field opens at the frozen time (story 358). */
  async function expectCommentOnPausedDemo(pausedS, label) {
    await addComment.click({ timeout: TIMEOUT_MS })
    await field.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
    const shownS = await commentFieldS(page)
    if (Math.abs(shownS - pausedS) > 1)
      fail(`${label}: the field says ${mmss(shownS)}, the demo is paused at ${mmss(pausedS)}`)
    await expectCommands(n, label)
    await expectFrozen(page, pausedS, label)
    await field.press('Escape')
    await field.waitFor({ state: 'detached', timeout: TIMEOUT_MS })
  }

  step('a demo paused with the timeline button stays paused when a comment starts')
  await waitForToggleFace(toggle, 'Play')
  await toggle.click({ timeout: TIMEOUT_MS })
  await expectCommands(++n, 'resume from the timeline')
  await waitForToggleFace(toggle, 'Pause')
  const resumedS = await positionS(page)
  await waitForPosition(page, (s) => s > resumedS, 'the resumed demo moving on')
  await toggle.click({ timeout: TIMEOUT_MS })
  await expectCommands((n += 2), 'pause from the timeline')
  await waitForToggleFace(toggle, 'Play')
  await expectCommentOnPausedDemo(
    await waitForFrozen(page, 'the timeline pause'),
    'Add comment after a timeline pause',
  )

  step('a demo paused in the engine window stays paused when a comment starts')
  await toggle.click({ timeout: TIMEOUT_MS })
  await expectCommands(++n, 'resume before the engine window pause')
  await waitForToggleFace(toggle, 'Pause')
  const playingS = await positionS(page)
  await waitForPosition(page, (s) => s > playingS, 'the resumed demo moving on')
  // `!` runs the press ahead of the launcher's control loop, which starves a queued one on Windows. The
  // stub logs a keys-file pause itself and the launcher adds the `stopsound` of the paused edge.
  writeFileSync(files.keysFile, '!pause\n')
  await expectCommands((n += 2), 'pause from the engine window')
  await waitForToggleFace(toggle, 'Play')
  await expectCommentOnPausedDemo(
    await waitForFrozen(page, 'the engine window pause'),
    'Add comment after an engine window pause',
  )

  step('each comment is a mark on the seek bar and shows its text on hover and focus')
  await marks.first().waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  if ((await marks.count()) !== 1) fail(`${await marks.count()} marks for one comment`)
  const mark = marks.first()
  if (Number(await mark.getAttribute('data-at-ms')) !== comment.atMs)
    fail('the mark is not at the saved comment')
  const bar = await seekBar.boundingBox()
  const markBox = await mark.boundingBox()
  if (!bar || !markBox) fail('the seek bar or the mark has no box')
  const expectedX = bar.x + (bar.width * comment.atMs) / REPLAYS_PLAY_DEMO_MS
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
  await page.mouse.click(bar.x + bar.width * 0.9, bar.y + bar.height / 2)
  const away = await lastCommand(++n, 'bar click away from the comment')
  if (!/^seek \d+$/.test(away)) fail(`the bar click ran ${away}`)
  await waitForPosition(page, (s) => s >= durationS * 0.8, 'seeking away from the comment')
  await mark.focus()
  await page.keyboard.press('Enter')
  if ((await lastCommand(++n, 'mark by Enter')) !== `seek ${markS}`)
    fail(`Enter on the mark did not run seek ${markS}`)
  await waitForPosition(page, (s) => Math.abs(s - markS) <= 1, 'the mark seeking by Enter')
  await mark.click({ timeout: TIMEOUT_MS })
  // Exactly one more command: the mark's seek, and not also the bar's own click seek.
  if ((await lastCommand(++n, 'mark by click')) !== `seek ${markS}`)
    fail(`clicking the mark did not run seek ${markS}`)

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
  const typed = await waitFor(
    'the typed-time comment in the sidecar',
    readSidecar,
    (sidecar) => Array.isArray(sidecar.comments) && sidecar.comments.length === 2,
  )
  if (!typed.comments.some((c) => c.atMs === 5000 && c.text === 'rush'))
    fail(`no comment at 5000 ms with its text in ${JSON.stringify(typed.comments)}`)
  await field.waitFor({ state: 'detached', timeout: TIMEOUT_MS })
  await page
    .locator('[data-testid="replays-timeline-comment-mark"][data-at-ms="5000"]')
    .first()
    .waitFor({ state: 'visible', timeout: TIMEOUT_MS })

  step('Play from here starts the demo and seeks to the comment')
  await quitGame(page)
  const before = commands(files.commandLog).length
  const playHere = page
    .getByTestId('replays-detail-comment')
    .filter({ hasText: comment.text })
    .getByTestId('replays-detail-comment-play')
  await playHere.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  const enabledDeadline = Date.now() + TIMEOUT_MS
  while (await playHere.isDisabled()) {
    if (Date.now() >= enabledDeadline) fail('Play from here stayed disabled after the game exited')
    await sleep(100)
  }
  await playHere.click({ timeout: TIMEOUT_MS })
  await page.getByTestId('replays-timeline').waitFor({ state: 'visible', timeout: 15_000 })
  if ((await lastCommand(before + 1, 'Play from here')) !== `seek ${markS}`)
    fail(`Play from here did not seek to ${markS} s`)
  await waitForPosition(page, (s) => s >= markS && s <= markS + 3, 'starting at the comment')
  await shot('play-from-here')
  await quitGame(page)
}
