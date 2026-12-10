// Screenshots the dev-only design reference (docs/design/README.md#the-reference): every screen
// `design.html` lists, at the app's two window sizes, into .ui-verify/screenshots/design/. Runs the
// dev build offscreen like ui:verify, against the throwaway `empty` fixture.
//
// Usage: node scripts/design-reference.mjs [--screens=a,b] [--list]
//   (npm run design:reference -- --screens=browser,dialog-confirm)
// Exit 1 when a screen does not render or the page logs an error.
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { writeFixture } from './lib/fixture.mjs'
import { HarnessError, ensureBuild, resize, withApp } from './lib/harness.mjs'
import { UI_VERIFY_ROOT } from './lib/paths.mjs'

/** The app's default and minimum window (src/shared/constants.ts), the widths screens.mjs uses. */
const VIEWPORTS = [
  { width: 1280, height: 800 },
  { width: 940, height: 620 },
]
const PAGE = 'q2launcher://app/design.html'
const OUT_DIR = join(UI_VERIFY_ROOT, 'screenshots', 'design')

async function open(page, id) {
  await page.goto(`${PAGE}#${id}`)
  // A fresh document per screen: nothing one screen pushed into the store leaks into the next.
  await page.reload()
  await page.waitForSelector(`html[data-reference-ready="${id || 'index'}"]`, { timeout: 15_000 })
}

/** Height of the tallest scroll container's content, for a screen taller than the window. */
function contentHeight(page) {
  return page.evaluate(() =>
    Math.max(
      document.documentElement.scrollHeight,
      ...[...document.querySelectorAll('#root *')]
        .filter((el) => getComputedStyle(el).overflowY === 'auto')
        .map((el) => el.scrollHeight),
    ),
  )
}

async function main() {
  const args = process.argv.slice(2)
  const only = args
    .find((a) => a.startsWith('--screens='))
    ?.slice('--screens='.length)
    .split(',')
    .filter(Boolean)

  // The reference ships only in a development build, which ensureBuild() guarantees.
  ensureBuild()
  writeFixture('empty')
  mkdirSync(OUT_DIR, { recursive: true })

  const failures = []
  await withApp({ variant: 'empty', viewport: VIEWPORTS[0] }, async ({ app, page, log }) => {
    await open(page, '')
    const listed = await page.$$eval('[data-reference-id]', (links) =>
      links.map((a) => ({ id: a.dataset.referenceId, tall: a.dataset.referenceTall === 'true' })),
    )
    if (args.includes('--list')) {
      for (const screen of listed) console.log(`${screen.id}${screen.tall ? ' (tall)' : ''}`)
      return
    }
    const unknown = (only ?? []).filter((id) => !listed.some((s) => s.id === id))
    if (unknown.length > 0)
      throw new HarnessError(
        `unknown screen(s) ${unknown.join(', ')} - known: ${listed.map((s) => s.id).join(', ')}`,
      )

    for (const screen of listed.filter((s) => !only || only.includes(s.id))) {
      for (const viewport of screen.tall ? [VIEWPORTS[0]] : VIEWPORTS) {
        const before = log.failures.length
        await resize(app, viewport)
        await open(page, screen.id)
        let label = `${viewport.width}x${viewport.height}`
        if (screen.tall) {
          await resize(app, { width: viewport.width, height: await contentHeight(page) })
          label = `${viewport.width}xfull`
        }
        const file = join(OUT_DIR, `${screen.id}@${label}.png`)
        await page.screenshot({ path: file })
        const fresh = log.failures.slice(before)
        console.log(`  ${screen.id}@${label} — ${fresh.length === 0 ? 'written' : 'ERROR'}`)
        for (const failure of fresh) failures.push(`${screen.id}@${label}: ${failure}`)
      }
    }
  })

  if (failures.length > 0) {
    for (const failure of failures) console.error(failure)
    process.exitCode = 1
    return
  }
  console.log(`design reference: ${OUT_DIR}`)
}

try {
  await main()
} catch (error) {
  console.error(error instanceof HarnessError ? error.message : error)
  process.exitCode = 1
}
