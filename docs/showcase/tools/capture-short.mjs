// The short cut: add a game, find a server, watch a demo. Each feature is announced on its own
// title screen, fades in from black and plays with a named spotlight on each region in turn.
// The take is cut to the soundtrack: every title and every reveal lands on a beat, and the first
// reveal on the moment the track's full band comes in (SCENE.musicBpm, SCENE.musicEntry).
// Its own script rather than a third mode of capture.mjs, because it shares no scene with the tour.
// Usage: node docs/showcase/tools/capture-short.mjs [takeName=short], then assemble and audio
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { withApp } from '../../../scripts/lib/harness.mjs'
import { SCENE, WORK } from './config.mjs'
import { director, installAudioTap, installOverlay, poll, Recorder, sleep } from './lib.mjs'
import { seedShowcase, VARIANT, withCuratedSidecar } from './seed.mjs'

const take = process.argv[2] ?? 'short'
const SIZE = { width: 1400, height: 876 }
const railPath = [SCENE.railFolder].flat()
const [firstKill] = SCENE.railKills
/** The comment the demo scene starts from: jumping to a comment lands on a whole second. */
const leadIn = SCENE.railComments.findLast((c) => c.atMs <= firstKill * 1000)
/**
 * Seconds from the resume to the demo's sound running again. Measured on a take: with it, the
 * rail's crack is on the beat and its picture a tenth of a second ahead, as the app plays it.
 */
const RESUME_LAG = 0.21
/** Black to app and back, and a title's text coming or going. */
const FADE = 500
const TEXT = 420
/** The speed the take is assembled at. The music is not sped up, so a beat here is longer by it. */
const SPEED = 1.1
const BEAT = (60 / SCENE.musicBpm) * SPEED
/** Soundtrack gain: its quiet opening, from the band's entry on, under the demo's own sound. */
const MUSIC = { opening: 0.8, scene: 0.3, demo: 0.2 }

// The take adds this installation itself, so the copied state starts without it.
seedShowcase({ without: SCENE.addFolder })

const run = async ({ page }) => {
  const rec = new Recorder(page, join(WORK, 'takes', take))
  rec.speed = SPEED
  const d = director(page, rec)
  const tid = (id) => page.getByTestId(id)
  const nav = (id) => tid(`nav-${id}`)
  const view = page.locator('[data-testid="actionbar-play"][data-action="view"]')
  const toggle = tid('replays-timeline-toggle')
  const seekBar = tid('replays-timeline-seek')
  const positionMs = async () => Number(await seekBar.getAttribute('data-position-ms'))
  const footer = tid('actionbar-play').locator('xpath=ancestor::footer')
  const position = async () => ((await tid('replays-timeline-position').textContent()) ?? '').trim()
  const playing = async () =>
    ((await tid('replays-timeline-state').textContent()) ?? '').includes('Playing')
  const seconds = (text) => {
    const m = /(\d+):(\d+)/.exec(text)
    return m ? Number(m[1]) * 60 + Number(m[2]) : -1
  }
  const rest = async (x, y) => {
    await d.sc('cursorTo', x, y, 0)
    await page.mouse.move(x, y)
  }

  // Beat 0 is the first title's text. Cut-out time does not count, so a wait hidden in the black
  // never moves a later beat.
  let beatZero = 0
  const beat = async (n, shiftMs = 0) => {
    const wait = beatZero + n * BEAT + shiftMs / 1000 - rec.tl(rec.now())
    if (wait > 0) await sleep(wait * 1000)
  }
  const spot = async (at, label, target, options) => {
    await beat(at)
    rec.event('spot')
    await d.spot(target, { ...options, label })
  }
  /** A click that sounds on the beat: the cursor arrives early and waits for it. */
  const click = async (at, target, { ms, hold }) => {
    await beat(at, -(ms + 350))
    const point = await d.moveTo(target, ms)
    await beat(at, -90)
    await d.click(point, { ms: 0, hold })
  }

  // Every scene change goes through black, and every wait is cut out while the screen is black,
  // so no cut is ever visible. A feature's title holds three beats; the scene's reveal follows.
  const toBlack = async (at) => {
    await beat(at, -(FADE + 250))
    await d.sc('cardStage', 0)
    await d.sc('card', { rule: false, fadeMs: FADE })
    await sleep(FADE + 100)
  }
  const title = async (at, text) => {
    await d.sc('card', { title: text, titleSize: '96px', rule: false, fadeMs: FADE })
    await beat(at)
    rec.event('title')
    await d.sc('cardStage', 2)
    await beat(at + 3, -(TEXT + 300))
    await d.sc('cardStage', 0)
    await sleep(TEXT + 50)
  }
  const reveal = async (at, level) => {
    await beat(at, -120)
    if (level) rec.event('music', { level, ms: 120 })
    await beat(at)
    await d.sc('card', null)
    await sleep(FADE + 100)
  }

  // --- off the record: boot, overlay, and the dialog ready under the black card ---------------
  await page.addInitScript(installAudioTap)
  await page.reload()
  await tid('home-hero').waitFor({ state: 'visible', timeout: 30_000 })
  await sleep(2500)
  await installOverlay(page)
  await d.sc('card', {
    instant: true,
    kicker: 'For the game that refuses to die',
    title: 'Quake II',
    sub: 'Launcher',
    rule: false,
    ruleUnder: 'kicker',
  })
  await d.sc('cardStage', 0)
  const dialog = page.getByRole('dialog', { name: 'Add existing installation' })
  const detected = dialog.getByText('Detected', { exact: true }).locator('xpath=ancestor::div[2]')
  await page.locator('aside').getByRole('button', { name: 'Add an installation' }).click()
  await page.getByRole('menuitem', { name: /^Add existing installation…/ }).click()
  await dialog.waitFor({ state: 'visible', timeout: 15_000 })
  await dialog.getByRole('button', { name: 'Browse…' }).click()
  await detected.waitFor({ state: 'visible', timeout: 30_000 })
  await dialog.locator('input').last().fill(SCENE.addName)
  await page.evaluate(() => document.activeElement?.blur())
  await rest(1080, 560)
  await d.sc('raise')
  await sleep(1200)

  // --- 0 title -------------------------------------------------------------------------------
  await rec.start()
  rec.mark('intro')
  await sleep(250)
  beatZero = rec.tl(rec.now())
  rec.event('intro')
  rec.event('music', { level: MUSIC.opening, ms: 0 })
  await d.sc('cardStage', 2)
  await beat(3, -(TEXT + 300))
  await d.sc('cardStage', 0)
  await sleep(TEXT + 50)

  // --- 1 add a game --------------------------------------------------------------------------
  rec.mark('add')
  await title(3, 'Installations')
  // The soundtrack's full band comes in exactly here; audio.mjs lines the track up with it.
  await beat(6, -120)
  rec.event('drop', { t: beatZero + 6 * BEAT })
  await reveal(6, MUSIC.scene)
  await spot(7, 'Detected automatically', detected, { pad: 10 })
  const add = dialog.getByRole('button', { name: 'Add installation' })
  const engine = dialog.getByText('Engine executable', { exact: true })
  await spot(8.5, 'Engine & name', [engine, add], { pad: 12 })
  await click(10, add, { ms: 800, hold: 0 })
  // Adding takes a blink, so it stays on the record; the spotlight leaves the moment the dialog
  // closes, or it would rest on an empty spot.
  await dialog.waitFor({ state: 'hidden', timeout: 30_000 })
  await d.spot(footer, { pad: 0, ms: 500, label: 'Ready to play' })

  // --- 2 servers -----------------------------------------------------------------------------
  rec.mark('servers')
  const serverRows = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('[data-testid^="servers-row-"]')]
        .filter((el) => /^servers-row-\d/.test(el.dataset.testid))
        .slice(0, 8)
        .map((el) => ({
          id: el.dataset.testid,
          text: el.textContent ?? '',
          players: Number(/(\d+)\/\d+/.exec(el.textContent ?? '')?.[1] ?? 0),
        })),
    )
  let rows = []
  await toBlack(14)
  await rec.cut(async () => {
    await d.spotOff()
    await nav('servers').click()
    await sleep(600)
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
    rows = await serverRows()
    if (rows.length === 0) throw new Error('the server scan listed no server')
    await rest(760, 112)
    await d.sc('raise')
    await sleep(300)
  })
  await title(14, 'Server browser')
  await reveal(17)
  await spot(18, 'Filters', [tid('servers-filter-search'), tid('servers-filter-max-ping')], {
    pad: 10,
  })
  await spot(
    19.5,
    'Server list',
    [tid('servers-sort-players'), tid(rows[0].id), tid(rows.at(-1).id)],
    { pad: 8 },
  )
  const preferred = rows.find((c) => /opentdm|packetflinger|duel|tdm/i.test(c.text)) ?? rows[0]
  await click(21, tid(preferred.id), { ms: 800, hold: 450 })
  await rec.cut(async () => {
    await tid('servers-detail').waitFor({ state: 'visible', timeout: 15_000 })
    await sleep(2500)
  })
  // The panel runs on behind the action bar; the spotlight ends where the bar begins.
  const detail = await tid('servers-detail').boundingBox()
  const bar = await footer.boundingBox()
  await spot(22, 'Server details', { ...detail, height: bar.y - detail.y - 6 }, { pad: 0 })

  // --- 3 demos -------------------------------------------------------------------------------
  rec.mark('demos')
  let pausedAt = 0
  const leadMark = page.locator(
    `[data-testid="replays-timeline-comment-mark"][data-at-ms="${leadIn.atMs}"]`,
  )
  await toBlack(25)
  await rec.cut(async () => {
    await d.spotOff()
    await nav('replays').click()
    await tid('replays-demo-list').waitFor({ state: 'visible', timeout: 30_000 })
    // The installation is new to the app, so this is a full scan of its demo folders.
    await poll('the demo scan', async () => !(await tid('replays-refresh').isDisabled()), 300_000)
    for (const name of railPath) {
      await tid('replays-folder-name').getByText(name, { exact: true }).dblclick()
      await sleep(700)
    }
    await tid('replays-demo-row').filter({ hasText: SCENE.railDemo }).first().click()
    await sleep(700)
    await view.click()
    await tid('replays-engine-canvas').waitFor({ state: 'visible', timeout: 60_000 })
    await poll('the demo clock to run', async () => seconds(await position()) >= 1, 60_000)
    // Paused under the title, a few seconds before the first rail: the comment's mark jumps there.
    await toggle.click()
    await poll('the demo to pause', async () => !(await playing()), 10_000)
    await leadMark.click()
    await poll(
      'the jump to land',
      async () => Math.abs((await positionMs()) - leadIn.atMs) < 1500,
      20_000,
    )
    await sleep(900)
    if (await playing()) {
      await toggle.click()
      await poll('the demo to pause again', async () => !(await playing()), 10_000)
      await sleep(300)
    }
    pausedAt = (await positionMs()) / 1000
    console.log(`demo paused at ${pausedAt.toFixed(3)}s, first rail at ${firstKill}s`)
    await page.mouse.move(470, 300)
    // The arrow waits in the dimmed part of the view until the timeline's turn.
    await d.sc('cursorTo', 1100, 520, 0)
    await d.sc('raise')
  })
  await title(25, 'Demo viewer')
  // The first rail kill lands on beat 31: the demo runs again exactly as long before that beat
  // as it has left to play until the kill.
  const resumeAt = beatZero + 31 * BEAT - (firstKill - pausedAt) - RESUME_LAG
  const resumed = (async () => {
    await sleep(Math.max(0, resumeAt - rec.tl(rec.now())) * 1000)
    await toggle.evaluate((button) => button.click())
    console.log(`demo resumed at beat ${((rec.tl(rec.now()) - beatZero) / BEAT).toFixed(2)}`)
  })()
  await reveal(28, MUSIC.demo)
  await resumed
  await spot(29, 'Demo player', tid('replays-engine-canvas'), { pad: 6 })
  await spot(35.5, 'Timeline & comments', [seekBar, toggle, tid('replays-timeline-clip')], {
    pad: 6,
  })
  // Resting on a comment's mark opens its text.
  await beat(36.25)
  await d.moveTo(leadMark, 600)

  // --- 4 end card ----------------------------------------------------------------------------
  rec.mark('outro')
  await toBlack(39)
  await rec.cut(async () => {
    await d.spotOff()
    await toggle.click()
    await page.mouse.move(470, 300)
  })
  await d.sc('card', {
    kicker: 'Free · open source · Windows (Linux experimental)',
    title: 'Q2 Launcher',
    sub: '',
    line: 'github.com/Hantsch/q2-launcher',
    foot: 'Now go frag something.',
    rule: false,
    fadeMs: FADE,
  })
  await beat(39)
  rec.event('outro')
  rec.event('music', { level: MUSIC.scene, ms: 150 })
  await d.sc('cardStage', 2)
  await beat(42.75)
  await rec.stop()
  const audio = await page.evaluate(() => window.__scAudio.finish())
  if (audio) {
    writeFileSync(join(rec.dir, 'game.webm'), Buffer.from(audio.base64, 'base64'))
    writeFileSync(join(rec.dir, 'audio.json'), JSON.stringify({ startWall: audio.startWall }))
  } else console.log('NO GAME AUDIO RECORDED')
}

await withCuratedSidecar(
  () =>
    withApp(
      { variant: VARIANT, viewport: SIZE, env: { Q2L_UI_PICK_FOLDER: SCENE.addFolder } },
      run,
    ),
  { sidecar: SCENE.railSidecar, comments: SCENE.railComments, key: 'rail' },
)
