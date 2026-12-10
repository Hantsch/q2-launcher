// Story 361: e2e proof that every way of pausing a playing demo also silences it, and that resuming
// does not. The "engine" is the fixture's stub (`scripts/lib/stub-engine.cjs`): a real child process
// that keeps a simulated demo clock, toggles it on `pause`, reports it as `P $cl_paused` and records
// every command it ran in `Q2L_UI_ENGINE_COMMAND_LOG`. A pause that lands on "paused" must leave
// exactly `pause`, `stopsound` in that log; a resume leaves `pause` alone, and the expecter's settle
// window (longer than two position pushes) is what proves no `stopsound` follows it.
//
// The stub's keys file stands in for the engine window's pause key: it logs its own `pause`, so the
// launcher can only follow it by reading `$cl_paused`, and the `stopsound` is that readback's doing.
//
// Selectors: `replays-timeline-{toggle,position,cinema,add-comment}`, `replays-timeline-comment-{field,cancel}`
// (`DemoTimeline.tsx`, `TimelineComments.tsx`), `cinema-{root,seek,toggle}` (`CinemaOverlay.tsx`).
import { writeFileSync } from 'node:fs'
import {
  REPLAYS_PLAY_CTF_DEMO,
  REPLAYS_TIMELINE_VARIANT,
  replaysStageFollowEngineFiles,
  writeReplaysTimelineFixture,
} from '../lib/fixture.mjs'
import { makeFail, pollUntil } from '../lib/flow-common.mjs'
import { waitForWindow } from '../lib/harness.mjs'
import {
  commands,
  makeEngineCommandsExpecter,
  openDemos,
  openFolder,
  positionS,
  waitForToggleFace,
} from '../lib/replays-copy-in.mjs'

export const variant = REPLAYS_TIMELINE_VARIANT

const files = replaysStageFollowEngineFiles()

export async function setup() {
  writeReplaysTimelineFixture()
  return {
    env: {
      Q2L_UI_ENGINE_COMMAND_LOG: files.commandLog,
      Q2L_UI_ENGINE_QUIT_FILE: files.quitFile,
      Q2L_UI_ENGINE_KEYS_FILE: files.keysFile,
      Q2L_UI_ENGINE_WINDOW_LOG: files.windowLog,
      Q2L_UI_CINEMA_DISPLAY: 'primary',
    },
  }
}

const fail = makeFail('replays-pause-silent')
const expectCommands = makeEngineCommandsExpecter(files.commandLog, fail)

export default async function replaysPauseSilent({ page, app, log, step, shot }) {
  const toggle = page.getByTestId('replays-timeline-toggle')
  let n = 0

  /** The engine ran `pause` and then exactly one `stopsound`, and nothing after it. */
  async function expectPausedSilenced(label) {
    const ran = await expectCommands((n += 2), label)
    if (ran.at(-2) !== 'pause' || ran.at(-1) !== 'stopsound')
      fail(
        `${label}: engine ended with ${JSON.stringify(ran.slice(-2))}, expected pause, stopsound`,
      )
  }

  /** The engine ran `pause` and nothing after it - above all no `stopsound`. */
  async function expectResumed(label) {
    const ran = await expectCommands((n += 1), label)
    if (ran.at(-1) !== 'pause') fail(`${label}: engine ended with ${JSON.stringify(ran.at(-1))}`)
  }

  const waitForClockBeyond = (read, atLeast, label) =>
    pollUntil(
      async () => (await read()) >= atLeast,
      async () => `the demo clock to move on after ${label} (it reads ${await read()})`,
    )

  step('a demo plays')
  await openDemos(page)
  await openFolder(page, 'ctf')
  await page
    .getByTestId('replays-demo-row')
    .filter({ hasText: REPLAYS_PLAY_CTF_DEMO })
    .first()
    .click()
  const play = page.locator('[data-testid="actionbar-play"][data-action="view"]')
  await play.waitFor({ state: 'visible' })
  await play.click()
  await page.getByTestId('replays-timeline').waitFor({ state: 'visible' })
  await waitForClockBeyond(() => positionS(page), 2, 'the demo started')
  await waitForToggleFace(toggle, 'Pause')

  step('the timeline pause silences, the resume does not')
  await toggle.click()
  await expectPausedSilenced('timeline pause')
  await waitForToggleFace(toggle, 'Play')
  const frozenS = await positionS(page)
  await shot('pause-silent-timeline-paused')
  await toggle.click()
  await expectResumed('timeline resume')
  await waitForToggleFace(toggle, 'Pause')
  await waitForClockBeyond(() => positionS(page), frozenS + 1, 'the timeline resume')

  step('a pause from the engine window silences, the next one resumes without a sound command')
  writeFileSync(files.keysFile, '!pause\n')
  await expectPausedSilenced('pause from the engine window')
  await waitForToggleFace(toggle, 'Play')
  const frozenByKeyS = await positionS(page)
  writeFileSync(files.keysFile, '!pause\n')
  await expectResumed('resume from the engine window')
  await waitForToggleFace(toggle, 'Pause')
  await waitForClockBeyond(
    () => positionS(page),
    frozenByKeyS + 1,
    'the resume from the engine window',
  )

  step('the cinema overlay pause silences, the resume does not')
  await page.getByTestId('replays-timeline-cinema').click()
  const overlay = await waitForWindow(app, 'cinema.html', log)
  const seekBar = overlay.getByTestId('cinema-seek')
  await seekBar.waitFor({ state: 'visible' })
  await pollUntil(
    async () => (await seekBar.getAttribute('aria-valuemax')) === '41',
    'the overlay to learn the demo length',
  )
  // Entering cinema may log commands of its own; only what the pause adds is under test.
  n = commands(files.commandLog).length
  const overlayToggle = overlay.getByTestId('cinema-toggle')
  const overlayMs = async () => Number(await seekBar.getAttribute('data-position-ms'))
  await overlay.mouse.move(60, 60)
  await overlayToggle.click()
  await expectPausedSilenced('cinema pause')
  await waitForToggleFace(overlayToggle, 'Play')
  const frozenMs = await overlayMs()
  await shot('pause-silent-cinema-paused')
  await overlay.mouse.move(70, 70)
  await overlayToggle.click()
  await expectResumed('cinema resume')
  await waitForToggleFace(overlayToggle, 'Pause')
  await waitForClockBeyond(overlayMs, frozenMs + 1_000, 'the cinema resume')

  step('leaving cinema')
  // The window closes under the key press; the closing is what is asserted below.
  await overlay.keyboard.press('Escape').catch(() => {})
  await pollUntil(
    () => !app.windows().some((w) => w.url().includes('cinema.html')),
    'Esc to close the cinema overlay',
  )
  await pollUntil(
    async () =>
      (await page.getByTestId('replays-timeline-cinema').getAttribute('data-mode')) === 'preview',
    'the timeline to leave cinema mode',
  )

  step('Add comment pauses and silences; cancelling the field leaves the demo paused until resumed')
  n = commands(files.commandLog).length
  await page.getByTestId('replays-timeline-add-comment').click()
  await expectPausedSilenced('Add comment')
  await page.getByTestId('replays-timeline-comment-field').waitFor({ state: 'visible' })
  await shot('pause-silent-comment-field')
  await page.getByTestId('replays-timeline-comment-cancel').click()
  await page.getByTestId('replays-timeline-comment-field').waitFor({ state: 'detached' })
  await waitForToggleFace(toggle, 'Play')
  const frozenByCommentS = await positionS(page)
  await toggle.click()
  await expectResumed('resume after Add comment')
  await waitForToggleFace(toggle, 'Pause')
  await waitForClockBeyond(
    () => positionS(page),
    frozenByCommentS + 1,
    'the resume after Add comment',
  )
  if (log.pageErrors.length > 0) fail(`page errors: ${JSON.stringify(log.pageErrors)}`)

  step('the game exits')
  writeFileSync(files.quitFile, '')
  await page.getByTestId('replays-timeline').waitFor({ state: 'detached' })
}
