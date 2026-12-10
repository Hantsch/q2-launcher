// Settings > About lists the third-party components a build ships, each with its licence text and,
// where one exists, a link to its source. Opened files and links go through the harness recorders
// (`ui-harness-revealed.json` for `os.openPath`, `ui-harness-external.json` for `openExternal`).
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { variantUserDataDir } from '../lib/harness.mjs'
import { invoke } from '../lib/flow-common.mjs'
import { FLOW_WAIT_BUDGET_MS } from '../lib/flow-wait-budget.mjs'

const TIMEOUT_MS = FLOW_WAIT_BUDGET_MS
const POLL_INTERVAL_MS = 100

function readRecorded(file) {
  try {
    const parsed = JSON.parse(readFileSync(join(variantUserDataDir('populated'), file), 'utf8'))
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

async function recordedAfter(file, before, description) {
  const deadline = Date.now() + TIMEOUT_MS
  while (Date.now() < deadline) {
    const all = readRecorded(file)
    if (all.length > before) return all.slice(before)
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS))
  }
  throw new Error(`timed out waiting for: ${description}`)
}

export default async function aboutThirdParty({ page, app, step, shot }) {
  step('open Settings > About')
  await page.getByTestId('nav-settings').click({ timeout: TIMEOUT_MS })
  await page.getByTestId('settings-about').waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  const section = page.getByTestId('about-third-party')
  await section.waitFor({ state: 'visible', timeout: TIMEOUT_MS })
  await shot('third-party')

  step('the section lists the shipped components and not the ones this build leaves out')
  const text = (await section.innerText()).toLowerCase()
  for (const name of ['q2pro', 'mediabunny']) {
    if (!text.includes(name)) throw new Error(`expected the section to list ${name}`)
  }
  for (const name of ['aac', 'ffmpeg']) {
    if (text.includes(name)) throw new Error(`expected the section not to mention ${name}`)
  }

  step("Q2PRO's source link goes out to this version's engine source archive")
  const { appVersion } = await invoke(page, 'app:getInfo')
  const windowsBefore = app.windows().length
  const urlsBefore = readRecorded('ui-harness-external.json').length
  await page.getByTestId('about-source-q2pro').click({ timeout: TIMEOUT_MS })
  const urls = await recordedAfter('ui-harness-external.json', urlsBefore, 'the source url')
  const expected = `https://github.com/Hantsch/q2-launcher/releases/download/v${appVersion}/q2pro-engine-source-${appVersion}.tar.gz`
  if (urls.length !== 1 || urls[0] !== expected) {
    throw new Error(`expected ${expected}, got ${JSON.stringify(urls)}`)
  }

  step("Mediabunny's licence text opens its LICENSE file")
  const opened = readRecorded('ui-harness-revealed.json').length
  await page.getByTestId('about-licence-mediabunny').click({ timeout: TIMEOUT_MS })
  const paths = await recordedAfter('ui-harness-revealed.json', opened, 'the licence path')
  const normalised = paths.map((p) => p.replaceAll('\\', '/'))
  if (normalised.length !== 1 || !normalised[0].endsWith('licenses/mediabunny/LICENSE')) {
    throw new Error(`expected licenses/mediabunny/LICENSE, got ${JSON.stringify(paths)}`)
  }
  if (app.windows().length !== windowsBefore) {
    throw new Error('expected neither link to open an app window')
  }

  console.log('about-third-party: components listed, source link and licence text open')
}
