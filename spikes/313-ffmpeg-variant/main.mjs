// Spike 313: exports through ffmpeg stdin, variant A (Mediabunny append-only MKV) vs B (raw I420). (story 313)
import { app, BrowserWindow, ipcMain, protocol, net } from 'electron'
import { spawn } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const DIR = fileURLToPath(new URL('.', import.meta.url))
const FFMPEG = resolve(DIR, '../../resources/bin/ffmpeg.exe')
protocol.registerSchemesAsPrivileged([
  { scheme: 'spike313', privileges: { standard: true, secure: true, supportFetchAPI: true } },
])

let ff = null,
  t0 = 0,
  stderr = '',
  closed = null,
  bytesIn = 0
app.whenReady().then(async () => {
  protocol.handle('spike313', (req) => {
    const target = resolve(DIR, `.${decodeURIComponent(new URL(req.url).pathname)}`)
    if (!target.startsWith(DIR.replace(/[\\/]$/, '') + sep))
      return new Response('forbidden', { status: 403 })
    return net.fetch(pathToFileURL(target).toString())
  })
  mkdirSync(join(DIR, 'results'), { recursive: true })
  ipcMain.handle('spike313:start', (_e, c) => {
    const out = join(DIR, 'results', `${c.name}.mp4`)
    const input =
      c.variant === 'A'
        ? ['-f', 'matroska', '-i', 'pipe:0']
        : [
            '-f',
            'rawvideo',
            '-pix_fmt',
            'yuv420p',
            '-s',
            `${c.w}x${c.h}`,
            '-r',
            String(c.fps),
            '-i',
            'pipe:0',
          ]
    const args = [
      '-hide_banner',
      '-loglevel',
      'error',
      ...input,
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-b:v',
      '8M',
      '-pix_fmt',
      'yuv420p',
      '-r',
      String(c.fps),
      ...(c.variant === 'A' ? ['-c:a', 'aac', '-b:a', '160k'] : []),
      '-movflags',
      '+faststart',
      '-y',
      out,
    ]
    stderr = ''
    bytesIn = 0
    t0 = performance.now()
    ff = spawn(FFMPEG, args)
    ff.stderr.on('data', (d) => (stderr += d))
    ff.stdin.on('error', () => {})
    closed = new Promise((r) => ff.on('close', (code) => r(code)))
  })
  ipcMain.handle('spike313:push', async (_e, bytes) => {
    bytesIn += bytes.length
    if (!ff.stdin.write(bytes)) await new Promise((r) => ff.stdin.once('drain', r))
  })
  ipcMain.handle('spike313:finish', async () => {
    ff.stdin.end()
    const code = await closed
    return { code, ms: performance.now() - t0, bytesIn, stderr: stderr.slice(0, 500) }
  })
  const win = new BrowserWindow({
    show: false,
    webPreferences: {
      preload: join(DIR, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      backgroundThrottling: false,
    },
  })
  const done = new Promise((r) => ipcMain.once('spike313:report', (_e, j) => r(j)))
  setTimeout(() => app.exit(2), 280_000)
  win.loadURL('spike313://app/probe.html')
  const report = await done
  writeFileSync(join(DIR, 'results', 'results.json'), JSON.stringify(report, null, 2))
  console.log(JSON.stringify(report, null, 2))
  app.exit(0)
})
