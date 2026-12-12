// Mixes a take's sound (the app's own demo audio, sound cues, a soundtrack) into its MP4.
// Usage: node docs/showcase/tools/audio.mjs <takeName> [speed=the take's own, or 1.1]
// Needs out/<take>.mp4 at the same speed and the cues from sfx.mjs; writes out/<take>-sound.mp4.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { FFMPEG, SCENE, WORK } from './config.mjs'

const [take, speedArg] = process.argv.slice(2)
const dir = join(WORK, 'takes', take)
const meta = JSON.parse(readFileSync(join(dir, 'frames.json'), 'utf8'))
const { duration, events, marks, segments } = meta
const speed = Number(speedArg ?? meta.speed ?? 1.1)

const CUES = {
  click: ['misc_menu1.wav', 0.45],
  key: ['weapons_noammo.wav', 0.16],
  save: ['misc_talk.wav', 0.6],
  intro: ['items_damage.wav', 0.6],
  outro: ['weapons_railgf1a.wav', 0.6],
  // A feature's title lands; the spotlight settles. The reveal itself belongs to the music.
  title: ['misc_menu2.wav', 0.5],
  spot: ['misc_menu3.wav', 0.2],
}
/** The soundtrack's gain under everything else, for a take that sets no levels of its own. */
const MUSIC_VOLUME = 0.22
const GAME_VOLUME = 0.7

const inputs = []
const chains = []
const mix = []
const norm = 'aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo'
const ms = (t) => Math.max(0, Math.round(t * 1000))

// The soundtrack joins after the speed-up, so the take's speed never changes its tempo.
// A take cut to the music marks one moment as 'drop': the track's entry (SCENE.musicEntry) lands
// on it and the music runs from the first frame. Any other take gets it from its second mark on.
const drop = events.find((e) => e.type === 'drop')
const lead = drop ? drop.t / speed - SCENE.musicEntry : (marks[1]?.t ?? 0) / speed
const musicFrom = Math.max(0, lead)
const musicSeek = Math.max(0, -lead)
const musicLength = duration / speed - musicFrom

/** The soundtrack's gain over its own time as an ffmpeg expression: straight ramps between steps. */
const envelope = (initial) => {
  let from = initial
  const ramps = events
    .filter((e) => e.type === 'music')
    .map((e) => {
      const ramp = {
        at: Math.max(0, e.t / speed - musicFrom).toFixed(3),
        over: Math.max(0.02, (e.ms ?? 0) / 1000 / speed).toFixed(3),
        from,
        to: e.level ?? from,
      }
      from = ramp.to
      return ramp
    })
  return ramps.reduceRight(
    (rest, r) =>
      `if(lt(t,${r.at}),${r.from},if(lt(t,${r.at}+${r.over}),${r.from}+(${r.to}-${r.from})*(t-${r.at})/${r.over},${rest}))`,
    String(from),
  )
}
// A 'music' event sets the gain (`level`) from that moment on, reached over `ms`.
const level = envelope(MUSIC_VOLUME)
const hasMusic = existsSync(SCENE.music)
if (!hasMusic) console.warn(`NO SOUNDTRACK: nothing at ${SCENE.music} (SCENE.music)`)
// Silence keeps the input numbering when the soundtrack is missing.
if (hasMusic) inputs.push('-stream_loop', '-1', '-ss', musicSeek.toFixed(3), '-i', SCENE.music)
else inputs.push('-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo')
chains.push(
  `[1:a]${norm},atrim=0:${musicLength.toFixed(3)},asetpts=PTS-STARTPTS,volume='${level}':eval=frame,afade=t=in:d=1.5,afade=t=out:st=${(musicLength - 2).toFixed(3)}:d=2,adelay=${ms(musicFrom)}:all=1[music]`,
)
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
    // Soft edges, so a cut in the picture is not a click or a jump in the sound.
    const fade = Math.min(0.3, length / 2)
    chains.push(
      `[g${i}]atrim=${p.from.toFixed(3)}:${p.to.toFixed(3)},asetpts=PTS-STARTPTS,afade=t=in:d=${fade.toFixed(3)},afade=t=out:st=${(length - fade).toFixed(3)}:d=${fade.toFixed(3)},adelay=${ms(p.t)}:all=1[gd${i}]`,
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
  `${mix.join('')}amix=inputs=${mix.length}:normalize=0:duration=longest,atempo=${speed}[fx]`,
  '[fx][music]amix=inputs=2:normalize=0:duration=longest,alimiter=limit=0.89,apad[out]',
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
