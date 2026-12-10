// Bundled by scripts/engine/test-engine.mjs into one file for the aac-tiers page: the page's CSP
// forbids an import map, and the encoder must share the single Mediabunny copy it registers into.
// It also carries the controller's sound placement, so the page cannot drift from the product.
// The ffmpeg sink pulls in zod, whose JIT probes `new Function` and trips the page's CSP: this
// runs first and turns the JIT off in the bundle's one zod copy.
import './zod-jitless.mjs'
export {
  AudioSample,
  AppendOnlyStreamTarget,
  AudioSampleSource,
  BufferTarget,
  MkvOutputFormat,
  Mp4OutputFormat,
  Output,
  VideoSample,
  VideoSampleSource,
} from 'mediabunny'
export { registerAacEncoder } from '@mediabunny/aac-encoder'
export { placeStepAudio } from '../../../src/shared/replays/audio-frames.ts'
export { createAppendOnlyFfmpegTarget } from '../../../src/renderer/src/modules/replays/export/ffmpeg-sink.ts'
