// An MVD2 demo plays in the integrated mode like a DM2: no engine-mode refusal, the picture shows,
// pause, +-5 s, a click seek and the speed act on the engine, and the player picker, the previous
// and next buttons and the player keys 1 and 2 (also in cinema) switch the watched player. The "engine" is the
// renderer's fake engine (`__q2lFakeEngine`): a `.mvd2` name makes it report two players,
// `FlowPlayer` and `FlowRival`. The watched player is remembered with the last demo: leaving Demos
// and coming back reloads the demo and watches that player again.
//
// Selectors: `replays-engine-canvas`, `replays-timeline-{state,toggle,back,forward,seek,speed,pov,stop}`,
// `replays-timeline-pov-{previous,next,keys,<clientNum>}`, `cinema-root[data-mode]`, `replays-timeline-cinema`,
// `replays-timeline-fullscreen`, `cinema-pov{,-previous,-next,-<clientNum>}`, `replays-live-info`. The picker follows the roster the engine reports: a player who joins is listed,
// one who leaves is dropped, and a watched player who leaves is no longer marked or named.
import {
  REPLAYS_INTEGRATED_VARIANT,
  REPLAYS_PLAY_MVD2_DEMO,
  writeReplaysIntegratedFixture,
  writeReplaysPlayMvd2Fixture,
} from '../lib/fixture.mjs'
import {
  fakeEngineCounters,
  setFakeDemoLength,
  setFakePlayers,
  setFakeRoster,
} from '../lib/fake-engine.mjs'
import { makeFail } from '../lib/flow-common.mjs'
import { variantUserDataDir } from '../lib/harness.mjs'
import { waitForStateJson } from '../lib/state-json.mjs'
import { openDemos, openFolder, poll, selectDemo, TIMEOUT_MS } from '../lib/replays-copy-in.mjs'

export const variant = REPLAYS_INTEGRATED_VARIANT

export async function setup() {
  const fixture = writeReplaysPlayMvd2Fixture(
    REPLAYS_INTEGRATED_VARIANT,
    writeReplaysIntegratedFixture,
  )
  return { env: fixture.env }
}

const fail = makeFail('replays-play-mvd2-integrated')

export default async function replaysPlayMvd2Integrated({ page, step, shot }) {
  const play = page.locator('[data-testid="actionbar-play"][data-action="view"]')
  const canvas = page.getByTestId('replays-engine-canvas')
  const state = page.getByTestId('replays-timeline-state')
  const engineState = () => page.evaluate(() => ({ ...globalThis.__q2lFakeEngine.state }))
  const positionMs = () => page.evaluate(() => globalThis.__q2lFakeEngine.positionMs)

  step('an MVD2 demo plays in integrated mode with no engine-mode refusal')
  await openDemos(page)
  await openFolder(page, 'baseq2')
  await selectDemo(page, REPLAYS_PLAY_MVD2_DEMO)
  await poll('Play to be enabled', async () => !(await play.isDisabled()), TIMEOUT_MS)
  if ((await page.getByText('MVD2 demos play in engine mode').count()) !== 0)
    fail('the engine-mode refusal text is still shown for an MVD2 demo')
  await setFakeDemoLength(page, 600_000)
  await play.click({ timeout: TIMEOUT_MS })
  await canvas.waitFor({ state: 'visible', timeout: 15_000 })
  if ((await page.getByText('MVD2 demos play in engine mode').count()) !== 0)
    fail('the engine-mode refusal text appeared while playing')
  await poll('the demo clock to run', async () => (await positionMs()) > 0, 15_000)
  await shot('mvd2-integrated-playing')

  step('pause, +-5 s, a click seek and the speed act on the engine')
  await page.getByTestId('replays-timeline-toggle').click({ timeout: TIMEOUT_MS })
  await poll('the engine to be paused', async () => (await engineState()).paused === 1, TIMEOUT_MS)
  await poll(
    'the timeline to show the pause',
    async () => !((await state.textContent()) ?? '').includes('Playing'),
    TIMEOUT_MS,
  )
  const seekBar = page.getByTestId('replays-timeline-seek')
  const durationS = Number(await seekBar.getAttribute('aria-valuemax'))
  if (!(durationS > 30)) fail(`the seek bar has no usable duration (${durationS})`)
  const box = await seekBar.boundingBox()
  if (!box) fail('the seek bar has no box')
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await poll(
    'the click seek to reach the engine',
    async () => Math.abs((await positionMs()) - (durationS * 1000) / 2) < 2_000,
    TIMEOUT_MS,
  )
  const before = await positionMs()
  await page.getByTestId('replays-timeline-forward').click({ timeout: TIMEOUT_MS })
  await poll(
    'forward 5 s',
    async () => Math.abs((await positionMs()) - (before + 5_000)) < 1_000,
    TIMEOUT_MS,
  )
  await page.getByTestId('replays-timeline-back').click({ timeout: TIMEOUT_MS })
  await poll('back 5 s', async () => Math.abs((await positionMs()) - before) < 1_000, TIMEOUT_MS)
  await page.getByTestId('replays-timeline-speed').selectOption('0.5', { timeout: TIMEOUT_MS })
  await poll(
    'the engine speed to be 0.5',
    async () => (await engineState()).speed === 0.5,
    TIMEOUT_MS,
  )
  await page.getByTestId('replays-timeline-speed').selectOption('1', { timeout: TIMEOUT_MS })
  await page.getByTestId('replays-timeline-toggle').click({ timeout: TIMEOUT_MS })
  await poll('the engine to resume', async () => (await engineState()).paused === 0, TIMEOUT_MS)

  step('the player picker switches the watched player')
  const liveInfo = page.getByTestId('replays-live-info')
  await poll(
    'the first player to be watched',
    async () => ((await liveInfo.textContent()) ?? '').includes('FlowPlayer'),
    TIMEOUT_MS,
  )
  await page.getByTestId('replays-timeline-pov').click({ timeout: TIMEOUT_MS })
  await page.getByTestId('replays-timeline-pov-1').click({ timeout: TIMEOUT_MS })
  await poll(
    'the watched player to be FlowRival',
    async () => ((await liveInfo.textContent()) ?? '').includes('FlowRival'),
    TIMEOUT_MS,
  )
  const calls = (await fakeEngineCounters(page)).bridgeCalls
  if (!calls.some((c) => c[0] === 'q2l_set_pov' && c[1] === 1))
    fail(`the engine never got q2l_set_pov 1: ${JSON.stringify(calls)}`)
  await shot('mvd2-integrated-pov')

  const setPovCalls = async () =>
    (await fakeEngineCounters(page)).bridgeCalls.filter((c) => c[0] === 'q2l_set_pov')
  // Waits for a new q2l_set_pov, not just the old one still being the last: the roster has two players.
  async function switchesTo(what, name, clientNum, trigger) {
    const before = (await setPovCalls()).length
    await trigger()
    await poll(
      `${what} to watch ${name}`,
      async () => {
        const sent = await setPovCalls()
        return (
          sent.length > before &&
          sent.at(-1)[1] === clientNum &&
          ((await liveInfo.textContent()) ?? '').includes(name)
        )
      },
      TIMEOUT_MS,
    )
  }

  step('the next and previous buttons and the [ ] keys switch the watched player and wrap')
  await switchesTo('the next button', 'FlowPlayer', 0, () =>
    page.getByTestId('replays-timeline-pov-next').click({ timeout: TIMEOUT_MS }),
  )
  await page.getByTestId('replays-timeline-pov').click({ timeout: TIMEOUT_MS })
  const watched = await page
    .getByTestId('replays-timeline-pov-0')
    .getAttribute('aria-checked', { timeout: TIMEOUT_MS })
  if (watched !== 'true') fail(`the picker does not mark FlowPlayer as watched (${watched})`)
  await page.keyboard.press('Escape')
  await switchesTo('the previous button', 'FlowRival', 1, () =>
    page.getByTestId('replays-timeline-pov-previous').click({ timeout: TIMEOUT_MS }),
  )
  await switchesTo('2', 'FlowPlayer', 0, () => page.keyboard.press('2'))
  await switchesTo('1', 'FlowRival', 1, () => page.keyboard.press('1'))
  const keyHint = (await page.getByTestId('replays-timeline-pov-keys').textContent()) ?? ''
  if (keyHint.trim() !== 'Switch player: 1 previous · 2 next')
    fail(`the key hint does not name the player keys: ${keyHint}`)

  step('the next player key in cinema switches the watched player')
  await page.getByTestId('replays-timeline-cinema').click({ timeout: TIMEOUT_MS })
  await page
    .locator('[data-testid="cinema-root"][data-mode="cinema"]')
    .waitFor({ state: 'attached', timeout: TIMEOUT_MS })
  await switchesTo('2', 'FlowPlayer', 0, () => page.keyboard.press('2'))

  // The bar fades after a moment without input and then takes no clicks: a mouse move brings it back.
  const cinemaRoot = page.getByTestId('cinema-root')
  const showBar = () => cinemaRoot.hover({ timeout: TIMEOUT_MS })
  const clickInBar = async (id) => {
    await showBar()
    await page.getByTestId(id).click({ timeout: TIMEOUT_MS })
  }

  step("the cinema bar's previous, picker and next switch the watched player")
  await switchesTo('the cinema next button', 'FlowRival', 1, () => clickInBar('cinema-pov-next'))
  await switchesTo('the cinema previous button', 'FlowPlayer', 0, () =>
    clickInBar('cinema-pov-previous'),
  )
  await clickInBar('cinema-pov')
  await switchesTo('the cinema picker', 'FlowRival', 1, () =>
    page.getByTestId('cinema-pov-1').click({ timeout: TIMEOUT_MS }),
  )
  // A checkable picker item leaves the menu open, so the mark is read without reopening it.
  const cinemaWatched = await page
    .getByTestId('cinema-pov-1')
    .getAttribute('aria-checked', { timeout: TIMEOUT_MS })
  if (cinemaWatched !== 'true')
    fail(`the cinema picker does not mark FlowRival as watched (${cinemaWatched})`)
  await page.keyboard.press('Escape')
  await page
    .locator('[data-testid="cinema-root"][data-mode="cinema"]')
    .waitFor({ state: 'attached', timeout: TIMEOUT_MS })
  await page.getByTestId('cinema-pov-1').waitFor({ state: 'detached', timeout: TIMEOUT_MS })

  step('a player switched in cinema stays watched after leaving cinema')
  const povCallsInCinema = (await setPovCalls()).length
  await page.keyboard.press('Escape')
  await cinemaRoot.waitFor({ state: 'detached', timeout: TIMEOUT_MS })
  if (!((await liveInfo.textContent()) ?? '').includes('FlowRival'))
    fail('the strip does not name FlowRival after leaving cinema')
  const povCallsAfter = await setPovCalls()
  if (povCallsAfter.length !== povCallsInCinema || povCallsAfter.at(-1)[1] !== 1)
    fail(`leaving cinema changed the watched player: ${JSON.stringify(povCallsAfter)}`)
  await page.getByTestId('replays-timeline-pov').click({ timeout: TIMEOUT_MS })
  const stripWatched = await page
    .getByTestId('replays-timeline-pov-1')
    .getAttribute('aria-checked', { timeout: TIMEOUT_MS })
  if (stripWatched !== 'true') fail(`the strip picker does not mark FlowRival (${stripWatched})`)
  await page.keyboard.press('Escape')

  step("the fullscreen bar's next switches the watched player")
  await page.getByTestId('replays-timeline-fullscreen').click({ timeout: TIMEOUT_MS })
  await page
    .locator('[data-testid="cinema-root"][data-mode="fullscreen"]')
    .waitFor({ state: 'attached', timeout: TIMEOUT_MS })
  await switchesTo('the fullscreen next button', 'FlowPlayer', 0, () =>
    clickInBar('cinema-pov-next'),
  )
  await page.keyboard.press('Escape')
  await cinemaRoot.waitFor({ state: 'detached', timeout: TIMEOUT_MS })

  step('the picker lists only the players the engine reports, as they join and leave')
  const player = { clientNum: 0, name: 'FlowPlayer' }
  const rival = { clientNum: 1, name: 'FlowRival' }
  const late = { clientNum: 2, name: 'FlowLate' }
  const pov = page.getByTestId('replays-timeline-pov')
  await setFakeRoster(page, [player, rival, late])
  await pov.click({ timeout: TIMEOUT_MS })
  await page
    .getByTestId('replays-timeline-pov-2')
    .waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  await page.getByTestId('replays-timeline-pov-1').click({ timeout: TIMEOUT_MS })
  await poll(
    'FlowRival to be watched',
    async () => ((await liveInfo.textContent()) ?? '').includes('FlowRival'),
    TIMEOUT_MS,
  )
  await setFakeRoster(page, [player, late], null)
  await poll(
    'the picker to drop FlowRival and mark nobody',
    async () => {
      if ((await page.getByTestId('replays-timeline-pov-0').count()) === 0)
        await pov.click({ timeout: TIMEOUT_MS })
      return (
        (await page.getByTestId('replays-timeline-pov-1').count()) === 0 &&
        (await page.getByTestId('replays-timeline-pov-2').count()) === 1 &&
        (await page
          .locator('[data-testid^="replays-timeline-pov-"][aria-checked="true"]')
          .count()) === 0 &&
        !((await liveInfo.textContent()) ?? '').includes('FlowRival')
      )
    },
    TIMEOUT_MS,
  )
  await page.keyboard.press('Escape')
  await shot('mvd2-integrated-roster-follows')
  await setFakeRoster(page, [player, rival], player)

  step('the watched player comes back with the demo')
  await switchesTo('the next button', 'FlowRival', 1, () =>
    page.getByTestId('replays-timeline-pov-next').click({ timeout: TIMEOUT_MS }),
  )
  await waitForStateJson(
    variantUserDataDir(REPLAYS_INTEGRATED_VARIANT),
    (doc) => doc.replays?.lastDemo?.povClientNum === 1,
    "state.json's replays.lastDemo to remember player 1",
    { timeoutMs: TIMEOUT_MS },
  )
  const sentBeforeLeaving = (await setPovCalls()).length
  await page.getByTestId('nav-home').click({ timeout: TIMEOUT_MS })
  await canvas.waitFor({ state: 'detached', timeout: TIMEOUT_MS })
  await page.getByTestId('nav-replays').click({ timeout: TIMEOUT_MS })
  await canvas.waitFor({ state: 'visible', timeout: 15_000 })
  await poll(
    'the reloaded demo to be told to watch player 1',
    async () => {
      const sent = await setPovCalls()
      return sent.length > sentBeforeLeaving && sent.at(-1)[1] === 1
    },
    TIMEOUT_MS,
  )
  await shot('mvd2-integrated-pov-restored')
  step("next and previous visit every player once in the picker's order")
  await setFakePlayers(page, [
    { clientNum: 5, name: 'FlowE' },
    { clientNum: 0, name: 'FlowPlayer' },
    { clientNum: 3, name: 'FlowC' },
    { clientNum: 1, name: 'FlowRival' },
  ])
  await pov.click({ timeout: TIMEOUT_MS })
  await page
    .getByTestId('replays-timeline-pov-5')
    .waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  const items = await page.locator('[data-testid^="replays-timeline-pov-"][aria-checked]').all()
  const order = []
  let start = -1
  for (const item of items) {
    const id = (await item.getAttribute('data-testid')).slice('replays-timeline-pov-'.length)
    if (!/^\d+$/.test(id)) continue
    if ((await item.getAttribute('aria-checked')) === 'true') start = order.length
    order.push(Number(id))
  }
  await page.keyboard.press('Escape')
  if (order.length !== 4) fail(`the picker does not list four players: ${JSON.stringify(order)}`)
  if (start < 0) fail('the picker marks no watched player')
  const names = { 0: 'FlowPlayer', 1: 'FlowRival', 3: 'FlowC', 5: 'FlowE' }
  for (const [button, dir] of [
    ['replays-timeline-pov-next', 1],
    ['replays-timeline-pov-previous', -1],
  ]) {
    const visited = []
    for (let i = 1; i <= 4; i++) {
      const clientNum = order[(start + dir * i + 8) % 4]
      await switchesTo(`${button} press ${i}`, names[clientNum], clientNum, () =>
        page.getByTestId(button).click({ timeout: TIMEOUT_MS }),
      )
      visited.push(clientNum)
    }
    const expected = [1, 2, 3, 4].map((i) => order[(start + dir * i + 8) % 4])
    if (JSON.stringify(visited) !== JSON.stringify(expected) || visited[3] !== order[start])
      fail(`${button} did not cycle the picker's order ${JSON.stringify(order)}: ${visited}`)
  }

  await page.getByTestId('replays-timeline-stop').click({ timeout: TIMEOUT_MS })
  await canvas.waitFor({ state: 'detached', timeout: 10_000 })
}
