// Story 166 D4: e2e proof that the Demos view's console field sends a typed line to the running
// demo. The demo plays in the integrated stage on the renderer's fake engine, which knows only `set`,
// `exec`, `demo`, `disconnect` and `game`: the flow sends `set` lines and reads the fake's cvars
// (`__q2lFakeEngine.cvars`) instead of a command log.
//
// Selectors: `replays-demo-row`, `actionbar-play[data-action="view"]` (story 159), `replays-timeline`,
// `replays-console-{field,input,send,reason}` (`ConsoleCommandField.tsx`).
import {
  REPLAYS_INTEGRATED_VARIANT,
  REPLAYS_PLAY_CTF_DEMO,
  writeReplaysIntegratedFixture,
} from '../lib/fixture.mjs'
import { fakeEngineCounters } from '../lib/fake-engine.mjs'
import { makeFail } from '../lib/flow-common.mjs'
import { openDemos, openFolder, poll } from '../lib/replays-copy-in.mjs'
import { FLOW_WAIT_BUDGET_MS } from '../lib/flow-wait-budget.mjs'

export const variant = REPLAYS_INTEGRATED_VARIANT

const TIMEOUT_MS = FLOW_WAIT_BUDGET_MS

export async function setup() {
  return { env: writeReplaysIntegratedFixture().env }
}

const fail = makeFail('replays-console-command')

export default async function replaysConsoleCommand({ page, step, shot }) {
  const input = page.getByTestId('replays-console-input')
  const reason = page.getByTestId('replays-console-reason')

  step('with no demo playing there is no console field and no no-session text')
  await openDemos(page)
  await openFolder(page, 'ctf')
  if ((await page.getByTestId('replays-console-field').count()) !== 0) {
    throw new Error('replays-console-command: there must be no console field without a session')
  }
  if ((await page.getByText('no demo is playing').count()) !== 0) {
    throw new Error('replays-console-command: the no-session reason must not be rendered')
  }
  await shot('console-no-session')

  step('start playback on the fake engine')
  await page
    .getByTestId('replays-demo-row')
    .filter({ hasText: REPLAYS_PLAY_CTF_DEMO })
    .first()
    .click({ timeout: TIMEOUT_MS })
  const play = page.locator('[data-testid="actionbar-play"][data-action="view"]')
  await play.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  await play.click({ timeout: TIMEOUT_MS })
  await page.getByTestId('replays-timeline').waitFor({ state: 'visible', timeout: 15_000 })
  await input.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  if (await input.isDisabled())
    throw new Error('replays-console-command: the field must be enabled while a demo plays')

  step('a typed line is executed once by the engine and the field clears')
  await input.focus()
  await page.keyboard.type('set q2l_flow 110')
  await page.keyboard.press('Enter')
  await poll(
    'the engine to run the line',
    async () => (await fakeEngineCounters(page)).cvars.q2l_flow === '110',
    TIMEOUT_MS,
  )
  if ((await input.inputValue()) !== '')
    throw new Error('replays-console-command: the field must clear after a send')
  await shot('console-sent')

  step('a line with a non-ASCII character is refused with a visible reason and nothing is sent')
  await input.focus()
  await page.keyboard.type('set q2l_flow héllo')
  await page.keyboard.press('Enter')
  await reason.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  if ((await fakeEngineCounters(page)).cvars.q2l_flow !== '110')
    fail('a refused line must reach no engine command')
  if ((await input.inputValue()) === '')
    throw new Error('replays-console-command: a refused line must stay in the field')
  await shot('console-refused')

  step('stopping the demo hides the console field')
  await page.getByTestId('replays-timeline-stop').click({ timeout: TIMEOUT_MS })
  await page.getByTestId('replays-timeline').waitFor({ state: 'detached', timeout: 10_000 })
  await page.getByTestId('replays-console-field').waitFor({ state: 'hidden', timeout: TIMEOUT_MS })
}
