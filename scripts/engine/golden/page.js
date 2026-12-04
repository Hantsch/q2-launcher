// Golden-frame page for `npm run test:engine` (served as /boot.js): one engine instance plays the
// demo twice from the same seed and hashes every sampled frame of both runs. Raw pixels go to main
// only for frames the evaluation can show: a golden mismatch, every frame with --update, and both
// sides of a frame the two runs disagree on. (story 304)

import { report, watchCsp } from './lib/page.js'
import { bootEngine, stepFrames } from './engine-page.js'
import { assertSwiftShader } from './golden.js'

const BREAK_BLOCK = 64

watchCsp()

// readPixels rows run bottom-up, so this is the picture's bottom-left corner.
function invertBlock(pixels, width) {
  for (let y = 0; y < BREAK_BLOCK; y++)
    for (let x = 0; x < BREAK_BLOCK; x++) {
      const i = (y * width + x) * 4
      pixels[i] = 255 - pixels[i]
      pixels[i + 1] = 255 - pixels[i + 1]
      pixels[i + 2] = 255 - pixels[i + 2]
    }
}

async function main() {
  const config = await (await fetch('config.json')).json()
  const { engine, gl, glRenderer, demoState, playDemo } = await bootEngine(config, {
    // Flares fade by occlusion-query results that arrive asynchronously, so they depend on timing.
    extraArgs: ['+set', 'cl_flares', '0', ...config.extraArgs],
    extraExports: ['_q2l_seed'],
  })
  assertSwiftShader(glRenderer)
  const width = gl.drawingBufferWidth
  const height = gl.drawingBufferHeight
  if (width !== config.canvasWidth || height !== config.canvasHeight)
    throw new Error(
      `drawing buffer is ${width}x${height}, not ${config.canvasWidth}x${config.canvasHeight}`,
    )

  const golden = config.goldenFrames ?? {}
  let breakApplied = false
  const transform =
    config.breakFrame === null
      ? undefined
      : (pixels, frame) => {
          if (frame !== config.breakFrame) return
          breakApplied = true
          invertBlock(pixels, width)
        }
  const sendFrame = (run, frame, pixels) => report({ type: 'frame', run, frame, pixels })

  // Every run-1 frame is kept until run 2 has drawn it: only then is it known whether its twin
  // must be shown.
  const run1 = new Map()
  const sent1 = new Set()
  const hashes1 = []
  const hashes2 = []

  const play = async (onSample, replay = false) => {
    // The MVD server outlives its demo: a second play must start from a disconnected client.
    if (replay && config.disconnectBeforeReplay) {
      engine.ccall('q2l_console', null, ['string'], ['disconnect\n'])
      for (let i = 0; i < 3; i++) engine._q2l_step(17)
    }
    // Seeding follows init (and precedes each replay) because the engine consumes the generator.
    engine._q2l_seed(config.seed)
    playDemo()
    // Before any step, as the export controller sets it before it begins the capture.
    if (config.hudOff) engine.ccall('q2l_set_cvar', null, ['string', 'string'], ['scr_draw2d', '0'])
    await stepFrames(engine, gl, {
      fps: config.fps,
      hashEvery: config.hashEvery,
      maxSteps: config.maxSteps,
      untilEnded: true,
      demoState,
      transform,
      onSample,
    })
  }

  await play(({ frame, sha256, pixels }) => {
    hashes1.push({ frame, sha256 })
    const copy = pixels.slice()
    run1.set(frame, { sha256, pixels: copy })
    if (config.update || config.sendAll || (config.goldenFrames && golden[frame] !== sha256)) {
      sendFrame(1, frame, copy)
      sent1.add(frame)
    }
  })

  await play(({ frame, sha256, pixels }) => {
    hashes2.push({ frame, sha256 })
    const twin = run1.get(frame)
    if (twin?.sha256 !== sha256) {
      sendFrame(2, frame, pixels.slice())
      if (twin && !sent1.has(frame)) {
        sendFrame(1, frame, twin.pixels)
        sent1.add(frame)
      }
    }
    run1.delete(frame)
  }, true)

  if (config.breakFrame !== null && !breakApplied)
    throw new Error(`break frame ${config.breakFrame} was not reached`)

  report({ type: 'done', result: { glRenderer, width, height, runs: [hashes1, hashes2] } })
}

main().catch((error) =>
  report({ type: 'error', message: String(error && error.stack ? error.stack : error) }),
)
