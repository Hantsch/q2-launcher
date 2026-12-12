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

/** `without`: the root folder of an installation the take adds itself, left out of the copy. */
export function seedShowcase({ without } = {}) {
  const real = join(process.env.APPDATA, 'Q2 Launcher')
  const target = variantUserDataDir(VARIANT)
  rmSync(target, { recursive: true, force: true })
  mkdirSync(target, { recursive: true })

  for (const file of ['news-feed.json', 'replays-index.json', ...SCENE.profiles]) {
    if (existsSync(join(real, file))) cpSync(join(real, file), join(target, file))
  }
  const images = join(real, 'Cache', 'news-images')
  if (existsSync(images)) cpSync(images, join(target, 'cache', 'news-images'), { recursive: true })

  const state = JSON.parse(readFileSync(join(real, 'state.json'), 'utf8'))
  state.settings.lastRoute = '/home'
  state.downloadFailures = []
  state.replays.modWarning.enabled = false
  // The demo scenes film the integrated player, whatever the real launcher was last left on.
  state.replays.playbackMode = 'integrated'
  state.replays.demoVolume = 55
  // The servers scene films the scan the view starts by itself.
  state.servers.scan.autoScanOnOpen = true
  const names = { r1q2: 'R1Q2' }
  for (const installation of state.installations) {
    if (SCENE.installationNames) {
      installation.name = SCENE.installationNames[installation.name] ?? installation.name
      continue
    }
    if (names[installation.engineKind]) installation.name = names[installation.engineKind]
    if (installation.name === 'Q2PRO Test') installation.name = 'Q2PRO Full'
  }
  if (without) {
    const key = (path) => path.replace(/[\\/]+$/, '').toLowerCase()
    const kept = state.installations.filter((i) => key(i.rootPath) !== key(without))
    if (!kept.some((i) => i.id === state.settings.activeInstallationId))
      state.settings.activeInstallationId = kept[0]?.id ?? null
    state.installations = kept
  }
  writeFileSync(join(target, 'state.json'), JSON.stringify(state, null, 2))
  return target
}

// --- curated comments for the duel demo -------------------------------------------------------
// Comments live in the demo's sidecar next to the real demo. The run swaps in a curated one and
// puts the original back byte for byte (with its mtime), even after a crashed earlier run. A demo
// that had no sidecar has none afterwards. A take with another demo names its own sidecar and
// comments, and a `key` of its own for the backup.
export const SEEDED_COMMENTS = [
  { atMs: 72_000, text: 'Opening rush' },
  { atMs: 200_000, text: 'Rail of the match?' },
  { atMs: 470_000, text: "Don't blink" },
]
const sha = (file) => createHash('sha256').update(readFileSync(file)).digest('hex')

export async function withCuratedSidecar(
  fn,
  { sidecar = SCENE.duelSidecar, comments = SEEDED_COMMENTS, key = 'duel' } = {},
) {
  const dir = join(WORK, 'backup')
  mkdirSync(dir, { recursive: true })
  const backup = join(dir, `${key}.dm2.json`)
  const meta = join(dir, `${key}.meta.json`)
  if (!existsSync(meta)) {
    if (existsSync(sidecar)) {
      const info = statSync(sidecar)
      copyFileSync(sidecar, backup)
      writeFileSync(meta, JSON.stringify({ atimeMs: info.atimeMs, mtimeMs: info.mtimeMs }))
    } else writeFileSync(meta, JSON.stringify({ absent: true }))
  }
  writeFileSync(sidecar, `${JSON.stringify({ schemaVersion: 1, comments }, null, 2)}\n`)
  try {
    return await fn()
  } finally {
    const { absent, atimeMs, mtimeMs } = JSON.parse(readFileSync(meta, 'utf8'))
    if (absent) rmSync(sidecar, { force: true })
    else {
      copyFileSync(backup, sidecar)
      utimesSync(sidecar, atimeMs / 1000, mtimeMs / 1000)
    }
    if (absent || sha(backup) === sha(sidecar)) {
      rmSync(backup, { force: true })
      rmSync(meta)
      console.log('sidecar restored')
    } else console.log(`SIDECAR NOT RESTORED - original is at ${backup}`)
  }
}
