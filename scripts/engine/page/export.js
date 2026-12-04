// Export page for `npm run test:engine` (served as /boot.js): exports a range of the demo to an MP4
// the way the export controller does (src/renderer/src/modules/replays/export/export-controller.ts):
// pause, absolute seek to 500 ms before the range, capture begin, uncaptured pre-roll until frame
// 0's own step is at most one frame long, then per frame one step, the canvas as a video frame
// stamped round(i·1e6/fps) and that step's sound placed by the controller's own placeStepAudio. The AAC tier is the browser's own encoder, the software encoder registered first, or
// `auto` (native when supported, as the product picks). Registration cannot be undone, so each
// tier is its own page load. Tier `ffmpeg` is the controller's: VP9 and s16 PCM in append-only Matroska pushed to main, which
// encodes H.264 + AAC with ffmpeg. Used by the aac-tiers, av-sync and export-ffmpeg cases. (story 306, story 307, story 313)

import { report, watchCsp } from './lib/page.js'
import { DEMO_ENDED, DEMO_PLAYING, bootEngine } from './engine-page.js'

const KHZ = 48
const PRE_ROLL_MS = 500
const TAKE_FRAMES = 0x8000
const LOAD_CAP = 900
const FRAME_LOOP_MS = 16
const AAC = { codec: 'mp4a.40.2', sampleRate: KHZ * 1000, numberOfChannels: 2, bitrate: 192_000 }

watchCsp()

const toBase64 = (bytes) => {
  let text = ''
  for (let i = 0; i < bytes.length; i += 0x8000)
    text += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(text)
}

/** The AAC tier this page encodes with, or null when the requested tier cannot run here. */
async function pickTier(requested, mb) {
  const { supported } = await AudioEncoder.isConfigSupported(AAC)
  if (requested === 'native' || (requested === 'auto' && supported))
    return supported ? 'native' : null
  mb.registerAacEncoder()
  return 'polyfill'
}

async function main() {
  const config = await (await fetch('config.json')).json()
  const { fps, seed, range } = config
  const frameMs = 1000 / fps
  const mb = await import('./codec.js')
  const viaFfmpeg = config.tier === 'ffmpeg'
  const tier = viaFfmpeg ? 'ffmpeg' : await pickTier(config.tier, mb)
  if (!tier) {
    report({
      type: 'skip',
      reason: 'this host has no native AAC-LC encoder (mp4a.40.2, 48 kHz, stereo)',
    })
    return
  }

  const { engine, canvas, demoState, playDemo } = await bootEngine(config, {
    extraArgs: ['+set', 's_enable', '1', '+set', 's_driver', 'web', '+set', 's_khz', `${KHZ}`],
    extraExports: [
      '_q2l_seed',
      '_q2l_seek',
      '_q2l_set_paused',
      '_q2l_capture_begin',
      '_q2l_capture_end',
      '_q2l_audio_take',
      '_malloc',
      '_free',
    ],
  })
  const positionMs = () =>
    new DataView(engine.HEAPU8.buffer).getInt32(engine._q2l_state() + config.positionOffset, true)
  const seeking = () =>
    new DataView(engine.HEAPU8.buffer).getInt32(
      engine._q2l_state() + config.seekingOffset,
      true,
    ) !== 0
  // The player's real-time loop: one `_q2l_frame` per animation frame on an absolute clock.
  let realMs = 0
  const frame = () => engine._q2l_frame((realMs += FRAME_LOOP_MS))

  engine._q2l_seed(seed)
  playDemo()
  for (let i = 0; demoState() !== DEMO_PLAYING; i++) {
    if (i >= LOAD_CAP) throw new Error(`the demo is not playing after ${LOAD_CAP} frames`)
    frame()
  }

  engine._q2l_set_paused(1)
  engine._q2l_seek(1, Math.max(0, range.fromMs - PRE_ROLL_MS))
  // The flag may only rise on the frame that applies the seek, so one frame always passes first.
  do frame()
  while (seeking())
  engine.ccall('q2l_set_cvar', null, ['string', 'string'], ['scr_draw2d', '0'])

  const ffmpegIo = window.spike.ffmpeg
  let handle = null
  if (viaFfmpeg) {
    const opened = await ffmpegIo.open({
      demoId: config.demo,
      suggestedName: `${config.demo}.mp4`,
      fps,
      videoBps: 2_000_000,
      audioBps: AAC.bitrate,
    })
    if (!opened.ok) throw new Error(`ffmpeg open refused: ${JSON.stringify(opened.error)}`)
    handle = opened.value.handle
  }
  const output = viaFfmpeg
    ? new mb.Output({
        format: new mb.MkvOutputFormat({ appendOnly: true }),
        target: new mb.AppendOnlyStreamTarget(
          mb.createAppendOnlyFfmpegTarget(ffmpegIo.push, handle),
        ),
      })
    : new mb.Output({ format: new mb.Mp4OutputFormat(), target: new mb.BufferTarget() })
  const video = new mb.VideoSampleSource(
    viaFfmpeg
      ? { codec: 'vp9', bitrate: 2_000_000, hardwareAcceleration: 'prefer-software' }
      : { codec: 'avc', bitrate: 2_000_000 },
  )
  const audio = new mb.AudioSampleSource(
    viaFfmpeg ? { codec: 'pcm-s16' } : { codec: 'aac', bitrate: AAC.bitrate },
  )
  output.addVideoTrack(video, { frameRate: fps })
  output.addAudioTrack(audio)
  await output.start()

  const scratch = engine._malloc(TAKE_FRAMES * 4)
  const takeAudio = () => {
    const chunks = []
    for (;;) {
      const frames = engine._q2l_audio_take(scratch, TAKE_FRAMES)
      // HEAP16 is replaced when the wasm memory grows: read it after every take.
      const start = scratch >> 1
      chunks.push(engine.HEAP16.slice(start, start + frames * 2))
      if (frames < TAKE_FRAMES) break
    }
    const out = new Int16Array(chunks.reduce((n, c) => n + c.length, 0))
    let at = 0
    for (const chunk of chunks) {
      out.set(chunk, at)
      at += chunk.length
    }
    return out
  }

  engine._q2l_set_paused(1)
  engine._q2l_capture_begin(seed, config.width, config.height)
  const seekLandedMs = positionMs()
  let position = seekLandedMs
  const preRollSteps = Math.ceil(Math.max(0, range.fromMs - position) / frameMs)
  let preRolled = 0
  for (; preRolled < preRollSteps && range.fromMs - position > frameMs; preRolled++) {
    engine._q2l_step(Math.round(frameMs))
    if (demoState() === DEMO_ENDED)
      throw new Error('the range is empty: the demo ended in the pre-roll')
    position = positionMs()
  }
  const preRollEndMs = position
  // Sound made while positioning is not part of the range.
  takeAudio()

  let audioMs = 0
  let frames = 0
  const firstSteps = []
  // The placed s16 stereo samples as encoded, for a check that compares them with the decoded MP4.
  const raw = config.rawAudio ? [] : null
  for (let i = 0; ; i++) {
    const targetMs = range.fromMs + Math.round(i * frameMs)
    if (targetMs >= range.toMs) break
    const stepMs = Math.max(0, targetMs - position)
    const stepStartMs = position
    engine._q2l_step(stepMs)
    position = positionMs()
    if (demoState() === DEMO_ENDED) break
    if (firstSteps.length < 3) firstSteps.push({ stepMs, positionMs: position })
    // The canvas has no preserved drawing buffer: the frame is taken before any await.
    const timestamp = Math.round((i * 1e6) / fps)
    const picture = new VideoFrame(canvas, {
      timestamp,
      duration: Math.round(((i + 1) * 1e6) / fps) - timestamp,
    })
    const pcm = takeAudio()
    if (pcm.length / 2 !== KHZ * stepMs) {
      picture.close()
      throw new Error(
        `step ${i} (${stepMs} ms) took ${pcm.length / 2} audio frames, expected ${KHZ * stepMs}`,
      )
    }
    const sample = new mb.VideoSample(picture)
    try {
      await video.add(sample)
    } finally {
      sample.close()
      picture.close()
    }
    const placed = mb.placeStepAudio(pcm, stepStartMs, range.fromMs, KHZ * 1000)
    if (placed) {
      raw?.push(placed.data)
      audioMs = placed.timestampS * 1000 + placed.data.length / 2 / KHZ
      const sound = new mb.AudioSample({
        data: placed.data,
        format: 's16',
        numberOfChannels: 2,
        sampleRate: KHZ * 1000,
        timestamp: placed.timestampS,
      })
      try {
        await audio.add(sound)
      } finally {
        sound.close()
      }
    }
    frames = i + 1
  }
  engine._q2l_capture_end()
  engine._free(scratch)
  if (frames === 0) throw new Error('the range is empty: no frame was captured')
  await output.finalize()
  if (viaFfmpeg) {
    const finished = await ffmpegIo.finish(handle)
    if (!finished.ok) throw new Error(`ffmpeg finish failed: ${JSON.stringify(finished.error)}`)
    report({ type: 'done', meta: { audioEncoder: tier, frames, audioMs } })
    return
  }

  let rawBase64
  if (raw) {
    const all = new Int16Array(raw.reduce((n, c) => n + c.length, 0))
    let at = 0
    for (const chunk of raw) {
      all.set(chunk, at)
      at += chunk.length
    }
    rawBase64 = toBase64(new Uint8Array(all.buffer))
  }
  report({
    type: 'file',
    base64: toBase64(new Uint8Array(output.target.buffer)),
    rawBase64,
    meta: {
      audioEncoder: tier,
      audioCodec: AAC.codec,
      frames,
      audioMs,
      seekLandedMs,
      preRollSteps: preRolled,
      preRollEndMs,
      firstSteps,
    },
  })
}

main().catch((error) =>
  report({ type: 'error', message: String(error && error.stack ? error.stack : error) }),
)
