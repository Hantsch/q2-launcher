// Story 165 D4: e2e proof that the Demos view's timeline strip steers a playing demo through story
// 164's real playback channel. The "engine" is the fixture's stub (`scripts/lib/stub-engine.cjs`):
// a real child process that speaks the platform's transport (Windows: polled control cfg + seq guard
// + logfile; Linux: stdin/stdout), keeps a simulated demo clock and records every command it
// actually executed in `Q2L_UI_ENGINE_COMMAND_LOG`. Assertions read that log - what the engine ran,
// exactly once - and the strip's own position/duration, never only the UI's local state. The game's
// exit is the stub seeing `Q2L_UI_ENGINE_QUIT_FILE` appear.
//
// The stub's keys file stands in for a pause pressed in the engine window: it reaches the engine
// without the launcher, so the toggle can only follow it by reading the engine's `$cl_paused`.
//
// Selectors: `replays-demo-row`, `actionbar-play[data-action="view"]` (story 159), `replays-timeline`,
// `replays-timeline-{toggle,stop,back,forward,seek,speed,position,duration,seek-reason,state}` (`DemoTimeline.tsx`).
import { writeFileSync } from 'node:fs'
import {
  REPLAYS_PLAY_CTF_DEMO,
  REPLAYS_PLAY_DEMO_MS,
  REPLAYS_TIMELINE_VARIANT,
  replaysTimelineEngineFiles,
  writeReplaysTimelineFixture,
} from '../lib/fixture.mjs'
import { makeFail, sleep } from '../lib/flow-common.mjs'
import {
  expectToggleFace,
  makeEngineCommandsExpecter,
  openDemos,
  openFolder,
  positionS,
  waitForToggleFace,
} from '../lib/replays-copy-in.mjs'
import { FLOW_WAIT_BUDGET_MS } from '../lib/flow-wait-budget.mjs'

export const variant = REPLAYS_TIMELINE_VARIANT

const TIMEOUT_MS = FLOW_WAIT_BUDGET_MS
/** Control cfg poll (~5 frames) + ACK + logfile tail (50 ms) + position push (250 ms), with headroom. */
const ENGINE_TIMEOUT_MS = 5_000

const files = replaysTimelineEngineFiles()

/** Flows never reseed their fixture, so this one writes its own and hands the stub its two files. */
export async function setup() {
  writeReplaysTimelineFixture()
  return {
    env: {
      Q2L_UI_ENGINE_COMMAND_LOG: files.commandLog,
      Q2L_UI_ENGINE_QUIT_FILE: files.quitFile,
      Q2L_UI_ENGINE_KEYS_FILE: files.keysFile,
    },
  }
}

const fail = makeFail('replays-timeline')
const expectCommands = makeEngineCommandsExpecter(files.commandLog, fail)

async function expectLast(count, expected, label) {
  const ran = await expectCommands(count, label)
  const last = ran[ran.length - 1]
  const ok = expected instanceof RegExp ? expected.test(last) : last === expected
  if (!ok)
    throw new Error(
      `replays-timeline: ${label}: engine's last command was ${JSON.stringify(last)}, expected ${expected}`,
    )
  return last
}

/** Waits for the strip's position (whole seconds) to satisfy `predicate`. */
async function waitForPosition(page, predicate, label) {
  const deadline = Date.now() + ENGINE_TIMEOUT_MS
  let seen = await positionS(page)
  while (!predicate(seen)) {
    if (Date.now() >= deadline)
      throw new Error(`replays-timeline: ${label}: position stuck at ${seen} s`)
    await sleep(100)
    seen = await positionS(page)
  }
  return seen
}

/** The focused element's testid, and whether it draws a visible focus outline. */
async function focusState(page) {
  return page.evaluate(() => {
    const el = document.activeElement
    const style = el ? getComputedStyle(el) : null
    return {
      testId: el?.getAttribute('data-testid') ?? null,
      visible: !!style && style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) >= 1,
    }
  })
}

async function expectFocus(page, testId) {
  const state = await focusState(page)
  if (state.testId !== testId)
    throw new Error(`replays-timeline: focus is on ${state.testId}, expected ${testId}`)
  if (!state.visible)
    throw new Error(`replays-timeline: ${testId} has keyboard focus but no visible focus outline`)
}

export default async function replaysTimeline({ page, step, shot }) {
  const timeline = page.getByTestId('replays-timeline')
  const seekBar = page.getByTestId('replays-timeline-seek')
  const speed = page.getByTestId('replays-timeline-speed')
  const toggle = page.getByTestId('replays-timeline-toggle')
  let n = 0

  /** A pause that lands on "paused" is `pause` plus exactly one `stopsound`; a resume is a lone `pause`. */
  async function expectPaused(label) {
    const ran = await expectCommands((n += 2), label)
    if (ran.at(-2) !== 'pause' || ran.at(-1) !== 'stopsound')
      throw new Error(
        `replays-timeline: ${label}: engine ended with ${JSON.stringify(ran.slice(-2))}, expected pause, stopsound`,
      )
  }

  step('the timeline appears while a demo plays and disappears when the game exits')
  await openDemos(page)
  await openFolder(page, 'ctf')
  if (await timeline.isVisible())
    throw new Error('replays-timeline: the strip must not show before a demo plays')
  await page
    .getByTestId('replays-demo-row')
    .filter({ hasText: REPLAYS_PLAY_CTF_DEMO })
    .first()
    .click({ timeout: TIMEOUT_MS })
  const play = page.locator('[data-testid="actionbar-play"][data-action="view"]')
  await play.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  await play.click({ timeout: TIMEOUT_MS })
  await timeline.waitFor({ state: 'visible', timeout: 15_000 })

  step('position advances and duration is shown')
  const durationS = Math.floor(REPLAYS_PLAY_DEMO_MS / 1000)
  if (Number(await seekBar.getAttribute('aria-valuemax')) !== durationS) {
    throw new Error(
      `replays-timeline: seek bar max ${await seekBar.getAttribute('aria-valuemax')}, expected ${durationS}`,
    )
  }
  if ((await seekBar.getAttribute('aria-disabled')) !== 'false')
    throw new Error('replays-timeline: seek bar must be enabled with a known duration')
  if (await page.getByTestId('replays-timeline-seek-reason').isVisible())
    throw new Error('replays-timeline: no seek reason with a known duration')
  const durationText = (await page.getByTestId('replays-timeline-duration').textContent()) ?? ''
  if (!durationText.includes(String(durationS)))
    throw new Error(`replays-timeline: duration shows ${JSON.stringify(durationText)}`)
  const firstPosText = await page.getByTestId('replays-timeline-position').textContent()
  await waitForPosition(page, (s) => s >= 2, 'the engine clock reaching 2 s')
  if ((await page.getByTestId('replays-timeline-position').textContent()) === firstPosText) {
    throw new Error('replays-timeline: the position text never moved')
  }
  await shot('timeline-playing')

  step("play/pause toggles the engine's pause")
  await expectToggleFace(toggle, 'Pause', 'while the demo plays')
  await toggle.click({ timeout: TIMEOUT_MS })
  await expectPaused('first toggle')
  await waitForToggleFace(toggle, 'Play')
  const frozen = await positionS(page)
  await sleep(1_500)
  if ((await positionS(page)) !== frozen)
    throw new Error('replays-timeline: position kept moving while the engine is paused')
  await shot('timeline-paused')
  await toggle.click({ timeout: TIMEOUT_MS })
  await expectLast(++n, 'pause', 'second toggle')
  await waitForToggleFace(toggle, 'Pause')
  await waitForPosition(page, (s) => s >= frozen + 1, 'the clock resuming after the second toggle')

  step('jump back and forward move by 10 s')
  let before = await positionS(page)
  await page.getByTestId('replays-timeline-forward').click({ timeout: TIMEOUT_MS })
  await expectLast(++n, 'seek +10', 'jump forward')
  await waitForPosition(
    page,
    (s) => s >= before + 9 && s <= before + 13,
    `jumping forward from ${before} s`,
  )
  before = await positionS(page)
  await page.getByTestId('replays-timeline-back').click({ timeout: TIMEOUT_MS })
  await expectLast(++n, 'seek -10', 'jump back')
  await waitForPosition(
    page,
    (s) => s <= before - 7 && s >= before - 11,
    `jumping back from ${before} s`,
  )

  step('clicking the bar seeks there')
  const box = await seekBar.boundingBox()
  if (!box) throw new Error('replays-timeline: the seek bar has no box')
  await page.mouse.click(box.x + box.width * 0.25, box.y + box.height / 2)
  const seekCmd = await expectLast(++n, /^seek \d+$/, 'bar click')
  const target = Number(seekCmd.split(' ')[1])
  const expected = durationS * 0.25
  if (Math.abs(target - expected) > 2)
    throw new Error(`replays-timeline: a click at 25% sent ${seekCmd}, expected ~seek ${expected}`)
  await waitForPosition(page, (s) => s >= target && s <= target + 3, `seeking to ${target} s`)

  step('the speed control sets timescale and shows it')
  await speed.selectOption('0.5', { timeout: TIMEOUT_MS })
  await expectLast(++n, 'timescale 0.5', 'speed 0.5')
  if ((await speed.inputValue()) !== '0.5')
    throw new Error('replays-timeline: the speed control does not show 0.5')
  const speedLabel = await speed.evaluate((el) => el.options[el.selectedIndex]?.textContent ?? '')
  if (!speedLabel.includes('0.5'))
    throw new Error(`replays-timeline: speed shows ${JSON.stringify(speedLabel)}`)
  await shot('timeline-half-speed')

  step('every control works from the keyboard with visible focus')
  // Land on the toggle by keyboard (Shift+Tab, Tab) so :focus-visible is the keyboard kind.
  await page.getByTestId('replays-timeline-toggle').focus()
  await page.keyboard.press('Shift+Tab')
  await page.keyboard.press('Tab')
  await expectFocus(page, 'replays-timeline-toggle')
  await page.keyboard.press('Enter')
  await expectPaused('toggle by Enter')
  // Stop sits directly after play/pause; focus only, so the demo keeps playing.
  await page.keyboard.press('Tab')
  await expectFocus(page, 'replays-timeline-stop')
  await page.keyboard.press('Tab')
  await expectFocus(page, 'replays-timeline-back')
  await page.keyboard.press('Enter')
  await expectLast(++n, 'seek -10', 'back by Enter')
  await page.keyboard.press('Tab')
  await expectFocus(page, 'replays-timeline-forward')
  await page.keyboard.press('Space')
  await expectLast(++n, 'seek +10', 'forward by Space')
  await page.keyboard.press('Tab')
  await expectFocus(page, 'replays-timeline-step-back')
  await page.keyboard.press('Tab')
  await expectFocus(page, 'replays-timeline-step-forward')
  await page.keyboard.press('Tab')
  await expectFocus(page, 'replays-timeline-volume-toggle')
  await page.keyboard.press('Tab')
  await expectFocus(page, 'replays-timeline-volume')
  await page.keyboard.press('Tab')
  await expectFocus(page, 'replays-timeline-speed')
  await page.keyboard.press('ArrowDown')
  await expectLast(++n, 'timescale 1', 'speed by ArrowDown')
  // The seek bar spans the strip above the buttons, so it is first in tab order.
  for (let i = 0; i < 9; i++) await page.keyboard.press('Shift+Tab')
  await expectFocus(page, 'replays-timeline-seek')
  await shot('timeline-keyboard-focus')
  await page.keyboard.press('ArrowRight')
  await expectLast(++n, 'seek +10', 'seek bar ArrowRight')
  await page.keyboard.press('ArrowLeft')
  await expectLast(++n, 'seek -10', 'seek bar ArrowLeft')
  await page.keyboard.press('Home')
  await expectLast(++n, 'seek 0', 'seek bar Home')
  await waitForPosition(page, (s) => s === 0, 'Home seeking to the start')
  await page.keyboard.press('Tab')
  await expectFocus(page, 'replays-timeline-toggle')
  await page.keyboard.press('Space')
  await expectLast(++n, 'pause', 'toggle by Space')

  step('a pause from the engine window flips the toggle')
  // `!` runs the press ahead of the launcher's control loop, which starves a queued one on Windows.
  // The stub logs a keys-file pause itself, so each press adds exactly one `pause` and a launcher
  // command on top would make it two.
  await waitForToggleFace(toggle, 'Pause')
  writeFileSync(files.keysFile, '!pause\n')
  await expectPaused('pause from the engine window')
  await waitForToggleFace(toggle, 'Play')
  writeFileSync(files.keysFile, '!pause\n')
  await expectLast(++n, 'pause', 'resume from the engine window')
  await waitForToggleFace(toggle, 'Pause')

  step("seek and speed keep the toggle's face")
  await toggle.click({ timeout: TIMEOUT_MS })
  await expectPaused('pause before the paused seek')
  await waitForToggleFace(toggle, 'Play')
  await page.mouse.click(box.x + box.width * 0.5, box.y + box.height / 2)
  await expectLast(++n, /^seek \d+$/, 'bar click while paused')
  await expectToggleFace(toggle, 'Play', 'after a bar click while paused')
  await speed.selectOption('2', { timeout: TIMEOUT_MS })
  await expectLast(++n, 'timescale 2', 'speed 2 while paused')
  await expectToggleFace(toggle, 'Play', 'after a speed change while paused')
  await toggle.click({ timeout: TIMEOUT_MS })
  await expectLast(++n, 'pause', 'resume before the playing seek')
  await waitForToggleFace(toggle, 'Pause')
  await page.mouse.click(box.x + box.width * 0.25, box.y + box.height / 2)
  await expectLast(++n, /^seek \d+$/, 'bar click while playing')
  await expectToggleFace(toggle, 'Pause', 'after a bar click while playing')
  await speed.selectOption('1', { timeout: TIMEOUT_MS })
  await expectLast(++n, 'timescale 1', 'speed 1 while playing')
  await expectToggleFace(toggle, 'Pause', 'after a speed change while playing')

  step("a finished demo's toggle reads Play")
  await seekBar.focus()
  await page.keyboard.press('End')
  await page
    .getByTestId('replays-timeline-state')
    .filter({ hasText: 'Finished' })
    .waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  await waitForToggleFace(toggle, 'Play')
  if ((await toggle.getAttribute('aria-disabled')) !== 'true')
    throw new Error('replays-timeline: the finished demo toggle must be aria-disabled')
  await shot('timeline-finished')

  step(
    'the timeline appears while a demo plays and disappears when the game exits - the game exits',
  )
  writeFileSync(files.quitFile, '')
  await timeline.waitFor({ state: 'detached', timeout: 10_000 })
  await shot('timeline-gone')
}
