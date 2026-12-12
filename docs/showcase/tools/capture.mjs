// The showcase take: drives the real app against the copied state and records it scene by scene.
// Usage: node docs/showcase/tools/capture.mjs <takeName> [quick|presentation]
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { withApp } from '../../../scripts/lib/harness.mjs'
import { SCENE, WORK } from './config.mjs'
import { director, installAudioTap, installOverlay, poll, Recorder, sleep } from './lib.mjs'
import { seedShowcase, VARIANT, withCuratedSidecar } from './seed.mjs'

const take = process.argv[2] ?? 'take'
const mode = process.argv[3] ?? 'quick'
const SIZE = { width: 1400, height: 876 }
// `hold` stretches the time a scene stays on screen, `move` the cursor travel, `intro` the title
// card; `extra` adds beats.
const PACE =
  mode === 'presentation'
    ? { hold: 1.9, move: 1.45, type: 55, intro: 1.9, extra: true }
    : { hold: 1.45, move: 1.2, type: 55, intro: 0.7, extra: false }
const NEW_COMMENT = 'Best fight of the match. Clip it!'
/** A demo deep in a long folder is not rendered, so the duel demo may sit in a subfolder. */
const duelPath = [SCENE.duelFolder].flat()

seedShowcase()

const run = async ({ page }) => {
  const rec = new Recorder(page, join(WORK, 'takes', take))
  const d = director(page, rec)
  const hold = (ms) => sleep(ms * PACE.hold)
  const click = (target, options = {}) =>
    d.click(target, { ...options, ms: (options.ms ?? 450) * PACE.move })
  const moveTo = (target, ms = 400) => d.moveTo(target, ms * PACE.move)
  const tid = (id) => page.getByTestId(id)
  const nav = (id) => tid(`nav-${id}`)
  const view = page.locator('[data-testid="actionbar-play"][data-action="view"]')
  const folder = (name) =>
    tid('replays-folder-row')
      .filter({ has: tid('replays-folder-name').getByText(name, { exact: true }) })
      .first()
  const position = async () => ((await tid('replays-timeline-position').textContent()) ?? '').trim()
  const seconds = (text) => {
    const m = /(\d+):(\d+)/.exec(text)
    return m ? Number(m[1]) * 60 + Number(m[2]) : -1
  }
  const playing = async () =>
    ((await tid('replays-timeline-state').textContent()) ?? '').includes('Playing')
  async function waitPlaying() {
    await tid('replays-engine-canvas').waitFor({ state: 'visible', timeout: 60_000 })
    await poll('the demo clock to run', async () => seconds(await position()) >= 1, 60_000)
  }
  async function settleAt(targetS) {
    await poll(
      'the seek to land',
      async () => Math.abs(seconds(await position()) - targetS) < 12,
      20_000,
    )
    await sleep(700)
  }
  /** Clicks the stage seek bar at `fraction`; returns once the clock is there and running. */
  async function seekTo(fraction, { recordClick = true } = {}) {
    const bar = tid('replays-timeline-seek')
    const max = Number(await bar.getAttribute('aria-valuemax'))
    const box = await bar.boundingBox()
    const point = { x: box.x + box.width * fraction, y: box.y + box.height / 2 }
    if (recordClick) {
      await click(point, { ms: 600 })
      await rec.cut(() => settleAt(max * fraction))
    } else {
      await page.mouse.click(point.x, point.y)
      await settleAt(max * fraction)
    }
  }

  // --- off the record: boot, overlay, intro card up -----------------------------------------
  await page.addInitScript(installAudioTap)
  await page.reload()
  await tid('home-hero').waitFor({ state: 'visible', timeout: 30_000 })
  await sleep(2500)
  await installOverlay(page)
  await d.sc('cardStage', 0)
  await d.sc('card', {
    instant: true,
    kicker: 'For the game that refuses to die',
    title: 'Quake II',
    sub: 'Launcher',
    line: 'Every install. Every server. Every demo. One launcher.',
    foot: '',
  })
  await sleep(400)
  // The title is already up in the first frame: that frame is the GIF's still preview.
  await d.sc('cardStage', 1)
  await sleep(900)

  // --- 0 intro -------------------------------------------------------------------------------
  await rec.start()
  rec.mark('intro')
  await sleep(300)
  rec.event('intro')
  await d.sc('cardStage', 2)
  await sleep(1650 * PACE.intro)
  await d.sc('card', null)
  await sleep(300)

  // --- 1 home --------------------------------------------------------------------------------
  rec.mark('home')
  await d.caption('Home', 'Everything Quake II starts here')
  await d.sc('cursorTo', 760, 470, 0)
  await hold(1700)
  if (PACE.extra) {
    await moveTo(tid('home-dashboard'), 500)
    await hold(900)
  }

  // --- 2 library -----------------------------------------------------------------------------
  rec.mark('library')
  await d.hideCaption()
  await click(nav('library'), { ms: 420 })
  await d.caption('Installations', 'Every Quake II you own. One place.')
  await hold(650)
  await moveTo({ x: 700, y: 520 }, 300)
  await d.scroll(430, { steps: PACE.extra ? 34 : 18, stepMs: 28 })
  await hold(1000)

  // --- 3 servers -----------------------------------------------------------------------------
  rec.mark('servers')
  await d.hideCaption()
  await click(nav('servers'), { ms: 420 })
  await d.caption('Server browser', 'Find where the frags are tonight')
  await hold(1500)
  const serverRows = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('[data-testid^="servers-row-"]')]
        .filter((el) => /^servers-row-\d/.test(el.dataset.testid))
        .slice(0, 9)
        .map((el) => ({
          id: el.dataset.testid,
          text: el.textContent ?? '',
          players: Number(/(\d+)\/\d+/.exec(el.textContent ?? '')?.[1] ?? 0),
        })),
    )
  await rec.cut(async () => {
    await poll(
      'the scan to finish',
      async () => (await tid('servers-list-loading').count()) === 0,
      90_000,
      250,
    )
    await sleep(1200)
    await tid('servers-sort-players').click()
    await sleep(500)
    if ((await serverRows())[0]?.players === 0) {
      await tid('servers-sort-players').click()
      await sleep(500)
    }
    await page.mouse.move(700, 300)
  })
  await hold(450)
  const candidates = await serverRows()
  const preferred =
    candidates.find((c) => /opentdm|packetflinger|duel|tdm/i.test(c.text)) ?? candidates[0]
  if (!preferred) throw new Error('the server scan listed no server')
  await click(tid(preferred.id), { ms: 480 })
  await rec.cut(async () => {
    await tid('servers-detail').waitFor({ state: 'visible', timeout: 15_000 })
    await sleep(3000)
  })
  await hold(300)
  if (PACE.extra) await d.caption('Server browser', "Who's playing, and how good they are")
  await moveTo(tid('servers-detail'), 350)
  await d.scroll(330, { steps: PACE.extra ? 30 : 16, stepMs: 28 })
  await hold(1300)

  // --- 4 demos: library ------------------------------------------------------------------------
  rec.mark('demos')
  await d.hideCaption()
  await click(nav('replays'), { ms: 420 })
  await d.caption('Demo library', 'Every demo: sorted, tagged, rated')
  await rec.cut(async () => {
    await tid('replays-demo-list').waitFor({ state: 'visible', timeout: 30_000 })
    await poll('the demo scan', async () => !(await tid('replays-refresh').isDisabled()), 60_000)
    await folder(duelPath[0]).waitFor({ state: 'visible', timeout: 15_000 })
  })
  await hold(350)
  for (const name of duelPath) {
    await click(tid('replays-folder-name').getByText(name, { exact: true }), {
      double: true,
      ms: 420,
    })
    await hold(600)
  }
  await click(tid('replays-demo-row').filter({ hasText: SCENE.duelDemo }).first(), { ms: 380 })
  await hold(1500)
  if (PACE.extra) {
    await d.caption('Demo library', 'Players, teams, stats: read from the demo')
    await moveTo(tid('replays-detail'), 400)
    await d.scroll(260, { steps: 28, stepMs: 28 })
    await hold(1300)
  }

  // --- 5 demos: plays inside the launcher ------------------------------------------------------
  rec.mark('play')
  await click(view, { ms: 520 })
  await rec.cut(async () => {
    await waitPlaying()
    await seekTo(0.555, { recordClick: false })
  })
  await d.caption('Demo viewer', 'Plays right inside the launcher', 96)
  await moveTo({ x: 470, y: 640 }, 400)
  await hold(1700)

  // --- 6 seek ----------------------------------------------------------------------------------
  rec.mark('seek')
  await d.caption('Demo viewer', 'Scrub the timeline. Yes, in Quake II.', 96)
  await seekTo(0.4)
  await hold(1250)
  await seekTo(0.578)
  // Unscaled on purpose: Add comment pauses the demo, and this timing lands on a good frame.
  await sleep(650)

  // --- 7 comments ------------------------------------------------------------------------------
  rec.mark('comment')
  await d.caption('Comments', 'Mark the moments worth rewatching', 96)
  await d.click(tid('replays-timeline-add-comment'), { ms: 450 })
  const field = tid('replays-timeline-comment-field')
  await field.waitFor({ state: 'visible', timeout: 15_000 })
  await hold(350)
  for (const char of NEW_COMMENT) {
    await page.keyboard.type(char)
    rec.event('key')
    await sleep(PACE.type)
  }
  await hold(1100)
  await page.keyboard.press('Enter')
  rec.event('save')
  await field.waitFor({ state: 'detached', timeout: 15_000 })
  await hold(500)
  const railMark = page.locator(
    '[data-testid="replays-timeline-comment-mark"][data-at-ms="200000"]',
  )
  await moveTo(railMark, 520)
  await hold(1300)
  if (PACE.extra) {
    await d.caption('Comments', 'Click a mark to jump right to it', 96)
    await click(railMark, { ms: 120 })
    await rec.cut(async () => {
      await settleAt(200)
      if (!(await playing())) await tid('replays-timeline-toggle').click()
      await sleep(500)
    })
    await hold(1500)
  }
  await rec.cut(async () => {
    if (!(await playing())) {
      await tid('replays-timeline-toggle').click()
      await sleep(400)
    }
    await seekTo(0.578, { recordClick: false })
  })

  // --- 8 cinema --------------------------------------------------------------------------------
  rec.mark('cinema')
  await click(tid('replays-timeline-cinema'), { ms: 450 })
  await d.caption('Cinema mode', 'Lean back and watch the frags', 'top')
  await d.sc('cursorHide')
  await page.mouse.move(700, 420)
  await hold(3700)

  // --- 9 export --------------------------------------------------------------------------------
  await rec.cut(async () => {
    await d.hideCaption()
    await page.mouse.move(702, 520, { steps: 3 })
    await sleep(300)
    await tid('cinema-leave').click()
    await sleep(600)
    const button = tid('replays-timeline-export')
    const box = await button.boundingBox()
    await d.sc('cursorTo', box.x + box.width / 2, box.y + box.height / 2, 0)
    await button.click()
    await tid('replays-export-dialog').waitFor({ state: 'visible', timeout: 15_000 })
    await d.sc('raise')
    await d.caption('Video export', 'Demo to MP4, up to 1080p60', 8)
    await sleep(500)
  })
  rec.mark('export')
  await hold(2300)
  await rec.cut(async () => {
    await d.hideCaption()
    await page.keyboard.press('Escape')
    await sleep(500)
    await tid('replays-timeline-stop').click()
    await sleep(800)
    await tid('replays-crumb').nth(1).click()
    await sleep(600)
    await folder(SCENE.mvdFolder).dblclick()
    await sleep(900)
    await tid('replays-demo-row').filter({ hasText: SCENE.mvdDemo }).first().click()
    await sleep(900)
    await view.click()
    await waitPlaying()
    await seekTo(0.71, { recordClick: false })
    await d.sc('cursorTo', 760, 640, 0)
    await d.caption('MVD2 demos', 'Switch player POV with one click', 96)
    await sleep(400)
  })

  // --- 10 mvd2 pov -----------------------------------------------------------------------------
  rec.mark('pov')
  await hold(600)
  await click(tid('replays-timeline-pov-next'), { ms: 480 })
  await hold(1250)
  await click(tid('replays-timeline-pov-next'), { ms: 160 })
  await hold(1250)
  await rec.cut(async () => {
    await d.hideCaption()
    await tid('replays-timeline-stop').click()
    await sleep(700)
  })

  // --- 11 config -------------------------------------------------------------------------------
  rec.mark('config')
  await click(nav('config'), { ms: 420 })
  await d.caption('Config · work in progress', 'Your binds on an actual keyboard')
  await hold(450)
  await click(tid('config-profile-row').first(), { ms: 380 })
  await hold(2300)
  if (PACE.extra) {
    await d.caption('Config · work in progress', 'Every action, every key, one profile')
    await click(tid('config-tab-controls'))
    await hold(1500)
  }

  // --- 12 community --------------------------------------------------------------------------
  rec.mark('community')
  await d.hideCaption()
  await click(nav('home'), { ms: 420 })
  await d.caption('Community · work in progress', 'News from the scene, right on Home')
  await moveTo(tid('home-hero'), 500)
  await hold(2300)

  // --- 13 outro --------------------------------------------------------------------------------
  rec.mark('outro')
  await d.hideCaption()
  await d.sc('cursorHide')
  await d.sc('cardStage', 0)
  await d.sc('card', {
    kicker: 'Free · open source · Windows (Linux experimental)',
    title: 'Q2 Launcher',
    sub: '',
    line: 'github.com/Hantsch/q2-launcher',
    foot: 'Now go frag something.',
    thanks: ['shad', 'MashedD'],
  })
  await sleep(400)
  rec.event('outro')
  await d.sc('cardStage', 1)
  await sleep(500)
  await d.sc('cardStage', 2)
  await hold(2900)
  await rec.stop()
  const audio = await page.evaluate(() => window.__scAudio.finish())
  if (audio) {
    writeFileSync(join(rec.dir, 'game.webm'), Buffer.from(audio.base64, 'base64'))
    writeFileSync(join(rec.dir, 'audio.json'), JSON.stringify({ startWall: audio.startWall }))
    console.log(`game audio: ${(audio.base64.length / 1.37 / 1024).toFixed(0)} KB`)
  } else console.log('NO GAME AUDIO RECORDED')
}

await withCuratedSidecar(() => withApp({ variant: VARIANT, viewport: SIZE }, run))
