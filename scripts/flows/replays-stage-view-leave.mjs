// Story 171 D3: e2e proof that leaving the Demos view parks the game and coming back places it at
// the stage again - without restarting the demo - and that a bigger window (setSize + maximize) yields
// exactly one park and one placed line, sized like the new stage rect. Assertions are on the
// engine stub's window log (`Q2L_UI_ENGINE_WINDOW_LOG`) and main.log's launching lines only.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import {
  REPLAYS_PLAY_CTF_DEMO,
  REPLAYS_TIMELINE_VARIANT,
  replaysStageFollowEngineFiles,
  writeReplaysTimelineFixture,
} from '../lib/fixture.mjs'
import { makeFail, sleep } from '../lib/flow-common.mjs'
import { launchGeometry, openDemos, openFolder, windowLines } from '../lib/replays-copy-in.mjs'
import { FLOW_WAIT_BUDGET_MS } from '../lib/flow-wait-budget.mjs'

export const variant = REPLAYS_TIMELINE_VARIANT

const TIMEOUT_MS = FLOW_WAIT_BUDGET_MS
const ENGINE_TIMEOUT_MS = 5_000
const SETTLE_MS = 700

const files = replaysStageFollowEngineFiles()

export async function setup() {
  writeReplaysTimelineFixture()
  return {
    env: {
      Q2L_UI_ENGINE_COMMAND_LOG: files.commandLog,
      Q2L_UI_ENGINE_QUIT_FILE: files.quitFile,
      Q2L_UI_ENGINE_WINDOW_LOG: files.windowLog,
    },
  }
}

const fail = makeFail('replays-stage-view-leave')

const geometryLines = (lines) => lines.filter((l) => l.startsWith('set vid_geometry '))

/** The `vid_geometry` line for the picture's box at the window's current place and display (the same
 * conversion `replays-stage.mjs` checks the launch against). */
async function placedNow(page, app) {
  const b = await page.getByTestId('replays-stage-picture').boundingBox()
  if (!b) fail('the stage picture has no box')
  const rect = {
    x: Math.round(b.x),
    y: Math.round(b.y),
    width: Math.round(b.width),
    height: Math.round(b.height),
  }
  return app.evaluate(({ BrowserWindow, screen }, rect) => {
    const win = BrowserWindow.getAllWindows()[0]
    const contentBounds = win.getContentBounds()
    const scale = screen.getDisplayMatching(contentBounds).scaleFactor
    const zoom = win.webContents.getZoomFactor()
    const dip = {
      x: contentBounds.x + rect.x * zoom,
      y: contentBounds.y + rect.y * zoom,
      width: rect.width * zoom,
      height: rect.height * zoom,
    }
    const p =
      typeof screen.dipToScreenRect === 'function'
        ? screen.dipToScreenRect(win, dip)
        : {
            x: dip.x * scale,
            y: dip.y * scale,
            width: dip.width * scale,
            height: dip.height * scale,
          }
    return `set vid_geometry ${Math.round(p.width)}x${Math.round(p.height)}${Math.round(p.x) < 0 ? '' : '+'}${Math.round(p.x)}${Math.round(p.y) < 0 ? '' : '+'}${Math.round(p.y)}`
  }, rect)
}

const launchCount = (logPath) =>
  existsSync(logPath)
    ? readFileSync(logPath, 'utf8')
        .split(/\r?\n/)
        .filter((l) => l.includes('launching')).length
    : 0

/** Waits for `n` new geometry lines, settles, and returns all new geometry lines. */
async function newGeometry(from, n, label) {
  const deadline = Date.now() + ENGINE_TIMEOUT_MS
  while (geometryLines(windowLines(files.windowLog).slice(from)).length < n) {
    if (Date.now() >= deadline)
      fail(`${label}: window log got ${JSON.stringify(windowLines(files.windowLog).slice(from))}`)
    await sleep(50)
  }
  await sleep(SETTLE_MS)
  return geometryLines(windowLines(files.windowLog).slice(from))
}

export default async function replaysStageViewLeave({ page, app, step, shot }) {
  step('a demo plays on the stage')
  await openDemos(page)
  await openFolder(page, 'ctf')
  const { logPath } = await page.evaluate(() => window.q2.invoke('app:getInfo'))
  await page
    .getByTestId('replays-demo-row')
    .filter({ hasText: REPLAYS_PLAY_CTF_DEMO })
    .first()
    .click({ timeout: TIMEOUT_MS })
  const play = page.locator('[data-testid="actionbar-play"][data-action="view"]')
  await play.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  await play.click({ timeout: TIMEOUT_MS })
  const picture = page.getByTestId('replays-stage-picture')
  await picture.waitFor({ state: 'visible', timeout: 15_000 })
  await page.getByTestId('replays-timeline').waitFor({ state: 'visible', timeout: 15_000 })
  const input = page.getByTestId('replays-console-input')
  const liveBy = Date.now() + 15_000
  while (await input.isDisabled()) {
    if (Date.now() >= liveBy) fail('the playback session never went live')
    await sleep(100)
  }
  await launchGeometry(logPath, { fail })
  await sleep(SETTLE_MS)
  if (windowLines(files.windowLog).length > 0)
    fail(
      `an unmoved launcher must not re-place the game: ${JSON.stringify(windowLines(files.windowLog))}`,
    )
  const launches = launchCount(logPath)

  const edge = await app.evaluate(({ screen }) => {
    let right = 0
    for (const d of screen.getAllDisplays()) {
      const p =
        typeof screen.dipToScreenRect === 'function'
          ? screen.dipToScreenRect(null, d.bounds)
          : {
              x: d.bounds.x * d.scaleFactor,
              width: d.bounds.width * d.scaleFactor,
            }
      right = Math.max(right, p.x + p.width)
    }
    return Math.round(right)
  })
  const parkX = edge + 64
  const parseGeo = (l) => {
    const g = /^set vid_geometry (\d+)x(\d+)\+?(-?\d+)\+?(-?\d+)$/.exec(l ?? '')
    return g ? { w: Number(g[1]), h: Number(g[2]), x: Number(g[3]), y: Number(g[4]) } : null
  }
  const isPark = (l) => parseGeo(l)?.x === parkX

  step('leaving the Demos view parks the game')
  let from = windowLines(files.windowLog).length
  await page.getByTestId('nav-home').click({ timeout: TIMEOUT_MS })
  await picture.waitFor({ state: 'detached', timeout: TIMEOUT_MS })
  let lines = await newGeometry(from, 1, 'leave')
  if (lines.length !== 1 || !isPark(lines[0]))
    fail(`leave: expected exactly one park line (x=${parkX}), got ${JSON.stringify(lines)}`)

  step('back on Demos the game is placed at the stage, the demo was not restarted')
  from = windowLines(files.windowLog).length
  await page.getByTestId('nav-replays').click({ timeout: TIMEOUT_MS })
  await picture.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  lines = await newGeometry(from, 1, 'return')
  let want = await placedNow(page, app)
  if (lines.length !== 1 || lines[0] !== want)
    fail(`return: expected exactly [${want}], got ${JSON.stringify(lines)}`)
  if (launchCount(logPath) !== launches) fail('returning to the Demos view restarted the demo')
  await shot('stage-view-leave-back')

  step('a bigger window: one park, one placed line at the new stage size')
  const before = parseGeo(want)
  from = windowLines(files.windowLog).length
  await app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows()[0]
    const [w, h] = win.getSize()
    win.setSize(w + 200, h + 120)
    win.maximize()
  })
  lines = await newGeometry(from, 2, 'resize')
  want = await placedNow(page, app)
  const now = parseGeo(want)
  if (lines.length !== 2 || !isPark(lines[0]) || lines[1] !== want) {
    fail(`resize: expected exactly one park line then [${want}], got ${JSON.stringify(lines)}`)
  }
  if (!(now.w > before.w || now.h > before.h))
    fail(`resize: the stage did not grow (${JSON.stringify(before)} -> ${JSON.stringify(now)})`)
  if (launchCount(logPath) !== launches) fail('resizing restarted the demo')
  await shot('stage-view-leave-maximized')

  step('the game exits and the stage is gone')
  writeFileSync(files.quitFile, '')
  await picture.waitFor({ state: 'hidden', timeout: 15_000 })
}
