// The timeline steers the integrated player: a click seeks, a paused step moves one frame, a comment
// mark jumps to its whole second, and engine mode shows the step disabled with its reason. The
// "engine" is the renderer's fake engine (`__q2lFakeEngine`), whose own demo clock is the reference
// the strip's `data-position-ms` is compared with; every position is read after pausing, so no
// assertion depends on elapsed time. Engine mode runs in the fixture's stub engine.
//
// The toggle names what a click would do, so it reads `Play` while the demo is paused and `Pause`
// while it plays, and a seek or a speed change leaves it as it is. A paused demo is silent: the
// player's audio output is suspended while the engine is paused (also for Add comment) and runs again
// on resume.
//
// A `.dm2` carries one player: the previous and next player buttons stay visible but aria-disabled with
// the picker's reason in text, and `]` sends the engine no `q2l_set_pov`.
//
// Selectors: `replays-timeline-{seek,toggle,speed,step-back,step-forward,step-reason,add-comment,comment-field,comment-mark}`,
// `replays-timeline-pov-{previous,next,reason}`,
// `replays-live-{info,hud,info-reason}`, `replays-playback-mode-<mode>`, `replays-timeline-stop`, `actionbar-play[data-action="view"]`.
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { REPLAYS_INTEGRATED_VARIANT, REPLAYS_PLAY_CTF_DEMO } from '../lib/fixture.mjs'
import { writeReplaysIntegratedPlayFixture } from '../lib/fixture.mjs'
import { fakeEngineCounters, setFakeDemoLength, waitForAudioState } from '../lib/fake-engine.mjs'
import { makeFail, sleep } from '../lib/flow-common.mjs'
import {
  expectToggleFace,
  openDemos,
  openFolder,
  poll,
  selectDemo,
  TIMEOUT_MS,
  waitForToggleFace,
} from '../lib/replays-copy-in.mjs'

export const variant = REPLAYS_INTEGRATED_VARIANT

const COMMENT_AT_MS = 12_345
const STEP_MS = 100
// Longer than the whole flow: the fake engine ends its demo on a wall-clock timer, and a finished demo
// disables the paused step.
const DEMO_LENGTH_MS = 600_000

export async function setup() {
  const fixture = writeReplaysIntegratedPlayFixture()
  writeFileSync(
    join(fixture.installRoot, 'ctf', 'demos', `${REPLAYS_PLAY_CTF_DEMO}.json`),
    JSON.stringify({
      schemaVersion: 1,
      comments: [{ atMs: COMMENT_AT_MS, text: 'flag grab' }],
    }),
  )
  return { env: fixture.env }
}

const fail = makeFail('replays-integrated-timeline')

export default async function replaysIntegratedTimeline({ page, step, shot }) {
  const play = page.locator('[data-testid="actionbar-play"][data-action="view"]')
  const seekBar = page.getByTestId('replays-timeline-seek')
  const timeline = page.getByTestId('replays-timeline')
  const stepForward = page.getByTestId('replays-timeline-step-forward')
  const stepBack = page.getByTestId('replays-timeline-step-back')
  const toggle = page.getByTestId('replays-timeline-toggle')
  const speed = page.getByTestId('replays-timeline-speed')

  /** Two animation frames later, the strip's position and the engine's own. */
  const positions = () =>
    page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() =>
            requestAnimationFrame(() =>
              resolve({
                shown: Number(
                  document
                    .querySelector('[data-testid="replays-timeline-seek"]')
                    ?.getAttribute('data-position-ms'),
                ),
                engine: globalThis.__q2lFakeEngine?.positionMs,
              }),
            ),
          ),
        ),
    )

  async function expectAt(label, expectedMs) {
    const { shown, engine } = await positions()
    if (shown !== engine) fail(`${label}: strip shows ${shown} ms, the engine is at ${engine} ms`)
    if (expectedMs !== undefined && shown !== expectedMs)
      fail(`${label}: position is ${shown} ms, expected ${expectedMs} ms`)
    return shown
  }

  async function setPaused(paused) {
    await toggle.click({ timeout: TIMEOUT_MS })
    await poll(
      `the engine to be ${paused ? 'paused' : 'resumed'}`,
      async () =>
        (await page.evaluate(() => globalThis.__q2lFakeEngine?.state.paused)) === (paused ? 1 : 0),
      TIMEOUT_MS,
    )
    await waitForToggleFace(toggle, paused ? 'Play' : 'Pause')
    await waitForAudioState(page, paused ? 'suspended' : 'running')
    if (!paused) return
    await poll(
      'the strip to settle on the paused position',
      async () => {
        const { shown, engine } = await positions()
        return shown === engine
      },
      TIMEOUT_MS,
    )
  }

  async function changeSpeed(value) {
    await speed.selectOption(value, { timeout: TIMEOUT_MS })
    await poll(
      `the speed to show ${value}`,
      async () => (await speed.inputValue()) === value,
      TIMEOUT_MS,
    )
  }

  async function playSelected() {
    await poll('Play to be enabled', async () => !(await play.isDisabled()), TIMEOUT_MS)
    await play.click({ timeout: TIMEOUT_MS })
  }

  step('a click at 50 % shows the new position by the next frame')
  await openDemos(page)
  await page.getByTestId('replays-playback-mode-integrated').click({ timeout: TIMEOUT_MS })
  await openFolder(page, 'ctf')
  await selectDemo(page, REPLAYS_PLAY_CTF_DEMO)
  await setFakeDemoLength(page, DEMO_LENGTH_MS)
  await playSelected()
  await timeline.waitFor({ state: 'visible', timeout: 15_000 })
  await page.getByTestId('replays-engine-canvas').waitFor({ state: 'visible', timeout: 15_000 })
  await poll(
    'the demo clock to run',
    async () => (await page.evaluate(() => globalThis.__q2lFakeEngine?.positionMs ?? 0)) > 0,
    15_000,
  )
  await waitForToggleFace(toggle, 'Pause')
  await setPaused(true)
  const durationS = Number(await seekBar.getAttribute('aria-valuemax'))
  if (!(durationS > 0)) fail(`the seek bar has no duration (${durationS})`)
  const box = await seekBar.boundingBox()
  if (!box) fail('the seek bar has no box')
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  const halfMs = Math.floor(durationS / 2) * 1000
  const { shown, engine } = await positions()
  if (Math.abs(shown - halfMs) > 1000)
    fail(`a click at 50 % shows ${shown} ms, expected within 1 s of ${halfMs} ms`)
  if (shown !== engine) fail(`the strip shows ${shown} ms, the engine is at ${engine} ms`)
  await expectToggleFace(toggle, 'Play', 'after a seek click while paused')
  await changeSpeed('2')
  await expectToggleFace(toggle, 'Play', 'after a speed change while paused')
  await changeSpeed('1')
  await shot('timeline-seek-half')

  step('the toggle keeps its face through a seek and a speed change while playing')
  await setPaused(false)
  await page.mouse.click(box.x + box.width / 4, box.y + box.height / 2)
  await expectToggleFace(toggle, 'Pause', 'after a seek click while playing')
  await changeSpeed('2')
  await expectToggleFace(toggle, 'Pause', 'after a speed change while playing')
  await changeSpeed('1')
  await setPaused(true)

  step('Add comment silences the demo like a pause and cancelling then resuming restores the sound')
  await setPaused(false)
  await page.getByTestId('replays-timeline-add-comment').click({ timeout: TIMEOUT_MS })
  await page.getByTestId('replays-timeline-comment-form').waitFor({ state: 'visible' })
  await poll(
    'the engine to pause for the comment',
    async () => (await page.evaluate(() => globalThis.__q2lFakeEngine?.state.paused)) === 1,
    TIMEOUT_MS,
  )
  await waitForAudioState(page, 'suspended')
  await page.getByTestId('replays-timeline-comment-cancel').click({ timeout: TIMEOUT_MS })
  await page.getByTestId('replays-timeline-comment-form').waitFor({ state: 'detached' })
  await waitForToggleFace(toggle, 'Play')
  await setPaused(false)
  await setPaused(true)

  step('the timeline names the map, the watched player and the HUD values')
  const liveInfo = page.getByTestId('replays-live-info')
  const liveHud = page.getByTestId('replays-live-hud')
  await poll(
    'the live info to name the map and the player',
    async () =>
      (await liveInfo.isVisible()) &&
      ((await liveInfo.textContent()) ?? '').trim() === 'Map: q2ctf1 · POV: FlowPlayer',
    TIMEOUT_MS,
  )
  await poll(
    'the live HUD values',
    async () =>
      (await liveHud.isVisible()) &&
      ((await liveHud.textContent()) ?? '').trim() === 'Health 100 · Armor 50 · Ammo 25 · Frags 3',
    TIMEOUT_MS,
  )
  await shot('timeline-live-info')

  step('a .dm2 keeps next and previous player disabled with its reason, and ] switches nothing')
  for (const direction of ['previous', 'next']) {
    const button = page.getByTestId(`replays-timeline-pov-${direction}`)
    await button.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
    if ((await button.getAttribute('aria-disabled')) !== 'true')
      fail(`the ${direction} player button must be aria-disabled for a .dm2`)
  }
  const povReason = page.getByTestId('replays-timeline-pov-reason')
  await povReason.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  const povReasonText = ((await povReason.textContent()) ?? '').trim()
  if (povReasonText !== "Only MVD2 demos carry other players' views.")
    fail(`the player reason reads ${JSON.stringify(povReasonText)}`)
  const setPovCalls = async () =>
    (await fakeEngineCounters(page)).bridgeCalls.filter((c) => c[0] === 'q2l_set_pov').length
  const setPovBefore = await setPovCalls()
  // A click on plain text leaves focus on the page, so the key is not swallowed as typing into a field.
  await liveInfo.click({ timeout: TIMEOUT_MS })
  await page.keyboard.press(']')
  await positions()
  if ((await setPovCalls()) !== setPovBefore) fail('] sent q2l_set_pov for a .dm2')

  step('a paused step moves the position by one frame')
  let at = await expectAt('the paused position')
  await stepForward.click({ timeout: TIMEOUT_MS })
  at = await expectAt('step forward', at + STEP_MS)
  await seekBar.focus()
  await page.keyboard.press(',')
  at = await expectAt('"," on the seek bar', at - STEP_MS)
  await page.getByTestId('replays-timeline-speed').focus()
  await page.keyboard.press('.')
  await expectAt('"." on the speed select', at)

  step('a paused integrated demo stays paused when a comment starts')
  const pausedAt = await expectAt('the paused position')
  await page.getByTestId('replays-timeline-add-comment').click({ timeout: TIMEOUT_MS })
  const commentField = page.getByTestId('replays-timeline-comment-field')
  await commentField.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  // A negative observation: the clock is sampled every 100 ms for a second and may never move.
  for (let i = 0; i < 10; i++) {
    await sleep(100)
    await expectAt('Add comment on a paused demo', pausedAt)
  }
  await expectToggleFace(toggle, 'Play', 'after Add comment on a paused demo')
  await commentField.press('Escape')
  await commentField.waitFor({ state: 'detached', timeout: TIMEOUT_MS })

  step('a comment mark jumps to its whole second')
  await page.getByTestId('replays-timeline-comment-mark').click({ timeout: TIMEOUT_MS })
  await expectAt('the comment mark', Math.floor(COMMENT_AT_MS / 1000) * 1000)

  step('engine mode shows the step disabled with its reason')
  await page.getByTestId('replays-timeline-stop').click({ timeout: TIMEOUT_MS })
  await timeline.waitFor({ state: 'detached', timeout: 10_000 })
  await page.getByTestId('replays-playback-mode-engine').click({ timeout: TIMEOUT_MS })
  await poll(
    'the engine switch to be pressed',
    async () =>
      (await page.getByTestId('replays-playback-mode-engine').getAttribute('aria-pressed')) ===
      'true',
    TIMEOUT_MS,
  )
  await playSelected()
  await timeline.waitFor({ state: 'visible', timeout: 15_000 })
  for (const button of [stepBack, stepForward]) {
    await button.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
    if ((await button.getAttribute('aria-disabled')) !== 'true')
      fail('a step button must be aria-disabled in engine mode')
  }
  const reason = page.getByTestId('replays-timeline-step-reason')
  await reason.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  const text = ((await reason.textContent()) ?? '').trim()
  if (text !== 'Frame steps are only available in integrated mode.')
    fail(`the step reason reads ${JSON.stringify(text)}`)
  await shot('timeline-engine-step-disabled')
  const liveReason = page.getByTestId('replays-live-info-reason')
  await liveReason.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  const liveText = ((await liveReason.textContent()) ?? '').trim()
  if (liveText !== 'Live player info is only available in integrated mode.')
    fail(`the live info reason reads ${JSON.stringify(liveText)}`)

  step('in engine mode Export video is disabled with its reason')
  const exportButton = page.getByTestId('replays-timeline-export')
  await exportButton.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  if (!(await exportButton.isDisabled())) fail('Export video must be disabled in engine mode')
  const exportReason = page.getByTestId('replays-timeline-export-reason')
  await exportReason.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  const exportText = ((await exportReason.textContent()) ?? '').trim()
  if (exportText !== 'Export is only available in integrated mode.')
    fail(`the export reason reads ${JSON.stringify(exportText)}`)

  step('in engine mode Clip is disabled with its reason')
  const clipButton = page.getByTestId('replays-timeline-clip')
  await clipButton.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  if ((await clipButton.getAttribute('aria-disabled')) !== 'true')
    fail('Clip must be aria-disabled in engine mode')
  const clipReason = page.getByTestId('replays-timeline-clip-reason')
  await clipReason.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  const clipText = ((await clipReason.textContent()) ?? '').trim()
  if (clipText !== 'Clip recording is only available in integrated mode.')
    fail(`the clip reason reads ${JSON.stringify(clipText)}`)
  await page.getByTestId('replays-timeline-stop').click({ timeout: TIMEOUT_MS })
  await timeline.waitFor({ state: 'detached', timeout: 10_000 })
}
