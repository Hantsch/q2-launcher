// Reads an exported MP4 back for a flow or the engine lane: packets and durations in Node, the first
// frame and the audio decoded in a page.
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

/** The primary video track's codec name (`avc`, `vp9`, ...). */
export async function videoTrackCodec(path) {
  const { input, track } = await openVideoTrack(path)
  try {
    return track.codec
  } finally {
    input.dispose()
  }
}

/** How many audio tracks the file carries. */
export async function audioTrackCount(path) {
  const input = new Input({ source: new FilePathSource(path), formats: ALL_FORMATS })
  try {
    return (await input.getAudioTracks()).length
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

/** Each track's own duration in ms: `{ audioMs, videoMs }`, `audioMs` null without an audio track. */
export async function trackDurations(path) {
  const input = new Input({ source: new FilePathSource(path), formats: ALL_FORMATS })
  try {
    const video = await input.getPrimaryVideoTrack()
    if (!video) throw new Error(`${path} has no video track`)
    const audio = await input.getPrimaryAudioTrack()
    return {
      audioMs: audio ? (await audio.computeDuration()) * 1000 : null,
      videoMs: (await video.computeDuration()) * 1000,
    }
  } finally {
    input.dispose()
  }
}

/** The video packets' presentation timestamps in microseconds, in presentation order. */
export async function videoTimestampsUs(path) {
  const { input, track } = await openVideoTrack(path)
  try {
    const out = []
    for await (const packet of new EncodedPacketSink(track).packets())
      out.push(Math.round(packet.timestamp * 1e6))
    return out.sort((a, b) => a - b)
  } finally {
    input.dispose()
  }
}

/**
 * Decodes the file's audio with the page's own AudioDecoder and downmixes it to mono:
 * `{ sampleRate, pcm: Float32Array, firstTimestampUs }`. Every decoded block is placed on the
 * timeline at its own `AudioData.timestamp` (the packet's presentation time, edit list applied),
 * never at its sample count from the file start, so a shifted or primed track shows as shifted;
 * samples before t = 0 are dropped. `page` needs a Playwright-style `evaluate(fn, arg)`.
 */
export async function decodeAudioMono(page, path) {
  const input = new Input({ source: new FilePathSource(path), formats: ALL_FORMATS })
  let serial
  try {
    const track = await input.getPrimaryAudioTrack()
    if (!track) throw new Error(`${path} has no audio track`)
    const config = await track.getDecoderConfig()
    if (!config) throw new Error(`${path}: no decoder config for its audio track`)
    const chunks = []
    for await (const packet of new EncodedPacketSink(track).packets())
      chunks.push({
        type: packet.type,
        timestamp: Math.round(packet.timestamp * 1e6),
        duration: Math.round(packet.duration * 1e6),
        data: Buffer.from(packet.data).toString('base64'),
      })
    serial = {
      config: {
        codec: config.codec,
        sampleRate: config.sampleRate,
        numberOfChannels: config.numberOfChannels,
        description: config.description
          ? Buffer.from(new Uint8Array(config.description)).toString('base64')
          : undefined,
      },
      chunks,
    }
  } finally {
    input.dispose()
  }
  const out = await page.evaluate(async ({ config, chunks }) => {
    const fromBase64 = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0))
    const blocks = []
    let failure = null
    const decoder = new AudioDecoder({
      output: (data) => {
        const frames = data.numberOfFrames
        const mono = new Float32Array(frames)
        const plane = new Float32Array(frames)
        for (let ch = 0; ch < data.numberOfChannels; ch++) {
          data.copyTo(plane, { planeIndex: ch, format: 'f32-planar' })
          for (let i = 0; i < frames; i++) mono[i] += plane[i] / data.numberOfChannels
        }
        blocks.push({ timestamp: data.timestamp, sampleRate: data.sampleRate, mono })
        data.close()
      },
      error: (error) => {
        failure = error
      },
    })
    decoder.configure({
      ...config,
      description: config.description ? fromBase64(config.description) : undefined,
    })
    for (const c of chunks)
      decoder.decode(
        new EncodedAudioChunk({
          type: c.type,
          timestamp: c.timestamp,
          duration: c.duration,
          data: fromBase64(c.data),
        }),
      )
    await decoder.flush()
    decoder.close()
    if (failure) throw failure
    if (blocks.length === 0) throw new Error('the audio track decoded to nothing')
    const sampleRate = blocks[0].sampleRate
    const at = (b) => Math.round((b.timestamp * sampleRate) / 1e6)
    const length = Math.max(...blocks.map((b) => at(b) + b.mono.length))
    const pcm = new Float32Array(Math.max(0, length))
    for (const b of blocks) {
      const start = at(b)
      const skip = Math.max(0, -start)
      pcm.set(b.mono.subarray(skip), start + skip)
    }
    const bytes = new Uint8Array(pcm.buffer)
    let text = ''
    for (let i = 0; i < bytes.length; i += 0x8000)
      text += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
    return { sampleRate, firstTimestampUs: blocks[0].timestamp, base64: btoa(text) }
  }, serial)
  const bytes = Buffer.from(out.base64, 'base64')
  const pcm = new Float32Array(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length),
  )
  return { sampleRate: out.sampleRate, pcm, firstTimestampUs: out.firstTimestampUs }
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
