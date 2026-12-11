// Mixes a take's sound (the app's own demo audio, sound cues, an ambient loop) into its MP4.
// Usage: node docs/showcase/tools/audio.mjs <takeName> [speed=1.2]
// Needs out/<take>.mp4 at the same speed and the cues from sfx.mjs; writes out/<take>-sound.mp4.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { FFMPEG, WORK } from './config.mjs'

const [take, speedArg] = process.argv.slice(2)
const speed = Number(speedArg ?? 1.2)
const dir = join(WORK, 'takes', take)
const { duration, events, segments } = JSON.parse(readFileSync(join(dir, 'frames.json'), 'utf8'))

const CUES = {
  click: ['misc_menu1.wav', 0.45],
  key: ['weapons_noammo.wav', 0.16],
  save: ['misc_talk.wav', 0.6],
  intro: ['items_damage.wav', 0.6],
  outro: ['weapons_railgf1a.wav', 0.6],
}
const BED = ['world_comp_hum3.wav', 1.3]
const GAME_VOLUME = 0.7

const inputs = []
const chains = []
const mix = []
const norm = 'aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo'
const ms = (t) => Math.max(0, Math.round(t * 1000))

inputs.push('-stream_loop', '-1', '-i', join(WORK, 'sfx', BED[0]))
chains.push(
  `[1:a]${norm},volume=${BED[1]},atrim=0:${duration.toFixed(3)},afade=t=in:d=0.6,afade=t=out:st=${(duration - 1.2).toFixed(3)}:d=1.2[bed]`,
)
mix.push('[bed]')
let index = 2

const game = join(dir, 'game.webm')
if (existsSync(game)) {
  const { startWall } = JSON.parse(readFileSync(join(dir, 'audio.json'), 'utf8'))
  const parts = segments
    .map((s) => ({
      from: Math.max(0, s.wall - startWall),
      to: s.wallEnd - startWall,
      t: s.t + Math.max(0, startWall - s.wall),
    }))
    .filter((p) => p.to - p.from > 0.3)
  inputs.push('-i', game)
  chains.push(
    `[${index}:a]${norm},volume=${GAME_VOLUME},asplit=${parts.length}${parts.map((_, i) => `[g${i}]`).join('')}`,
  )
  parts.forEach((p, i) => {
    const length = p.to - p.from
    chains.push(
      `[g${i}]atrim=${p.from.toFixed(3)}:${p.to.toFixed(3)},asetpts=PTS-STARTPTS,afade=t=in:d=0.08,afade=t=out:st=${(length - 0.12).toFixed(3)}:d=0.12,adelay=${ms(p.t)}:all=1[gd${i}]`,
    )
    mix.push(`[gd${i}]`)
  })
  index += 1
}

for (const [type, [file, volume]] of Object.entries(CUES)) {
  const hits = events.filter((e) => e.type === type)
  if (hits.length === 0) continue
  inputs.push('-i', join(WORK, 'sfx', file))
  chains.push(
    `[${index}:a]${norm},volume=${volume},asplit=${hits.length}${hits.map((_, i) => `[${type}${i}]`).join('')}`,
  )
  hits.forEach((e, i) => {
    chains.push(`[${type}${i}]adelay=${ms(e.t)}:all=1[${type}d${i}]`)
    mix.push(`[${type}d${i}]`)
  })
  index += 1
}

chains.push(
  `${mix.join('')}amix=inputs=${mix.length}:normalize=0:duration=longest,atempo=${speed},alimiter=limit=0.89,apad[out]`,
)
const script = join(dir, 'audio.filter')
writeFileSync(script, chains.join(';\n'))
const video = join(WORK, 'out', `${take}.mp4`)
const out = join(WORK, 'out', `${take}-sound.mp4`)
execFileSync(
  FFMPEG,
  [
    '-y',
    '-hide_banner',
    '-loglevel',
    'error',
    '-i',
    video,
    ...inputs,
    '-filter_complex_script',
    script,
    '-map',
    '0:v',
    '-map',
    '[out]',
    '-c:v',
    'copy',
    '-c:a',
    'aac',
    '-b:a',
    '160k',
    '-shortest',
    '-movflags',
    '+faststart',
    out,
  ],
  { stdio: 'inherit' },
)
console.log('sound', out)
