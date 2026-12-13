// Audio-capture page for `npm run test:engine` (served as /boot.js): plays a demo with the web sound
// driver, begins a capture and pulls each step's sound with _q2l_audio_take. Every step of ms msec
// must yield exactly 48 * ms stereo frames, nothing painted before the capture may reach the host,
// and a take smaller than what is painted leaves the rest for the next one. On a demo it then
// measures the session's sound setup (s_khz 48, s_mixahead 0.07): loud segment, level, lead. (story 377)

import { report, watchCsp } from './lib/page.js'
import { DEMO_PLAYING, bootEngine, stepMsAt } from './engine-page.js'

const KHZ = 48
// The export's cadence: 16/17/17 ms steps, 5000 ms over 300 steps.
const FPS = 60
const STEPS = 300
// The ring of the web driver (RING_FRAMES in engine/patches/0008-*): a take never returns more.
const SCRATCH_FRAMES = 0x8000
const WARMUP_CAP = 900
const WARMUP_STREAK = 3
const SPLIT_STEP_MS = 17
const SPLIT_FIRST = 100
// The session's sound cvars (SESSION_CVARS in src/shared/replays/integrated-config.ts).
const MIXAHEAD = '0.07'
const SEEK_ABSOLUTE = 1
const LOUD_FROM = 85
const LOUD_TO = 110
const QUIET_FROM = 200
const QUIET_TO = 240
// Shareware sounds: they start in one frame on top of move-fire's own fire window.
const LOUD_SOUNDS = [
  'weapons/rocklx1a.wav',
  'weapons/grenlx1a.wav',
  'weapons/railgf1a.wav',
  'weapons/bfg__x1b.wav',
]
const FULL_SCALE = 32767 / 32768
const LEVEL_TOLERANCE_DB = 0.5
// 4 LSB of the s_volume 0.25 capture are one LSB of the restored mix.
const PEAK_SLACK = 4 / 32768
const MAX_LEAD_FRAMES = 4800
const LEAD_STEP_MS = 16
const LEAD_STEP_FRAMES = 768
const LEAD_STEPS = 400
const LEAD_PAUSE_AT = 100
const LEAD_PAUSE_STEPS = 125
const LEAD_SEEK_AT = 300
const CHECK_LOUD = "a loud segment has no full-scale run at the session's headroom"
const CHECK_LEVEL = 'the restored mix matches the s_volume 1 mix within 0.5 dB'
const CHECK_LEAD = 'the engine paints at most 100 ms ahead of the play position'

watchCsp()

async function main() {
  const config = await (await fetch('config.json')).json()
  const { engine, demoState, playDemo } = await bootEngine(config, {
    extraArgs: [
      ...['+set', 's_enable', '1', '+set', 's_driver', 'web', '+set', 's_khz', `${KHZ}`],
      ...['+set', 's_mixahead', MIXAHEAD, '+set', 's_volume', '1'],
    ],
    extraExports: [
      '_q2l_console',
      '_q2l_set_paused',
      '_q2l_seek',
      '_q2l_audio_consumed',
      '_q2l_state',
      '_q2l_seed',
      '_q2l_capture_begin',
      '_q2l_capture_end',
      '_q2l_audio_take',
      '_malloc',
      '_free',
    ],
  })

  engine._q2l_seed(config.seed)
  playDemo()
  // The warm-up of spikes/286-dma-audio-pull: steps until three in a row render a frame.
  let streak = 0
  for (let i = 0; streak < WARMUP_STREAK; i++) {
    if (i >= WARMUP_CAP) throw new Error(`no steady rendering after ${WARMUP_CAP} steps`)
    const before = engine._q2l_frames_rendered()
    engine._q2l_step(stepMsAt(i, FPS))
    const steady = engine._q2l_frames_rendered() - before === 1 && demoState() === DEMO_PLAYING
    streak = steady ? streak + 1 : 0
  }

  const failures = []
  const session = !config.demo.endsWith('.mvd2')
  const positionMs = () =>
    new DataView(engine.HEAPU8.buffer).getInt32(engine._q2l_state() + config.positionMsOffset, true)
  const startMs = positionMs()
  const scratch = engine._malloc(SCRATCH_FRAMES * 4)
  // Every frame the mixer paints since boot goes through take, so `painted` is its s_paintedtime.
  let painted = 0
  const take = (frames) => {
    const got = engine._q2l_audio_take(scratch, frames)
    painted += got
    return got
  }
  const drain = () => {
    while (take(SCRATCH_FRAMES) > 0) continue
  }
  const takenPcm = (frames) => new Int16Array(engine.HEAPU8.buffer, scratch, frames * 2).slice()

  // One capture of STEPS steps from the position the first one started at; `pcm` keeps each step's sound.
  const capturePass = () => {
    const pcm = []
    drain()
    engine._q2l_capture_begin(config.seed, 0, 0)
    for (let i = 0; i < STEPS; i++) {
      if (session && i === LOUD_FROM)
        for (const sound of LOUD_SOUNDS)
          engine.ccall('q2l_console', null, ['string'], [`play ${sound}`])
      engine._q2l_step(stepMsAt(i, FPS))
      pcm.push(takenPcm(take(SCRATCH_FRAMES)))
    }
    engine._q2l_capture_end()
    return pcm
  }

  drain()
  engine._q2l_capture_begin(config.seed, 0, 0)

  let exact = 0
  let total = 0
  let expectedTotal = 0
  for (let i = 0; i < STEPS; i++) {
    const ms = stepMsAt(i, FPS)
    engine._q2l_step(ms)
    const got = take(SCRATCH_FRAMES)
    const expected = KHZ * ms
    if (got === expected) exact++
    else failures.push(`step ${i}: ${ms} ms, expected ${expected} frames, got ${got}`)
    total += got
    expectedTotal += expected
  }
  if (total !== expectedTotal)
    failures.push(`total: expected ${expectedTotal} frames, got ${total}`)

  engine._q2l_step(SPLIT_STEP_MS)
  const split = [take(SPLIT_FIRST), take(SCRATCH_FRAMES), take(SCRATCH_FRAMES)]
  const splitExpected = [SPLIT_FIRST, KHZ * SPLIT_STEP_MS - SPLIT_FIRST, 0]
  if (split.some((got, i) => got !== splitExpected[i]))
    failures.push(
      `split take after a ${SPLIT_STEP_MS} ms step: expected ${splitExpected.join('+')}, got ${split.join('+')}`,
    )

  engine._q2l_capture_end()

  const measured = []
  if (session) {
    const { HeadroomLimiter, HEADROOM_VOLUME } = await import('./audio-limiter.js')
    // Through the console: _q2l_set_volume sets the cvar from code, which never reaches the mixer's volume.
    const setVolume = (v) => engine.ccall('q2l_console', null, ['string'], [`s_volume ${v}`])
    const steady = (n) => {
      // Out of capture, so the seek's pending frame runs before the next capture starts.
      for (let i = 0; i < n; i++) engine._q2l_step(LEAD_STEP_MS)
      drain()
    }
    const rewind = () => {
      engine._q2l_seek(SEEK_ABSOLUTE, startMs)
      steady(4)
    }
    const join = (pcm, from, to) => {
      const parts = pcm.slice(from, to + 1)
      const out = new Int16Array(parts.reduce((n, p) => n + p.length, 0))
      let at = 0
      for (const p of parts) {
        out.set(p, at)
        at += p.length
      }
      return out
    }
    // Longest run of consecutive frames with a channel at |x| >= full scale, per channel.
    const fullScaleRun = (values, scale) => {
      let best = 0
      for (let ch = 0; ch < 2; ch++) {
        let run = 0
        for (let i = ch; i < values.length; i += 2) {
          run = Math.abs(values[i]) / scale >= FULL_SCALE ? run + 1 : 0
          best = Math.max(best, run)
        }
      }
      return best
    }
    const peakOf = (values) => values.reduce((m, v) => Math.max(m, Math.abs(v)), 0)
    const rmsOf = (values) => Math.sqrt(values.reduce((a, v) => a + v * v, 0) / values.length)

    // Both passes run the same way from the same position, so only s_volume differs.
    rewind()
    const fullPcm = capturePass()
    rewind()
    setVolume(HEADROOM_VOLUME)
    const headPcm = capturePass()
    setVolume(1)

    // (a) loud segment
    const loudFull = join(fullPcm, LOUD_FROM, LOUD_TO)
    const loudHead = join(headPcm, LOUD_FROM, LOUD_TO)
    const runFull = fullScaleRun(loudFull, 32768)
    const runHead = fullScaleRun(loudHead, 32768)
    const limiter = new HeadroomLimiter()
    const frames = loudHead.length >> 1
    const left = new Float32Array(frames)
    const right = new Float32Array(frames)
    limiter.process(loudHead, left, right)
    const interleaved = new Float32Array(frames * 2)
    for (let i = 0; i < frames; i++) {
      interleaved[2 * i] = left[i]
      interleaved[2 * i + 1] = right[i]
    }
    const runLimited = fullScaleRun(interleaved, 1)
    if (runFull < 2)
      failures.push(`${CHECK_LOUD}: stimulus not loud: s_volume 1 full-scale run ${runFull}`)
    if (runHead >= 2)
      failures.push(`${CHECK_LOUD}: full-scale run of ${runHead} at s_volume ${HEADROOM_VOLUME}`)
    if (runLimited >= 2) failures.push(`${CHECK_LOUD}: limited run of ${runLimited}`)
    measured.push(
      `${CHECK_LOUD}: runs s_volume 1 ${runFull}, headroom ${runHead}, limited ${runLimited}, peak ${peakOf(loudHead)}`,
    )

    // (b) level
    const quietFull = Float32Array.from(join(fullPcm, QUIET_FROM, QUIET_TO), (v) => v / 32768)
    const quietHeadS16 = join(headPcm, QUIET_FROM, QUIET_TO)
    const quietLeft = new Float32Array(quietHeadS16.length >> 1)
    const quietRight = new Float32Array(quietLeft.length)
    new HeadroomLimiter().process(quietHeadS16, quietLeft, quietRight)
    const quietHead = new Float32Array(quietLeft.length * 2)
    for (let i = 0; i < quietLeft.length; i++) {
      quietHead[2 * i] = quietLeft[i]
      quietHead[2 * i + 1] = quietRight[i]
    }
    const rmsFull = rmsOf(quietFull)
    const rmsHead = rmsOf(quietHead)
    const deltaDb = 20 * Math.log10(rmsHead / rmsFull)
    const peakFull = peakOf(quietFull)
    const peakHead = peakOf(quietHead)
    if (!(rmsFull > 0)) failures.push(`${CHECK_LEVEL}: window is silent at s_volume 1`)
    else if (!(Math.abs(deltaDb) <= LEVEL_TOLERANCE_DB))
      failures.push(`${CHECK_LEVEL}: ${deltaDb.toFixed(3)} dB from the s_volume 1 mix`)
    if (peakHead > peakFull + PEAK_SLACK)
      failures.push(`${CHECK_LEVEL}: peak ${peakHead} is above the s_volume 1 peak ${peakFull}`)
    measured.push(
      `${CHECK_LEVEL}: delta ${deltaDb.toFixed(3)} dB (rms ${rmsFull.toFixed(5)} vs ${rmsHead.toFixed(5)}, peak ${peakFull.toFixed(4)} vs ${peakHead.toFixed(4)})`,
    )

    // (c) lead, out of capture: the host reports 768 consumed frames per 16 ms step
    rewind()
    setVolume(HEADROOM_VOLUME)
    drain()
    // The play position starts where the mixer has painted to, as in a fresh session.
    let consumed = painted
    engine._q2l_audio_consumed(consumed)
    let maxLead = -Infinity
    let minLead = Infinity
    let paused = false
    let pausedLeft = 0
    for (let i = 0; i < LEAD_STEPS; i++) {
      if (i === LEAD_PAUSE_AT) {
        engine._q2l_set_paused(1)
        paused = true
        pausedLeft = LEAD_PAUSE_STEPS
      }
      if (paused && pausedLeft-- === 0) {
        engine._q2l_set_paused(0)
        paused = false
      }
      if (i === LEAD_SEEK_AT) engine._q2l_seek(SEEK_ABSOLUTE, startMs + 2000)
      engine._q2l_step(LEAD_STEP_MS)
      drain()
      consumed += LEAD_STEP_FRAMES
      engine._q2l_audio_consumed(consumed)
      const lead = painted - consumed
      maxLead = Math.max(maxLead, lead)
      minLead = Math.min(minLead, lead)
    }
    if (maxLead > MAX_LEAD_FRAMES)
      failures.push(`${CHECK_LEAD}: ${maxLead} frames ahead (limit ${MAX_LEAD_FRAMES})`)
    measured.push(`${CHECK_LEAD}: max ${maxLead} min ${minLead} frames`)
  }
  engine._free(scratch)

  report({
    type: 'done',
    result: {
      failures,
      summary: `audio-capture: ${exact}/${STEPS} steps exact, ${total} frames, split take ${split[0]}+${split[1]}${measured.length ? `; ${measured.join('; ')}` : ''}`,
    },
  })
}

main().catch((error) =>
  report({ type: 'error', message: String(error && error.stack ? error.stack : error) }),
)
