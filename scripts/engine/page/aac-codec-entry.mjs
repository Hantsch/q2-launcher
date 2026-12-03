// Bundled by scripts/engine/test-engine.mjs into one file for the aac-tiers page: the page's CSP
// forbids an import map, and the encoder must share the single Mediabunny copy it registers into.
// It also carries the controller's sound placement, so the page cannot drift from the product.
export {
  AudioSample,
  AudioSampleSource,
  BufferTarget,
  Mp4OutputFormat,
  Output,
  VideoSample,
  VideoSampleSource,
} from 'mediabunny'
export { registerAacEncoder } from '@mediabunny/aac-encoder'
export { placeStepAudio } from '../../../src/shared/replays/audio-frames.ts'
