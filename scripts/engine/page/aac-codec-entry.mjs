// Bundled by scripts/engine/test-engine.mjs into one file for the aac-tiers page: the page's CSP
// forbids an import map, and the encoder must share the single Mediabunny copy it registers into.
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
