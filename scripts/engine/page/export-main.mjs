// Electron main for one export of `npm run test:engine` (the aac-tiers and av-sync cases): serves
// the export page and its bundled encoder, writes the MP4 to Q2L_EXPORT_OUT and the page's notes on
// the run to Q2L_EXPORT_META, or exits 0 with no file when the tier cannot run on this host. With
// Q2L_EXPORT_PCM it also decodes the file's audio in the same page and writes it there as mono
// float32. With tier `ffmpeg` the page pushes a Matroska stream over real IPC to createFfmpegExport
// (bundled from src/main, Q2L_EXPORT_FFMPEG_MODULE) instead, and ffmpeg writes OUT. Started by scripts/engine/test-engine.mjs. (story 306, story 307)

import { readFileSync, writeFileSync } from 'node:fs'
import { ipcMain } from 'electron'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { startEngineWindow } from '../../../spikes/lib/engine-window.mjs'
import { REPO_ROOT } from '../data.mjs'
import { GOLDEN_SETUP } from '../golden.mjs'
import { decodeAudioMono } from '../../lib/mp4-probe.mjs'

const PAGE_DIR = dirname(fileURLToPath(import.meta.url))
const {
  Q2L_AUDIO_DEMO: DEMO,
  Q2L_EXPORT_CONFIG: EXPORT_CONFIG,
  Q2L_EXPORT_OUT: OUT,
  Q2L_EXPORT_META: META,
  Q2L_EXPORT_PCM: PCM,
  Q2L_EXPORT_CODEC: CODEC,
  Q2L_EXPORT_FFMPEG_MODULE: FFMPEG_MODULE,
  Q2L_EXPORT_FFMPEG_BIN: FFMPEG_BIN,
} = process.env
const HARD_TIMEOUT_MS = 300_000

let exportConfig
try {
  exportConfig = JSON.parse(EXPORT_CONFIG ?? '')
} catch {
  exportConfig = null
}
const valid =
  DEMO &&
  /^[\w-]+$/.test(DEMO) &&
  ['native', 'polyfill', 'auto', 'ffmpeg'].includes(exportConfig?.tier) &&
  typeof exportConfig?.label === 'string' &&
  OUT &&
  META &&
  CODEC
if (!valid) {
  console.error('test:engine: start it through scripts/engine/test-engine.mjs')
  process.exit(2)
}
const LABEL = exportConfig.label
const FFMPEG_TIER = exportConfig.tier === 'ffmpeg'
if (FFMPEG_TIER && !(FFMPEG_MODULE && FFMPEG_BIN)) {
  console.error('test:engine: the ffmpeg tier needs the bundled export module and the binary')
  process.exit(2)
}

const layout = JSON.parse(readFileSync(join(REPO_ROOT, 'engine', 'q2l_state_layout.json'), 'utf8'))
const CONFIG = JSON.stringify({
  ...exportConfig,
  demo: DEMO,
  demoStateOffset: layout.fields.demo_state.offset,
  positionOffset: layout.fields.position_ms.offset,
  seekingOffset: layout.fields.seeking.offset,
  canvasWidth: GOLDEN_SETUP.width,
  canvasHeight: GOLDEN_SETUP.height,
})

// The page side of decodeAudioMono: Electron's webContents in the shape of a Playwright page.
const pageOf = (win) => ({
  evaluate: (fn, arg) =>
    win.webContents.executeJavaScript(`(${fn.toString()})(${JSON.stringify(arg)})`, true),
})

async function writeResult(msg) {
  writeFileSync(OUT, Buffer.from(msg.base64, 'base64'))
  writeFileSync(META, `${JSON.stringify(msg.meta ?? {}, null, 2)}\n`)
  if (msg.rawBase64) writeFileSync(`${OUT}.raw.s16`, Buffer.from(msg.rawBase64, 'base64'))
  if (PCM) {
    const mono = await decodeAudioMono(pageOf(engineWindow.getWindow()), OUT)
    writeFileSync(PCM, Buffer.from(mono.pcm.buffer, mono.pcm.byteOffset, mono.pcm.byteLength))
    writeFileSync(
      `${PCM}.json`,
      `${JSON.stringify({ sampleRate: mono.sampleRate, firstTimestampUs: mono.firstTimestampUs }, null, 2)}\n`,
    )
  }
}

let finished = false
function finish(code, lines = []) {
  if (finished) return
  finished = true
  for (const line of lines) console.error(`test:engine: ${line}`)
  engineWindow.exit(code)
}

function onReport(msg) {
  switch (msg.type) {
    case 'csp':
      finish(1, [`${LABEL}: CSP violation: ${msg.directive} ${msg.blockedURI}`])
      break
    case 'log':
      console.log(`[engine] ${msg.text}`)
      break
    case 'error':
      finish(1, [`${LABEL}: page error: ${msg.message}`])
      break
    case 'skip':
      console.log(`test:engine: ${LABEL}: skipped - ${msg.reason}`)
      finish(0)
      break
    case 'done':
      writeFileSync(META, `${JSON.stringify(msg.meta ?? {}, null, 2)}\n`)
      finish(0)
      break
    case 'file':
      writeResult(msg).then(
        () => finish(0),
        (error) => finish(1, [`${LABEL}: writing the result failed: ${error.stack ?? error}`]),
      )
      break
  }
}

// The product's own service behind the page's push over IPC; the same switches enable it there.
if (FFMPEG_TIER) {
  const { createFfmpegExport, nodeExportFfmpegFs, nodeFfmpegSpawn } = await import(
    pathToFileURL(FFMPEG_MODULE).href
  )
  const service = createFfmpegExport({
    spawn: nodeFfmpegSpawn,
    fs: nodeExportFfmpegFs,
    binaryPath: FFMPEG_BIN,
    enabled: process.env.Q2L_EXPORT_FFMPEG === '1',
    log: (message) => console.error(`test:engine: ${message}`),
  })
  const fromPage = (event) => event.sender === engineWindow.getWindow()?.webContents
  const guarded =
    (run) =>
    async (event, ...rest) =>
      fromPage(event) ? run(...rest) : { ok: false, error: { key: 'unexpected sender' } }
  ipcMain.handle(
    'export-ffmpeg:open',
    guarded((params) => service.open(OUT, params)),
  )
  ipcMain.handle(
    'export-ffmpeg:push',
    guarded(({ handle, seq, bytes }) => service.push(handle, seq, bytes)),
  )
  ipcMain.handle(
    'export-ffmpeg:finish',
    guarded((handle) => service.finish(handle)),
  )
  ipcMain.handle(
    'export-ffmpeg:abort',
    guarded((handle) => service.abort(handle)),
  )
}

const js = 'text/javascript; charset=utf-8'
const page = { path: join(PAGE_DIR, 'export.html'), type: 'text/html; charset=utf-8' }
const engineWindow = startEngineWindow({
  spikeDir: PAGE_DIR,
  hardTimeoutMs: HARD_TIMEOUT_MS,
  onHardTimeout: () => finish(1, [`${LABEL}: hard timeout after ${HARD_TIMEOUT_MS / 1000} s`]),
  onReport,
  onGone: (reason) => finish(1, [`${LABEL}: renderer gone: ${reason}`]),
  switches: [['use-angle', 'swiftshader'], ['enable-unsafe-swiftshader']],
  // The software encoder runs in a Worker started from a blob URL.
  extraCsp: "worker-src 'self' blob:",
  extraFiles: {
    '/': page,
    '/index.html': page,
    '/boot.js': { path: join(PAGE_DIR, 'export.js'), type: js },
    '/codec.js': { path: CODEC, type: js },
    '/engine-page.js': { path: join(PAGE_DIR, 'engine-page.js'), type: js },
  },
  jsonRoutes: { '/config.json': CONFIG },
  ...(FFMPEG_TIER ? { preload: join(PAGE_DIR, 'export-ffmpeg-preload.cjs') } : {}),
  window: { width: GOLDEN_SETUP.width, height: GOLDEN_SETUP.height, focusable: true, focus: true },
})
