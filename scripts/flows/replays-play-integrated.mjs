// Story 291: Play in the integrated mode runs the demo inside the launcher's stage - no game window
// is launched, the engine gets the installation's game data under `/q2`, the demo plays to its end
// and stays on screen, Stop gives the data back, and a demo whose game data is too large says so.
// The "engine" is the renderer's fake engine (see `replays-integrated-canvas.mjs`),
// whose counters live on `globalThis.__q2lFakeEngine` and whose console on `__q2lEngineConsole()`.
//
// Selectors: `replays-integrated-loading`, `replays-engine-canvas`, `replays-timeline`,
// `replays-timeline-state`, `replays-timeline-stop`, `replays-stage-reason`,
// `actionbar-play[data-action="view"]`.
import { existsSync, readFileSync } from 'node:fs'
import { cp, mkdtemp, open, readdir, rename, rm, stat, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  REPLAYS_INTEGRATED_GZ_DEMO,
  REPLAYS_INTEGRATED_VARIANT,
  REPLAYS_INTEGRATED_ZIP_ENTRY,
  REPLAYS_PLAY_CTF_DEMO,
  writeReplaysIntegratedPlayFixture,
} from '../lib/fixture.mjs'
import { fakeEngineCounters, setFakeDemoLength } from '../lib/fake-engine.mjs'
import { makeFail } from '../lib/flow-common.mjs'
import { openDemos, openFolder, poll, selectDemo, TIMEOUT_MS } from '../lib/replays-copy-in.mjs'

export const variant = REPLAYS_INTEGRATED_VARIANT

let zipped = false

// The size refusal is exercised with a megabyte cap, never by writing a gibibyte.
const DATA_CAP_BYTES = 8 * 1024 ** 2

async function treeBytes(dir) {
  let total = 0
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    total += entry.isDirectory() ? await treeBytes(path) : (await stat(path)).size
  }
  return total
}
let installRoot = ''

export async function setup() {
  const fixture = writeReplaysIntegratedPlayFixture()
  zipped = fixture.zipped
  installRoot = fixture.installRoot
  return { env: { ...fixture.env, Q2L_UI_INTEGRATED_DATA_LIMIT_BYTES: String(DATA_CAP_BYTES) } }
}

const fail = makeFail('replays-play-integrated')

const launchCount = (logPath) =>
  (existsSync(logPath) ? readFileSync(logPath, 'utf8').match(/launching/g) : null)?.length ?? 0

export default async function replaysPlayIntegrated({ page, step, shot }) {
  const { logPath } = await page.evaluate(() => window.q2.invoke('app:getInfo'))
  const play = page.locator('[data-testid="actionbar-play"][data-action="view"]')
  const canvas = page.getByTestId('replays-engine-canvas')
  const timeline = page.getByTestId('replays-timeline')
  const consoleLines = () => page.evaluate(() => window.__q2lEngineConsole?.() ?? [])

  async function playSelected() {
    await poll('Play to be enabled', async () => !(await play.isDisabled()), TIMEOUT_MS)
    await play.click({ timeout: TIMEOUT_MS })
  }

  async function expectFinished(label) {
    await canvas.waitFor({ state: 'visible', timeout: 15_000 })
    await poll(
      `${label}: the timeline to show the demo ended`,
      async () =>
        ((await page.getByTestId('replays-timeline-state').textContent()) ?? '').includes(
          'Finished',
        ),
      15_000,
    )
    if (!(await canvas.isVisible())) fail(`${label}: the picture must stay after the end`)
  }

  async function stop() {
    await page.getByTestId('replays-timeline-stop').click({ timeout: TIMEOUT_MS })
    await canvas.waitFor({ state: 'detached' })
    await timeline.waitFor({ state: 'detached' })
  }

  step('playing the ctf demo shows loading, then the picture')
  await openDemos(page)
  await openFolder(page, 'ctf')
  await selectDemo(page, REPLAYS_PLAY_CTF_DEMO)
  const launchesBefore = launchCount(logPath)
  await page.evaluate(() => {
    window.__q2lSawLoading = false
    window.__q2lFetched = []
    const realFetch = window.fetch.bind(window)
    window.fetch = (input, init) => {
      window.__q2lFetched.push(String(input instanceof Request ? input.url : input))
      return realFetch(input, init)
    }
    // Read from the mutation records, not the DOM afterwards: a fast engine can add and remove the
    // loading text before the observer callback runs.
    const isLoading = (node) =>
      node instanceof Element &&
      (node.matches('[data-testid="replays-integrated-loading"]') ||
        node.querySelector('[data-testid="replays-integrated-loading"]') !== null)
    new MutationObserver((records) => {
      if (records.some((r) => [...r.addedNodes].some(isLoading))) window.__q2lSawLoading = true
    }).observe(document.body, { childList: true, subtree: true })
  })
  // Long enough to hear 10 s of tone, short enough to still end inside expectFinished's window.
  await setFakeDemoLength(page, 14_000)
  await playSelected()
  await canvas.waitFor({ state: 'visible', timeout: 15_000 })
  if (!(await page.evaluate(() => window.__q2lSawLoading))) fail('the loading text never showed')
  await shot('integrated-playing')

  step('the engine plays sound through the web driver; Stop closes the audio output')
  await page
    .waitForFunction(() => (globalThis.__q2lFakeEngine?.mainArgs?.length ?? 0) > 0, null, {
      timeout: 15_000,
    })
    .catch(() => fail('the engine was never started'))
  const soundArgs = ((await fakeEngineCounters(page)).mainArgs[0] ?? []).join(' ')
  for (const part of ['s_driver web', 's_khz 48', 's_volume 0.25', 's_mixahead 0.07'])
    if (!soundArgs.includes(part)) fail(`callMain args lack "${part}": ${soundArgs}`)
  await page
    .waitForFunction(() => (globalThis.__q2lAudio?.consumedFrames ?? 0) >= 8 * 48_000, null, {
      timeout: 30_000,
    })
    .catch(() => {})
  const audio = await page.evaluate(() => ({ ...globalThis.__q2lAudio }))
  if (!(audio.consumedFrames >= 8 * 48_000))
    fail(`the sound consumed too few frames: ${JSON.stringify(audio)}`)
  if (!(audio.underruns <= 1)) fail(`the sound underran: ${JSON.stringify(audio)}`)
  if (!((await fakeEngineCounters(page)).audioTaken > 0)) fail('the engine never handed out sound')

  step('the volume slider is enabled and sets the audio gain')
  const volume = page.getByTestId('replays-timeline-volume')
  if (!(await volume.isEnabled())) fail('the volume slider is disabled in an integrated session')
  await volume.fill('40')
  await poll(
    'the audio gain to follow the slider',
    async () => (await page.evaluate(() => globalThis.__q2lAudio?.gain)) === 0.4,
    TIMEOUT_MS,
  )

  step('after pause, resume and a seek the sound stays in time')
  const toggle = page.getByTestId('replays-timeline-toggle')
  await toggle.click({ timeout: TIMEOUT_MS })
  await poll(
    'the toggle to offer Play once paused',
    async () => (await toggle.getAttribute('aria-label')) === 'Play',
    TIMEOUT_MS,
  )
  await toggle.click({ timeout: TIMEOUT_MS })
  await poll(
    'the toggle to offer Pause once resumed',
    async () => (await toggle.getAttribute('aria-label')) === 'Pause',
    TIMEOUT_MS,
  )
  const seekBar = page.getByTestId('replays-timeline-seek')
  const seekBox = await seekBar.boundingBox()
  if (!seekBox) fail('the seek bar has no box')
  await seekBar.click({
    position: { x: seekBox.width * 0.3, y: seekBox.height / 2 },
    timeout: TIMEOUT_MS,
  })
  await poll(
    'the seek to flush the queued sound',
    async () => ((await page.evaluate(() => globalThis.__q2lAudio?.flushes)) ?? 0) >= 1,
    TIMEOUT_MS,
  )
  const afterSeek = await page.evaluate(() => ({ ...globalThis.__q2lAudio }))
  await poll(
    'the sound to keep playing after the seek',
    async () =>
      ((await page.evaluate(() => globalThis.__q2lAudio?.consumedFrames)) ?? 0) >=
      afterSeek.consumedFrames + 24_000,
    TIMEOUT_MS,
  )
  const settled = await page.evaluate(() => ({ ...globalThis.__q2lAudio }))
  if (!(settled.queuedFrames <= 4800))
    fail(`the sound trails the picture by more than 100 ms: ${JSON.stringify(settled)}`)

  step('the engine got the manifest under /q2, the launcher args and the session cvars')
  const engine = await fakeEngineCounters(page)
  const paths = Object.keys(engine.files)
  if (!paths.some((p) => p.startsWith('/q2/baseq2/') && p.endsWith('.pak')))
    fail(`no base pak under /q2: ${JSON.stringify(paths)}`)
  if (!paths.some((p) => /^\/q2\/ctf\/demos\/_launcher\/.+\.dm2$/.test(p)))
    fail(`the demo is not under demos/_launcher/: ${JSON.stringify(paths)}`)
  const args = (engine.mainArgs[0] ?? []).join(' ')
  for (const part of ['+set basedir /q2', '+set homedir ', '+set game ctf'])
    if (!args.includes(part)) fail(`callMain args lack "${part}": ${args}`)
  for (const [name, value] of [
    ['scr_showpause', '0'],
    ['cl_autopause', '0'],
    ['con_notifylines', '0'],
    ['scr_demobar', '0'],
    ['cl_demowait', '1'],
  ])
    if (engine.cvars[name] !== value)
      fail(`cvar ${name} is ${JSON.stringify(engine.cvars[name])}, not ${value}`)
  if (launchCount(logPath) !== launchesBefore) fail('integrated play must not launch a client')

  step('the demo plays to its end, the picture stays, the console shows no launcher plumbing')
  await expectFinished('ctf demo')
  await shot('integrated-finished')
  const lines = await consoleLines()
  const noisy = lines.filter((l) => l.includes('q2l_') || l.includes('Execing'))
  if (noisy.length) fail(`engine console shows plumbing: ${JSON.stringify(noisy)}`)

  step('Stop brings the placeholder back and releases the data')
  const token = await page.evaluate(() => {
    const urls = window.__q2lFetched.filter((n) => n.includes('/engine-data/'))
    const match = /\/engine-data\/([^/]+)\//.exec(urls[urls.length - 1] ?? '')
    return match ? match[1] : null
  })
  if (!token) fail('no /engine-data/ request was observed')
  await stop()
  await poll(
    'the audio output to be closed',
    async () => (await page.evaluate(() => globalThis.__q2lAudio?.state)) === 'closed',
    TIMEOUT_MS,
  )
  await poll(
    'the old token to answer 404',
    async () =>
      (await page.evaluate((t) => fetch(`/engine-data/${t}/0`).then((r) => r.status), token)) ===
      404,
    TIMEOUT_MS,
  )

  step('leaving Demos while a demo plays frees the engine, its sound and its data')
  await playSelected()
  await canvas.waitFor({ state: 'visible', timeout: 15_000 })
  const leaveToken = await page.evaluate(() => {
    const urls = window.__q2lFetched.filter((n) => n.includes('/engine-data/'))
    const match = /\/engine-data\/([^/]+)\//.exec(urls[urls.length - 1] ?? '')
    return match ? match[1] : null
  })
  if (!leaveToken || leaveToken === token)
    fail('the second Play fetched no fresh /engine-data/ token')
  await page.evaluate(() => {
    globalThis.__q2lFakeEngine.demoPlayMs = 60_000
  })
  await page.getByTestId('nav-home').click({ timeout: TIMEOUT_MS })
  await canvas.waitFor({ state: 'detached' })
  let lastFrames = -1
  let unchangedSamples = 0
  await poll(
    'the engine loop to stop',
    async () => {
      const { frames } = await fakeEngineCounters(page)
      if (frames !== lastFrames) {
        lastFrames = frames
        unchangedSamples = 0
        return false
      }
      unchangedSamples += 1
      return unchangedSamples >= 8
    },
    TIMEOUT_MS,
  )
  await poll(
    'the audio output to be closed after leaving',
    async () => (await page.evaluate(() => globalThis.__q2lAudio?.state)) === 'closed',
    TIMEOUT_MS,
  )
  await poll(
    'the engine instance to be dropped',
    async () => (await page.evaluate(() => globalThis.__q2lEngineLive)) === 0,
    TIMEOUT_MS,
  )
  await poll(
    'the token of the left session to answer 404',
    async () =>
      (await page.evaluate(
        (t) => fetch(`/engine-data/${t}/0`).then((r) => r.status),
        leaveToken,
      )) === 404,
    TIMEOUT_MS,
  )
  await page.evaluate(() => {
    globalThis.__q2lFakeEngine.demoPlayMs = 300
  })
  // Coming back reopens the left demo, paused (story 375); Stop returns to the list.
  await page.getByTestId('nav-replays').click({ timeout: TIMEOUT_MS })
  await canvas.waitFor({ state: 'visible', timeout: 15_000 })
  await stop()
  await openDemos(page)
  await selectDemo(page, REPLAYS_PLAY_CTF_DEMO)
  await playSelected()
  await canvas.waitFor({ state: 'visible', timeout: 15_000 })
  await poll(
    'the canvas to paint after a leave',
    async () => (await fakeEngineCounters(page)).frames > 0,
    TIMEOUT_MS,
  )
  await stop()
  await page.evaluate(() => {
    globalThis.__q2lFakeEngine.demoPlayMs = 300
  })

  step('the next Play starts at the level the slider was left on')
  await playSelected()
  await poll(
    'the volume label to read the remembered level',
    async () =>
      /^40\s*%$/.test(
        ((await page.getByTestId('replays-timeline-volume-label').textContent()) ?? '').trim(),
      ),
    TIMEOUT_MS,
  )
  await expectFinished('ctf demo again')
  await stop()

  step('the .dm2.gz demo plays')
  await page.getByTestId('replays-crumb').first().click({ timeout: TIMEOUT_MS })
  await openFolder(page, 'baseq2')
  await selectDemo(page, REPLAYS_INTEGRATED_GZ_DEMO)
  await playSelected()
  await expectFinished('gz demo')
  if (
    !Object.keys((await fakeEngineCounters(page)).files).some((p) =>
      /^\/q2\/baseq2\/demos\/_launcher\/.+\.dm2\.gz$/.test(p),
    )
  )
    fail(
      `the gz demo is not under demos/_launcher/: ${JSON.stringify(Object.keys((await fakeEngineCounters(page)).files))}`,
    )
  await stop()

  if (!zipped)
    fail(
      'resources/bin/7za.exe is missing - the zip-entry step is mandatory; run `npm run fetch:7za`',
    )
  step('a zip-entry demo plays')
  await openFolder(page, 'pack-integrated.zip')
  await selectDemo(page, REPLAYS_INTEGRATED_ZIP_ENTRY)
  await playSelected()
  await expectFinished('zip-entry demo')
  if (
    !Object.keys((await fakeEngineCounters(page)).files).some((p) =>
      /^\/q2\/baseq2\/demos\/_launcher\/.+\.dm2$/.test(p),
    )
  )
    fail(
      `the zip demo is not under demos/_launcher/: ${JSON.stringify(Object.keys((await fakeEngineCounters(page)).files))}`,
    )
  await stop()
  if (launchCount(logPath) !== launchesBefore) fail('integrated play must not launch a client')

  step('a junctioned mod folder is refused with visible text')
  const ctfDir = join(installRoot, 'ctf')
  const ctfAside = join(installRoot, 'ctf.aside')
  const outside = await mkdtemp(join(tmpdir(), 'q2l-junction-'))
  let swapped = false
  try {
    await cp(ctfDir, outside, { recursive: true })
    await rename(ctfDir, ctfAside)
    swapped = true
    await symlink(outside, ctfDir, 'junction')
    await page.getByTestId('replays-crumb').first().click({ timeout: TIMEOUT_MS })
    await openFolder(page, 'ctf')
    await selectDemo(page, REPLAYS_PLAY_CTF_DEMO)
    await playSelected()
    const junctionReason = page.getByTestId('replays-stage-reason')
    await junctionReason.waitFor({ state: 'visible', timeout: 15_000 })
    const junctionText = (await junctionReason.textContent()) ?? ''
    if (
      !junctionText.includes("can't use ctf") ||
      !junctionText.includes('outside the installation')
    )
      fail(`the junction refusal text is not visible: ${JSON.stringify(junctionText)}`)
    await shot('integrated-junction-refused')
    await page.getByTestId('replays-timeline-stop').click({ timeout: TIMEOUT_MS })
    await junctionReason.waitFor({ state: 'detached' })
  } finally {
    if (swapped) {
      await rm(ctfDir, { recursive: true, force: true })
      await rename(ctfAside, ctfDir)
    }
    await rm(outside, { recursive: true, force: true })
  }

  step('a demo whose game data is too large says so')
  const dataBytes = (await treeBytes(join(installRoot, 'baseq2'))) + (await treeBytes(ctfDir))
  if (dataBytes * 2 > DATA_CAP_BYTES)
    fail(
      `the fixture data (${dataBytes} B) leaves too little margin under the ${DATA_CAP_BYTES} B cap`,
    )
  const padBytes = DATA_CAP_BYTES + 1024 ** 2
  const capMb = Math.ceil(padBytes / 1024 ** 2)
  const pak = join(installRoot, 'baseq2', 'pak1.pak')
  await writeFile(pak, 'x')
  const handle = await open(pak, 'r+')
  await handle.truncate(padBytes)
  await handle.close()
  await page.getByTestId('replays-crumb').first().click({ timeout: TIMEOUT_MS })
  await openFolder(page, 'ctf')
  await selectDemo(page, REPLAYS_PLAY_CTF_DEMO)
  await playSelected()
  const reason = page.getByTestId('replays-stage-reason')
  await reason.waitFor({ state: 'visible', timeout: 15_000 })
  const reasonText = (await reason.textContent()) ?? ''
  const sizeMb = Number(/(\d+)\s*MB/.exec(reasonText)?.[1])
  if (!reasonText.includes('integrated playback') || !(sizeMb >= capMb && sizeMb <= capMb + 1))
    fail(`the reason must name the game data size (${capMb} MB): ${JSON.stringify(reasonText)}`)
  await shot('integrated-too-large')
}
