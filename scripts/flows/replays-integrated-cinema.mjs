// Integrated cinema is the stage's own picture box grown to the whole window: the one engine canvas
// fills the window, the cinema controls lie over it and fade, keys steer the player and never the
// engine, cinema offers no way into fullscreen, fullscreen is entered from the strip and left from its
// Exit fullscreen button, F11, F, Escape and a double-click, and every size change reaches the
// engine without a second instance or a stalled loop. The "engine" is the renderer's fake engine (`__q2lFakeEngine`). Under the offscreen harness `window:setFullScreen`
// does not fullscreen the window, so only the mode the stage reports is asserted.
//
// Space pauses the demo and silences it (the audio output suspends), the next Space resumes both.
// A comment added in cinema shows as a mark and in the Comments popup, whose Escape stays in cinema.
//
// Selectors: `replays-timeline-cinema`, `cinema-root[data-mode][data-controls]`, `cinema-controls`,
// `cinema-{fullscreen,leave,seek[data-position-ms]}`, `replays-timeline-{fullscreen,seek}`, `replays-timeline`,
// `replays-engine-canvas`, `actionbar-play[data-action="view"]`, `cinema-pov{,-previous,-next}`,
// `cinema-{add-comment,comments}`, `replays-timeline-comment-{field,mark}`, `replays-detail-comment`.
import {
  REPLAYS_INTEGRATED_VARIANT,
  REPLAYS_PLAY_CTF_DEMO,
  writeReplaysIntegratedPlayFixture,
} from '../lib/fixture.mjs'
import { fakeEngineCounters, setFakeDemoLength, waitForAudioState } from '../lib/fake-engine.mjs'
import { makeFail, sleep } from '../lib/flow-common.mjs'
import { openDemos, openFolder, poll, selectDemo, TIMEOUT_MS } from '../lib/replays-copy-in.mjs'

export const variant = REPLAYS_INTEGRATED_VARIANT

export async function setup() {
  return { env: writeReplaysIntegratedPlayFixture().env }
}

const fail = makeFail('replays-integrated-cinema')

// Longer than the whole flow: an ended demo blocks entering cinema and stops the demo clock.
const DEMO_LENGTH_MS = 600_000

/** The canvas's CSS box, the window's inner size and the device pixel ratio, in one read. */
const geometry = (page) =>
  page.evaluate(() => {
    const r = document
      .querySelector('[data-testid="replays-engine-canvas"]')
      .getBoundingClientRect()
    return {
      left: r.left,
      top: r.top,
      width: r.width,
      height: r.height,
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
      dpr: window.devicePixelRatio || 1,
    }
  })

/** Whether the engine's last resize equals the canvas's current CSS size x devicePixelRatio. */
async function engineMatchesCanvas(page) {
  const g = await geometry(page)
  const { lastResize } = await fakeEngineCounters(page)
  return (
    !!lastResize &&
    lastResize.width === Math.round(g.width * g.dpr) &&
    lastResize.height === Math.round(g.height * g.dpr)
  )
}

export default async function replaysIntegratedCinema({ page, app, step, shot }) {
  const play = page.locator('[data-testid="actionbar-play"][data-action="view"]')
  const canvas = page.getByTestId('replays-engine-canvas')
  const cinemaButton = page.getByTestId('replays-timeline-cinema')
  const root = page.getByTestId('cinema-root')
  const controls = page.getByTestId('cinema-controls')

  const inMode = (mode) =>
    page
      .locator(`[data-testid="cinema-root"][data-mode="${mode}"]`)
      .waitFor({ state: 'attached', timeout: TIMEOUT_MS })

  async function centreMouse() {
    const g = await geometry(page)
    await page.mouse.move(g.left + g.width / 2, g.top + g.height / 2)
    return g
  }

  async function enterCinema() {
    await cinemaButton.click({ timeout: TIMEOUT_MS })
    await inMode('cinema')
  }

  step('Cinema makes the canvas fill the whole window')
  await openDemos(page)
  await openFolder(page, 'ctf')
  await selectDemo(page, REPLAYS_PLAY_CTF_DEMO)
  await poll('Play to be enabled', async () => !(await play.isDisabled()), TIMEOUT_MS)
  await setFakeDemoLength(page, DEMO_LENGTH_MS)
  await play.click({ timeout: TIMEOUT_MS })
  await canvas.waitFor({ state: 'visible', timeout: 15_000 })
  await poll(
    'the demo clock to run',
    async () => (await fakeEngineCounters(page)).positionMs > 0,
    15_000,
  )
  const stage = await geometry(page)
  await enterCinema()
  await poll(
    'the canvas to cover the window',
    async () => {
      const g = await geometry(page)
      return g.left === 0 && g.top === 0 && g.width === g.innerWidth && g.height === g.innerHeight
    },
    TIMEOUT_MS,
  )
  if (stage.width >= stage.innerWidth && stage.height >= stage.innerHeight)
    fail(`the stage canvas already covered the window (${stage.width}x${stage.height})`)
  await shot('cinema')

  step('integrated cinema opens no second window')
  const windows = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)
  if (windows !== 1) fail(`integrated cinema shows ${windows} windows, not 1`)

  step('the cinema controls lie over the canvas and fade after inactivity')
  const g = await centreMouse()
  await controls.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  if ((await root.getAttribute('data-controls')) !== 'visible')
    fail('the cinema controls are not shown after a mouse move')
  const box = await controls.boundingBox()
  if (!box) fail('the cinema controls have no box')
  if (box.y < g.top || box.y + box.height > g.top + g.height + 1 || box.width > g.width + 1)
    fail(`the cinema controls (${JSON.stringify(box)}) lie outside the canvas`)
  const onTop = await page.evaluate(
    ({ x, y }) => !!document.elementFromPoint(x, y)?.closest('[data-testid="cinema-controls"]'),
    { x: box.x + box.width / 2, y: box.y + box.height / 2 },
  )
  if (!onTop) fail('the cinema controls are not drawn over the canvas')
  await shot('cinema-controls')
  await sleep(3_500)
  if ((await root.getAttribute('data-controls')) !== 'hidden')
    fail('the cinema controls are still shown after the idle time')

  step('Space in cinema pauses and no key reaches the engine')
  const toggle = page.getByTestId('cinema-toggle')
  await centreMouse()
  const playingLabel = await toggle.getAttribute('aria-label')
  await page.keyboard.press('Space')
  await poll(
    'the engine to pause',
    async () => (await fakeEngineCounters(page)).state.paused === 1,
    TIMEOUT_MS,
  )
  await waitForAudioState(page, 'suspended')
  // Space toggles from the state the player has read back, which lands a frame after the engine's.
  await poll(
    'the cinema controls to show the pause',
    async () => (await toggle.getAttribute('aria-label')) !== playingLabel,
    TIMEOUT_MS,
  )
  await page.keyboard.press('Space')
  await poll(
    'the engine to resume',
    async () => (await fakeEngineCounters(page)).state.paused === 0,
    TIMEOUT_MS,
  )
  await waitForAudioState(page, 'running')
  const keys = (await fakeEngineCounters(page)).keyEvents
  if (keys !== 0) fail(`the engine saw ${keys} key events in cinema`)

  step('a .dm2 cinema and fullscreen bar shows no player controls')
  for (const id of ['cinema-pov', 'cinema-pov-previous', 'cinema-pov-next'])
    if ((await page.getByTestId(id).count()) !== 0) fail(`${id} is shown for a .dm2 in cinema`)

  step('In cinema there is no fullscreen button, and F11, F and a double-click stay in cinema')
  const c = await centreMouse()
  await controls.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  if ((await page.getByTestId('cinema-fullscreen').count()) !== 0)
    fail('cinema shows a fullscreen button')
  await page.keyboard.press('F11')
  await page.keyboard.press('f')
  await page.mouse.dblclick(c.left + c.width / 2, c.top + c.height / 2)
  await sleep(500)
  await inMode('cinema')

  step(
    "Fullscreen from the Demos view shows Exit fullscreen and no Exit cinema mode button; it returns to the Demos view at the demo's position",
  )
  const fullscreenButton = page.getByTestId('cinema-fullscreen')
  await page.keyboard.press('Escape')
  await root.waitFor({ state: 'detached', timeout: TIMEOUT_MS })
  await page.getByTestId('replays-timeline-fullscreen').click({ timeout: TIMEOUT_MS })
  await inMode('fullscreen')
  await centreMouse()
  await controls.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  if ((await fullscreenButton.getAttribute('aria-label')) !== 'Exit fullscreen')
    fail(`the fullscreen button reads "${await fullscreenButton.getAttribute('aria-label')}"`)
  if ((await page.getByTestId('cinema-leave').count()) !== 0)
    fail('fullscreen shows an Exit cinema mode button')
  await shot('fullscreen')
  step('a .dm2 cinema and fullscreen bar shows no player controls')
  for (const id of ['cinema-pov', 'cinema-pov-previous', 'cinema-pov-next'])
    if ((await page.getByTestId(id).count()) !== 0) fail(`${id} is shown for a .dm2 in fullscreen`)

  const fullscreenPositionMs = Number(
    await page.getByTestId('cinema-seek').getAttribute('data-position-ms'),
  )
  await fullscreenButton.click({ timeout: TIMEOUT_MS })
  await root.waitFor({ state: 'detached', timeout: TIMEOUT_MS })
  await page
    .locator('[data-testid="replays-timeline-cinema"][data-mode="preview"]')
    .waitFor({ state: 'attached', timeout: TIMEOUT_MS })
  const stagePositionMs = Number(
    await page
      .getByTestId('replays-timeline')
      .getByTestId('replays-timeline-seek')
      .getAttribute('data-position-ms'),
  )
  if (stagePositionMs < fullscreenPositionMs)
    fail(
      `the Demos view is at ${stagePositionMs} ms, behind the ${fullscreenPositionMs} ms of fullscreen`,
    )

  step('Escape in fullscreen returns to the Demos view')
  await page.getByTestId('replays-timeline-fullscreen').click({ timeout: TIMEOUT_MS })
  await inMode('fullscreen')
  await page.keyboard.press('Escape')
  await root.waitFor({ state: 'detached', timeout: TIMEOUT_MS })
  await page
    .locator('[data-testid="replays-timeline-cinema"][data-mode="preview"]')
    .waitFor({ state: 'attached', timeout: TIMEOUT_MS })

  step('stage, cinema, stage reports each canvas size to the engine and playback goes on')
  await poll('the stage size to reach the engine', () => engineMatchesCanvas(page), TIMEOUT_MS)
  const onStage = await fakeEngineCounters(page)
  await enterCinema()
  await poll(
    'the cinema size to reach the engine',
    async () =>
      (await fakeEngineCounters(page)).resizes > onStage.resizes &&
      (await engineMatchesCanvas(page)),
    TIMEOUT_MS,
  )
  const inCinema = await fakeEngineCounters(page)
  const full = await geometry(page)
  if (inCinema.lastResize.width !== Math.round(full.innerWidth * full.dpr))
    fail(`the engine was told ${inCinema.lastResize.width} px wide in cinema, not the window`)
  await page.keyboard.press('Escape')
  await root.waitFor({ state: 'detached', timeout: TIMEOUT_MS })
  await poll(
    'the stage size to reach the engine again',
    async () =>
      (await fakeEngineCounters(page)).resizes > inCinema.resizes &&
      (await engineMatchesCanvas(page)),
    TIMEOUT_MS,
  )
  const back = await fakeEngineCounters(page)
  if (back.lastResize.width !== onStage.lastResize.width)
    fail(`back on the stage the engine is ${back.lastResize.width} px wide, not the stage's width`)
  if (back.instances !== 1) fail(`instances is ${back.instances}, not 1`)
  if (back.mainArgs.length !== 1) fail(`the engine was started ${back.mainArgs.length} times`)
  await poll(
    'playback to go on',
    async () => {
      const now = await fakeEngineCounters(page)
      return now.positionMs > back.positionMs && now.frames > back.frames
    },
    TIMEOUT_MS,
  )
  await shot('back-on-stage')

  step('integrated cinema adds a comment and lists it in the popup')
  const note = 'integrated cinema note'
  await enterCinema()
  await centreMouse()
  const marks = root.getByTestId('replays-timeline-comment-mark')
  const marksBefore = await marks.count()
  await page.getByTestId('cinema-add-comment').click({ timeout: TIMEOUT_MS })
  const field = root.getByTestId('replays-timeline-comment-field')
  await field.fill(note)
  await field.press('Enter')
  await field.waitFor({ state: 'detached', timeout: TIMEOUT_MS })
  await poll(
    'the new comment to show as a mark',
    async () => (await marks.count()) > marksBefore,
    TIMEOUT_MS,
  )
  await page.getByTestId('cinema-comments').click({ timeout: TIMEOUT_MS })
  const dialog = page.getByRole('dialog', { name: 'Comments' })
  await dialog.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  if ((await dialog.getByTestId('replays-detail-comment').filter({ hasText: note }).count()) !== 1)
    fail(`the popup does not list "${note}": ${JSON.stringify(await dialog.textContent())}`)
  await shot('cinema-comments-popup')
  await dialog.focus()
  await page.keyboard.press('Escape')
  await dialog.waitFor({ state: 'detached', timeout: TIMEOUT_MS })
  await inMode('cinema')
  await poll(
    'Add comment to have paused the demo',
    async () => (await toggle.getAttribute('aria-label')) !== playingLabel,
    TIMEOUT_MS,
  )
  // Still in cinema: the paused demo resumes from Space only while the cinema root takes keys.
  await page.keyboard.press('Space')
  await poll(
    'Space after the popup to resume the demo',
    async () => (await toggle.getAttribute('aria-label')) === playingLabel,
    TIMEOUT_MS,
  )
  await page.keyboard.press('Escape')
  await root.waitFor({ state: 'detached', timeout: TIMEOUT_MS })
}
