// Turns a take (frames + timestamps) into an MP4, GIFs and a contact sheet.
// Usage: node docs/showcase/tools/assemble.mjs <takeName> [sheet|mp4|gif|all] [speed=the take's own, or 1.2]
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { FFMPEG, WORK } from './config.mjs'

const take = process.argv[2] ?? 'take'
const what = process.argv[3] ?? 'all'
const dir = join(WORK, 'takes', take)
const out = join(WORK, 'out')
mkdirSync(out, { recursive: true })
const run = (args) => execFileSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', ...args])

const meta = JSON.parse(readFileSync(join(dir, 'frames.json'), 'utf8'))
const { duration, frames, marks } = meta
const speed = Number(process.argv[4] ?? meta.speed ?? 1.2)
const list = join(dir, 'list.txt')
const lines = []
frames.forEach((frame, index) => {
  const next = frames[index + 1]?.t ?? duration
  lines.push(`file '${frame.file}'`, `duration ${Math.max(next - frame.t, 0.001).toFixed(4)}`)
})
lines.push(`file '${frames.at(-1).file}'`)
writeFileSync(list, lines.join('\n'))
console.log(`${frames.length} frames, ${duration.toFixed(2)}s`)
for (const mark of marks) console.log(`  ${mark.t.toFixed(2).padStart(6)}s ${mark.name}`)

const input = ['-f', 'concat', '-safe', '0', '-i', list]
const size = (file) => `${(statSync(file).size / 1024 / 1024).toFixed(2)} MB`

if (what === 'sheet' || what === 'all') {
  const sheet = join(out, `${take}-sheet.jpg`)
  run([
    ...input,
    '-vf',
    `fps=${(94 / duration).toFixed(3)},scale=466:-1,tile=8x12`,
    '-frames:v',
    '1',
    '-q:v',
    '4',
    sheet,
  ])
  console.log('sheet', sheet)
}

const mp4 = join(out, `${take}.mp4`)
if (what === 'mp4' || what === 'all') {
  run([
    ...input,
    '-vf',
    `setpts=PTS/${speed},fps=30,scale=out_range=tv,format=yuv420p`,
    '-color_range',
    'tv',
    '-c:v',
    'libx264',
    '-crf',
    '19',
    '-preset',
    'slow',
    '-movflags',
    '+faststart',
    mp4,
  ])
  console.log('mp4', mp4, size(mp4))
}

if (what === 'gif' || what === 'all') {
  for (const [label, fps, width, colors] of [
    ['hq', 15, 1120, 256],
    ['small', 10, 848, 112],
  ]) {
    const gif = join(out, `${take}-${label}.gif`)
    run([
      '-i',
      mp4,
      '-vf',
      `fps=${fps},scale=${width}:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=${colors}:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle`,
      '-loop',
      '0',
      gif,
    ])
    console.log('gif', gif, size(gif))
  }
}
