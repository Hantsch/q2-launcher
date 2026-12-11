// Add comment on a demo the engine itself reports paused sends no command, even while the strip
// still shows "playing" for a resume it has not seen read back (story 358).
//
// The disagreement is made without a clock: with `Q2L_UI_ENGINE_LOG_FLUSH_MS` set and the hold file
// present, the stub's logfile writes nothing, so the launcher's last readback stays "paused" (main
// keeps pushing it) while the engine runs the strip's resume and is then paused again in its own
// window. The strip shows Pause, the readback says paused, and only the stub's command log - which is
// not held - tells what the engine really ran.
//
// Runs on Windows only: on Linux the readbacks arrive as `pos` lines over stdout, which the logfile
// hold does not hold, so the strip and the readback never disagree there.
//
// Selectors: `replays-timeline-{toggle,add-comment,comment-form,comment-field}`.
import { rmSync, writeFileSync } from 'node:fs'
import {
  REPLAYS_PLAY_CTF_DEMO,
  REPLAYS_TIMELINE_VARIANT,
  replaysTimelineEngineFiles,
  writeReplaysTimelineFixture,
} from '../lib/fixture.mjs'
import { makeFail, pollUntil } from '../lib/flow-common.mjs'
import {
  commands,
  commentFieldS,
  expectFrozen,
  expectToggleFace,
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
const FLUSH_MS = 250

const files = replaysTimelineEngineFiles()
const holdFile = `${files.commandLog}.hold`

export async function setup() {
  writeReplaysTimelineFixture()
  rmSync(holdFile, { force: true })
  return {
    env: {
      Q2L_UI_ENGINE_COMMAND_LOG: files.commandLog,
      Q2L_UI_ENGINE_QUIT_FILE: files.quitFile,
      Q2L_UI_ENGINE_KEYS_FILE: files.keysFile,
      Q2L_UI_ENGINE_LOG_FLUSH_MS: String(FLUSH_MS),
      Q2L_UI_ENGINE_LOG_HOLD_FILE: holdFile,
    },
  }
}

const fail = makeFail('replays-comment-pause-stale')

/** Every command the engine ran, without the ` #<n>` stamp `Q2L_UI_ENGINE_LOG_FLUSH_MS` adds. */
const ran = () => commands(files.commandLog).map((line) => line.replace(/ #\d+$/, ''))

const expectCommands = makeEngineCommandsExpecter(files.commandLog, fail)

async function expectRan(expected, label) {
  await expectCommands(expected.length, label)
  if (JSON.stringify(ran()) !== JSON.stringify(expected))
    fail(`${label}: engine ran ${JSON.stringify(ran())}, expected ${JSON.stringify(expected)}`)
}

export default async function replaysCommentPauseStale({ page, step }) {
  if (process.platform !== 'win32') {
    console.log(
      'replays-comment-pause-stale: skipped on Linux - readbacks come over stdout there, which the logfile hold does not hold, ' +
        'so the strip and the readback cannot be made to disagree; the DemoTimeline unit test ' +
        '"add comment on a demo the engine reports paused sends nothing and opens the field at the paused time" covers the same logic on every platform.',
    )
    return
  }

  const timeline = page.getByTestId('replays-timeline')
  const toggle = page.getByTestId('replays-timeline-toggle')
  const addComment = page.getByTestId('replays-timeline-add-comment')
  const field = page.getByTestId('replays-timeline-comment-field')

  step('a demo paused in the engine window reads Play')
  await openDemos(page)
  await openFolder(page, 'ctf')
  await waitForScan(page, { label: 'replays-comment-pause-stale' })
  await rowFor(page, REPLAYS_PLAY_CTF_DEMO).first().click({ timeout: TIMEOUT_MS })
  const play = page.locator('[data-testid="actionbar-play"][data-action="view"]')
  await play.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  await play.click({ timeout: TIMEOUT_MS })
  await timeline.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  await pollUntil(
    async () => (await positionS(page)) >= 3,
    async () => `the engine clock to reach 3 s (it reads ${await positionS(page)} s)`,
  )
  // `!` runs the press ahead of the launcher's control loop; the launcher adds the paused edge's `stopsound`.
  writeFileSync(files.keysFile, '!pause\n')
  await waitForToggleFace(toggle, 'Play')
  await expectRan(['pause', 'stopsound'], 'pause from the engine window')

  step('the engine runs a resume and is paused again while no readback can be read')
  writeFileSync(holdFile, '')
  await toggle.click({ timeout: TIMEOUT_MS })
  await waitForToggleFace(toggle, 'Pause')
  await pollUntil(
    () => ran().length >= 3,
    () => `the engine to run the resume (it ran ${JSON.stringify(ran())})`,
  )
  writeFileSync(files.keysFile, '!pause\n')
  await expectRan(['pause', 'stopsound', 'pause', 'pause'], 'pause from the engine window again')

  step('Add comment on that demo runs no command and opens the field')
  await expectToggleFace(toggle, 'Pause', 'before Add comment')
  const clickedS = await positionS(page)
  await addComment.click({ timeout: TIMEOUT_MS })
  await expectRan(['pause', 'stopsound', 'pause', 'pause'], 'Add comment')
  await field.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  const shownS = await commentFieldS(page)
  if (Math.abs(shownS - clickedS) > 1)
    fail(`the field says ${shownS} s, the strip showed ${clickedS} s at the click`)

  step('the demo stays paused once the readbacks flow again')
  rmSync(holdFile)
  await waitForToggleFace(toggle, 'Play')
  await expectFrozen(page, await waitForFrozen(page, 'the readbacks'), 'after the readbacks')

  step('the game exits')
  writeFileSync(files.quitFile, '')
  await timeline.waitFor({ state: 'detached', timeout: TIMEOUT_MS })
}
