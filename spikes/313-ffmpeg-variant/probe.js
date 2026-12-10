import {
  Output,
  MkvOutputFormat,
  AppendOnlyStreamTarget,
  CanvasSource,
  AudioSampleSource,
  AudioSample,
} from './node_modules/mediabunny/dist/bundles/mediabunny.mjs'

const FRAMES = 240
function draw(ctx, w, h, i) {
  const g = ctx.createLinearGradient((i * 7) % w, 0, w, h)
  g.addColorStop(0, `hsl(${(i * 3) % 360},70%,45%)`)
  g.addColorStop(1, '#123')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, w, h)
  for (let k = 0; k < 40; k++) {
    ctx.fillStyle = `hsl(${(k * 29 + i * 5) % 360},80%,60%)`
    ctx.fillRect((k * 97 + i * (3 + (k % 5))) % w, (k * 53 + i * 2) % h, w / 16, h / 16)
  }
}
function toI420(rgba, w, h, out) {
  let yi = 0
  const uo = w * h,
    vo = uo + ((w * h) >> 2),
    cw = w >> 1
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const p = (y * w + x) * 4,
        r = rgba[p],
        g = rgba[p + 1],
        b = rgba[p + 2]
      out[yi++] = (66 * r + 129 * g + 25 * b + 4224) >> 8
      if (!(y & 1) && !(x & 1)) {
        const c = (y >> 1) * cw + (x >> 1)
        out[uo + c] = (-38 * r - 74 * g + 112 * b + 32896) >> 8
        out[vo + c] = (112 * r - 94 * g - 18 * b + 32896) >> 8
      }
    }
}
async function runA(w, h, fps, audioCodec) {
  const name = `A-${w}x${h}p${fps}-${audioCodec}`
  const canvas = new OffscreenCanvas(w, h),
    ctx = canvas.getContext('2d')
  await spike.start({ name, variant: 'A', w, h, fps })
  const writable = new WritableStream({
    write: (chunk) => spike.push(new Uint8Array(chunk.slice())),
  })
  const output = new Output({
    format: new MkvOutputFormat({ appendOnly: true }),
    target: new AppendOnlyStreamTarget(writable),
  })
  const v = new CanvasSource(canvas, {
    codec: 'vp9',
    bitrate: 20e6,
    hardwareAcceleration: 'prefer-software',
    latencyMode: 'quality',
  })
  const a = new AudioSampleSource({ codec: audioCodec, bitrate: 160e3 })
  output.addVideoTrack(v, { frameRate: fps })
  output.addAudioTrack(a)
  await output.start()
  const spf = 48000 / fps
  for (let i = 0; i < FRAMES; i++) {
    draw(ctx, w, h, i)
    await v.add(i / fps, 1 / fps)
    const pcm = new Int16Array(spf * 2)
    for (let s = 0; s < spf; s++)
      pcm[2 * s] = pcm[2 * s + 1] = Math.sin(((i * spf + s) / 48000) * 440 * 6.283) * 8000
    const smp = new AudioSample({
      data: pcm,
      format: 's16',
      numberOfChannels: 2,
      sampleRate: 48000,
      timestamp: i / fps,
    })
    await a.add(smp)
    smp.close()
  }
  await output.finalize()
  return { name, ...(await spike.finish()), frames: FRAMES }
}
async function runB(w, h, fps) {
  const name = `B-${w}x${h}p${fps}`
  const canvas = new OffscreenCanvas(w, h),
    ctx = canvas.getContext('2d', { willReadFrequently: true })
  await spike.start({ name, variant: 'B', w, h, fps })
  const buf = new Uint8Array((w * h * 3) / 2)
  for (let i = 0; i < FRAMES; i++) {
    draw(ctx, w, h, i)
    toI420(ctx.getImageData(0, 0, w, h).data, w, h, buf)
    await spike.push(buf)
  }
  return { name, ...(await spike.finish()), frames: FRAMES }
}
const results = []
const wrap = async (f) => {
  try {
    const r = await f()
    r.fps = +(FRAMES / (r.ms / 1000)).toFixed(1)
    results.push(r)
  } catch (e) {
    results.push({ error: String(e) })
  }
}
for (const [w, h, fps] of [
  [1280, 720, 30],
  [1920, 1080, 60],
]) {
  await wrap(() => runA(w, h, fps, 'pcm-s16'))
  await wrap(() => runB(w, h, fps))
}
await wrap(() => runA(1280, 720, 30, 'opus'))
spike.report({ results, ua: navigator.userAgent })
