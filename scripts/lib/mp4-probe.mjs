// Reads an exported MP4 back for a flow: packet counts in Node, the first frame decoded in the page.
import { fileURLToPath } from 'node:url'
import { readFileSync } from 'node:fs'
import { ALL_FORMATS, EncodedPacketSink, FilePathSource, Input } from 'mediabunny'
import { transformSync } from 'esbuild'

const FAKE_ENGINE_SOURCE = fileURLToPath(
  new URL('../../src/renderer/src/modules/replays/integrated/fake-engine.ts', import.meta.url),
)

async function openVideoTrack(path) {
  const input = new Input({ source: new FilePathSource(path), formats: ALL_FORMATS })
  const track = await input.getPrimaryVideoTrack()
  if (!track) throw new Error(`${path} has no video track`)
  return { input, track }
}

/** The file's primary audio track as `{ codec, sampleRate, numberOfChannels, durationS }`, or null without one. */
export async function audioTrackInfo(path) {
  const input = new Input({ source: new FilePathSource(path), formats: ALL_FORMATS })
  try {
    const track = await input.getPrimaryAudioTrack()
    if (!track) return null
    return {
      codec: track.codec,
      sampleRate: track.sampleRate,
      numberOfChannels: track.numberOfChannels,
      durationS: await track.computeDuration(),
    }
  } finally {
    input.dispose()
  }
}

/** The file's primary video track duration in seconds. */
export async function videoDurationS(path) {
  const { input, track } = await openVideoTrack(path)
  try {
    return await track.computeDuration()
  } finally {
    input.dispose()
  }
}

export async function videoPacketCount(path) {
  const { input, track } = await openVideoTrack(path)
  try {
    let count = 0
    for await (const _packet of new EncodedPacketSink(track).packets()) count += 1
    return count
  } finally {
    input.dispose()
  }
}

/** Decodes the file's first video frame with the page's own VideoDecoder: `{ width, height, rgba }` (top-down). */
export async function firstFrameRgba(page, path) {
  const { input, track } = await openVideoTrack(path)
  try {
    const config = await track.getDecoderConfig()
    const packet = await new EncodedPacketSink(track).getFirstPacket()
    if (!config || !packet) throw new Error(`${path} has no decodable first frame`)
    const serial = {
      config: {
        ...config,
        description: config.description
          ? Array.from(new Uint8Array(config.description))
          : undefined,
      },
      chunk: { type: packet.type, timestamp: 0, data: Array.from(packet.data) },
    }
    const out = await page.evaluate(async ({ config: cfg, chunk }) => {
      const decoderConfig = {
        ...cfg,
        description: cfg.description ? new Uint8Array(cfg.description) : undefined,
      }
      const frame = await new Promise((resolve, reject) => {
        const decoder = new VideoDecoder({ output: resolve, error: reject })
        decoder.configure(decoderConfig)
        decoder.decode(new EncodedVideoChunk({ ...chunk, data: new Uint8Array(chunk.data) }))
        decoder.flush().catch(reject)
      })
      const width = frame.displayWidth
      const height = frame.displayHeight
      const canvas = new OffscreenCanvas(width, height)
      const ctx = canvas.getContext('2d')
      ctx.drawImage(frame, 0, 0)
      frame.close()
      return { width, height, rgba: Array.from(ctx.getImageData(0, 0, width, height).data) }
    }, serial)
    return { width: out.width, height: out.height, rgba: Uint8Array.from(out.rgba) }
  } finally {
    input.dispose()
  }
}

// The decoder lives next to the painter in the fake engine; load that one source rather than copy it.
const { code } = transformSync(readFileSync(FAKE_ENGINE_SOURCE, 'utf8'), {
  loader: 'ts',
  format: 'esm',
  target: 'es2022',
})
const fake = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`)

/** The `position_ms` painted into a decoded frame (see fake-engine.ts). */
export const readPositionStrip = fake.readPositionStrip
