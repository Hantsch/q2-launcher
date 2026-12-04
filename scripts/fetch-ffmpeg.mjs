// Vendors a pinned BtbN GPL ffmpeg build into `resources/bin/` for the export fallback. Run by
// hand: `npm run fetch:ffmpeg`. Idempotent: exits if the target binary already exists.
// The GPL build (libx264) is never packaged or distributed; it is kept out of every package:* script.
// The archive's SHA-256 is verified before anything is extracted, so a tampered or truncated
// download never yields a binary. (story 313)
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const BASE_URL =
  'https://github.com/FFmpeg-Builds/FFmpeg-Builds/releases/download/autobuild-2026-12-03-12-48'

export const PINS = {
  win32: {
    archive: 'ffmpeg-n8.1.4-win64-gpl-8.1.zip',
    sha256: 'c20a76695d3f14e1a2fb5923782522d58ebda1937ec97c077ae39a5b388aa517',
    member: 'ffmpeg-n8.1.4-win64-gpl-8.1/bin/ffmpeg.exe',
    binary: 'ffmpeg.exe',
    tarFlags: '-xf',
  },
  linux: {
    archive: 'ffmpeg-n8.1.4-linux64-gpl-8.1.tar.xz',
    sha256: 'e832b4561680cc0980dbeac8f02c6dcdb5a1a5f97ae8f9ea689df280603bc826',
    member: 'ffmpeg-n8.1.4-linux64-gpl-8.1/bin/ffmpeg',
    binary: 'ffmpeg',
    tarFlags: '-xJf',
  },
}

const DEFAULT_BIN_DIR = join(fileURLToPath(new URL('..', import.meta.url)), 'resources', 'bin')

async function defaultDownload(url, destination) {
  const response = await fetch(url)
  if (!response.ok)
    throw new Error(`HTTP ${response.status} ${response.statusText} fetching ${url}`)
  await writeFile(destination, new Uint8Array(await response.arrayBuffer()))
}

/** Extracts only `pin.member` into `tmpDir`, keeping its path inside the archive. */
function defaultExtract(archivePath, tmpDir, pin) {
  execFileSync('tar', [pin.tarFlags, archivePath, '-C', tmpDir, pin.member], { stdio: 'inherit' })
}

/** Resolves true when vendored, false when it was already present; rejects on any failure. */
export async function fetchFfmpeg({
  platform = process.platform,
  binDir = DEFAULT_BIN_DIR,
  download = defaultDownload,
  extract = defaultExtract,
  pin = platform === 'win32' ? PINS.win32 : PINS.linux,
} = {}) {
  const target = join(binDir, pin.binary)
  if (existsSync(target)) return false

  const tmpDir = join(binDir, '.fetch-ffmpeg-tmp')
  mkdirSync(tmpDir, { recursive: true })
  try {
    const archivePath = join(tmpDir, pin.archive)
    await download(`${BASE_URL}/${pin.archive}`, archivePath)
    const actual = createHash('sha256').update(readFileSync(archivePath)).digest('hex')
    if (actual !== pin.sha256) {
      throw new Error(`sha256 mismatch for ${pin.archive}: expected ${pin.sha256}, got ${actual}`)
    }
    await extract(archivePath, tmpDir, pin)
    renameSync(join(tmpDir, ...pin.member.split('/')), target)
    if (platform !== 'win32') chmodSync(target, 0o755)
    writeFileSync(
      join(binDir, 'ffmpeg-LICENSE.txt'),
      `GPL build (libx264) - not for distribution, L5 open\nBtbN FFmpeg-Builds ${pin.archive}\nSource: ${BASE_URL}/${pin.archive}\nSHA-256: ${pin.sha256}\n`,
    )
    return true
  } finally {
    rmSync(tmpDir, { recursive: true, force: true })
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  fetchFfmpeg()
    .then((fetched) => console.log(fetched ? 'vendored ffmpeg' : 'already vendored'))
    .catch((error) => {
      console.error(error instanceof Error ? error.message : error)
      process.exitCode = 1
    })
}
