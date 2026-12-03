// AAC-tiers page for `npm run test:engine` (served as /boot.js): exports 5 s of the demo to an MP4
// the way the export controller does (an avc video frame per step, then that step's sound as an
// AAC sample), either with the browser's own AAC encoder or, in a fresh page, with the software
// encoder registered first. Registration cannot be undone, so each tier is its own page load.
// (story 306)

import { report, watchCsp } from './lib/page.js'
import { DEMO_PLAYING, bootEngine, stepMsAt } from './engine-page.js'

const KHZ = 48
const FPS = 60
const STEPS = 300
const SCRATCH_FRAMES = 0x8000
const WARMUP_CAP = 900
const WARMUP_STREAK = 3
const AAC = { codec: 'mp4a.40.2', sampleRate: KHZ * 1000, numberOfChannels: 2, bitrate: 192_000 }

watchCsp()

const toBase64 = (bytes) => {
  let text = ''
  for (let i = 0; i < bytes.length; i += 0x8000)
    text += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(text)
}

async function main() {
  const config = await (await fetch('config.json')).json()
  const mb = await import('./codec.js')
  if (config.tier === 'native') {
    const { supported } = await AudioEncoder.isConfigSupported(AAC)
    if (!supported) {
      report({
        type: 'skip',
        reason: 'this host has no native AAC-LC encoder (mp4a.40.2, 48 kHz, stereo)',
      })
      return
    }
  } else mb.registerAacEncoder()

  const { engine, canvas, demoState, playDemo } = await bootEngine(config, {
    extraArgs: ['+set', 's_enable', '1', '+set', 's_driver', 'web', '+set', 's_khz', `${KHZ}`],
    extraExports: [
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
  let streak = 0
  for (let i = 0; streak < WARMUP_STREAK; i++) {
    if (i >= WARMUP_CAP) throw new Error(`no steady rendering after ${WARMUP_CAP} steps`)
    const before = engine._q2l_frames_rendered()
    engine._q2l_step(stepMsAt(i, FPS))
    streak =
      engine._q2l_frames_rendered() - before === 1 && demoState() === DEMO_PLAYING ? streak + 1 : 0
  }

  const output = new mb.Output({ format: new mb.Mp4OutputFormat(), target: new mb.BufferTarget() })
  const video = new mb.VideoSampleSource({ codec: 'avc', bitrate: 2_000_000 })
  const audio = new mb.AudioSampleSource({ codec: 'aac', bitrate: AAC.bitrate })
  output.addVideoTrack(video, { frameRate: FPS })
  output.addAudioTrack(audio)
  await output.start()

  const scratch = engine._malloc(SCRATCH_FRAMES * 4)
  engine._q2l_capture_begin(config.seed, 0, 0)
  let ms = 0
  for (let i = 0; i < STEPS; i++) {
    const stepMs = stepMsAt(i, FPS)
    engine._q2l_step(stepMs)
    // The canvas has no preserved drawing buffer: the frame is taken before any await.
    const frame = new VideoFrame(canvas, { timestamp: ms * 1000, duration: stepMs * 1000 })
    const frames = engine._q2l_audio_take(scratch, SCRATCH_FRAMES)
    const start = scratch >> 1
    const pcm = engine.HEAP16.slice(start, start + frames * 2)
    const sample = new mb.VideoSample(frame)
    try {
      await video.add(sample)
    } finally {
      sample.close()
      frame.close()
    }
    if (pcm.length > 0) {
      const sound = new mb.AudioSample({
        data: pcm,
        format: 's16',
        numberOfChannels: 2,
        sampleRate: KHZ * 1000,
        timestamp: ms / 1000,
      })
      try {
        await audio.add(sound)
      } finally {
        sound.close()
      }
    }
    ms += stepMs
  }
  engine._q2l_capture_end()
  engine._free(scratch)
  await output.finalize()

  report({ type: 'file', base64: toBase64(new Uint8Array(output.target.buffer)) })
}

main().catch((error) =>
  report({ type: 'error', message: String(error && error.stack ? error.stack : error) }),
)
