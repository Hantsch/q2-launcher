// The timeline's +10 s control pipelines: three quick clicks all reach the engine - in click order,
// each exactly once - without queueing behind ACKs. Proved by a count, not a clock: on Windows every
// unacknowledged command is one guard line in `q2l_ctl.cfg`, and the stub (`stub-engine.cjs`, with
// `Q2L_UI_ENGINE_LOG_FLUSH_MS` set) stamps each command-log line ` #<n>` with the guard lines of the
// control-file read that ran it. While `Q2L_UI_ENGINE_LOG_HOLD_FILE` exists the stub's logfile writes
// nothing, so no ACK is readable: a channel that waits for each ACK never has more than one guard line
// in the file, so the third seek's stamp stays 1; a pipelining one shows 3.
//
// Selectors: same as `replays-timeline` (`replays-timeline-{forward,seek,position}`).
import { rmSync, writeFileSync } from 'node:fs'
import {
  REPLAYS_PLAY_CTF_DEMO,
  REPLAYS_TIMELINE_VARIANT,
  replaysTimelineEngineFiles,
  writeReplaysTimelineFixture,
} from '../lib/fixture.mjs'
import { sleep } from '../lib/flow-common.mjs'
import { commands, openDemos, openFolder } from '../lib/replays-copy-in.mjs'
import { FLOW_WAIT_BUDGET_MS } from '../lib/flow-wait-budget.mjs'

export const variant = REPLAYS_TIMELINE_VARIANT

const TIMEOUT_MS = FLOW_WAIT_BUDGET_MS
const FLUSH_MS = 1_500

const files = replaysTimelineEngineFiles()
const holdFile = `${files.commandLog}.hold`

export async function setup() {
  writeReplaysTimelineFixture()
  rmSync(holdFile, { force: true })
  return {
    env: {
      Q2L_UI_ENGINE_COMMAND_LOG: files.commandLog,
      Q2L_UI_ENGINE_QUIT_FILE: files.quitFile,
      Q2L_UI_ENGINE_LOG_FLUSH_MS: String(FLUSH_MS),
      Q2L_UI_ENGINE_LOG_HOLD_FILE: holdFile,
    },
  }
}

/** `{ text, seqs }` per command the engine ran (`seqs`: guard lines in the read that ran it). */
const stampedCommands = () =>
  commands(files.commandLog).map((l) => {
    const m = /^(.*) #(\d+)$/.exec(l)
    if (!m)
      throw new Error(
        `replays-timeline-burst: command-log line has no #<seqs> stamp: ${JSON.stringify(l)}`,
      )
    return { text: m[1], seqs: Number(m[2]) }
  })

/** Polls `done()` until it holds, failing with `describe()` once FLOW_WAIT_BUDGET_MS is spent. */
async function waitForSeqs(done, describe) {
  const deadline = Date.now() + TIMEOUT_MS
  while (!(await done())) {
    if (Date.now() >= deadline) throw new Error(`replays-timeline-burst: ${await describe()}`)
    await sleep(50)
  }
}

export default async function replaysTimelineBurst({ page, step, shot }) {
  const timeline = page.getByTestId('replays-timeline')
  const seekBar = page.getByTestId('replays-timeline-seek')
  const positionS = async () => Number(await seekBar.getAttribute('aria-valuenow'))

  step('a demo plays and the timeline is up')
  await openDemos(page)
  await openFolder(page, 'ctf')
  await page
    .getByTestId('replays-demo-row')
    .filter({ hasText: REPLAYS_PLAY_CTF_DEMO })
    .first()
    .click({ timeout: TIMEOUT_MS })
  const play = page.locator('[data-testid="actionbar-play"][data-action="view"]')
  await play.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  await play.click({ timeout: TIMEOUT_MS })
  await timeline.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  writeFileSync(holdFile, '')
  const before = stampedCommands().length
  const startS = await positionS()

  step('three quick +10 s clicks all run while no ACK can be read')
  const forward = page.getByTestId('replays-timeline-forward')
  for (let i = 0; i < 3; i++) await forward.click({ timeout: TIMEOUT_MS, noWaitAfter: true })
  const seeks = () =>
    stampedCommands()
      .slice(before)
      .filter((c) => c.text === 'seek +10')
  await waitForSeqs(
    () => seeks().length >= 3,
    () => `engine ran ${JSON.stringify(stampedCommands().slice(before))}, expected 3 seek commands`,
  )
  // Linux steers over stdin with no ACK and no control file, so there is no guard line to count.
  if (process.platform === 'win32' && seeks()[2].seqs < 3) {
    throw new Error(
      `replays-timeline-burst: the third seek ran while ${seeks()[2].seqs} command(s) were unacknowledged, expected >= 3 - it ran while three commands were unacknowledged, not serialised behind an ACK`,
    )
  }
  console.log(`replays-timeline-burst: in-flight seqs per seek ${seeks().map((c) => c.seqs)}`)

  step('the position readback shows the jump once the logfile flushes')
  rmSync(holdFile, { force: true })
  await waitForSeqs(
    async () => (await positionS()) >= startS + 25,
    async () => `position stuck at ${await positionS()} s after 3 jumps from ${startS} s`,
  )
  const ran = stampedCommands().slice(before)
  if (ran.length !== 3 || ran.some((c) => c.text !== 'seek +10')) {
    throw new Error(
      `replays-timeline-burst: engine ran ${JSON.stringify(ran)}, expected exactly three 'seek +10' in click order`,
    )
  }
  await shot('timeline-burst-jumped')

  step('the game exits')
  writeFileSync(files.quitFile, '')
  await timeline.waitFor({ state: 'detached', timeout: TIMEOUT_MS })
}
