// Seeds the `showcase` variant: a COPY of the real launcher state, so the real one is never touched.
import { createHash } from 'node:crypto'
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'
import { variantUserDataDir } from '../../../scripts/lib/harness.mjs'
import { SCENE, WORK } from './config.mjs'

export const VARIANT = 'showcase'

export function seedShowcase() {
  const real = join(process.env.APPDATA, 'Q2 Launcher')
  const target = variantUserDataDir(VARIANT)
  rmSync(target, { recursive: true, force: true })
  mkdirSync(target, { recursive: true })

  for (const file of ['news-feed.json', 'replays-index.json', 'Hantsch-Q2.cfg']) {
    if (existsSync(join(real, file))) cpSync(join(real, file), join(target, file))
  }
  const images = join(real, 'Cache', 'news-images')
  if (existsSync(images)) cpSync(images, join(target, 'cache', 'news-images'), { recursive: true })

  const state = JSON.parse(readFileSync(join(real, 'state.json'), 'utf8'))
  state.settings.lastRoute = '/home'
  state.downloadFailures = []
  state.replays.modWarning.enabled = false
  const names = { r1q2: 'R1Q2' }
  for (const installation of state.installations) {
    if (names[installation.engineKind]) installation.name = names[installation.engineKind]
    if (installation.name === 'Q2PRO Test') installation.name = 'Q2PRO Full'
  }
  writeFileSync(join(target, 'state.json'), JSON.stringify(state, null, 2))
  return target
}

// --- curated comments for the duel demo -------------------------------------------------------
// Comments live in the demo's sidecar next to the real demo. The run swaps in a curated one and
// puts the original back byte for byte (with its mtime), even after a crashed earlier run.
const DUEL_SIDECAR = SCENE.duelSidecar
export const SEEDED_COMMENTS = [
  { atMs: 72_000, text: 'Opening rush' },
  { atMs: 200_000, text: 'Rail of the match?' },
  { atMs: 470_000, text: "Don't blink" },
]
const sha = (file) => createHash('sha256').update(readFileSync(file)).digest('hex')

export async function withCuratedSidecar(fn) {
  const dir = join(WORK, 'backup')
  mkdirSync(dir, { recursive: true })
  const backup = join(dir, 'duel.dm2.json')
  const meta = join(dir, 'duel.meta.json')
  if (!existsSync(backup)) {
    const info = statSync(DUEL_SIDECAR)
    copyFileSync(DUEL_SIDECAR, backup)
    writeFileSync(meta, JSON.stringify({ atimeMs: info.atimeMs, mtimeMs: info.mtimeMs }))
  }
  writeFileSync(
    DUEL_SIDECAR,
    `${JSON.stringify({ schemaVersion: 1, comments: SEEDED_COMMENTS }, null, 2)}\n`,
  )
  try {
    return await fn()
  } finally {
    const { atimeMs, mtimeMs } = JSON.parse(readFileSync(meta, 'utf8'))
    copyFileSync(backup, DUEL_SIDECAR)
    utimesSync(DUEL_SIDECAR, atimeMs / 1000, mtimeMs / 1000)
    if (sha(backup) === sha(DUEL_SIDECAR)) {
      rmSync(backup)
      rmSync(meta)
      console.log('sidecar restored')
    } else console.log(`SIDECAR NOT RESTORED - original is at ${backup}`)
  }
}
