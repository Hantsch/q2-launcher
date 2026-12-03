// The `av-sync` case of `npm run test:engine`: exports a range of a test demo with sound through
// the same page as the aac-tiers case (stamped as the export controller stamps), decodes the MP4's
// audio and checks every sound the demo plays against the onset found in the file.
//
// Expected file time = demo position - range.fromMs. The demo position of a sound is
// (svc_frame index + 1) x 100 ms + its timeofs: range.fromMs and every seek are on the engine's
// position clock, position_ms = frames_read x 100 + (cl.time - (cl.servertime - 100))
// (engine/patches/0011-*, q2l_write_state), and frame k is parsed - frames_read becoming k + 1
// (.engine-build/src/src/client/parse.c, CL_ParseFrame) - as soon as cl.time passes frame k - 1's
// servertime (client/demo.c, CL_DemoFrame), where a sound without timeofs starts at the current
// paint position (client/sound/dma.c, DMA_DriftBeginofs). The event's frame index and timeofs come
// from src/shared/demos/dm2-sounds.ts; no other term enters it. A constant offset between expected
// and found is reported and fails, it is never absorbed. --inject-audio-offset=<ms>
// shifts the decoded sound (leading silence for +, cut start for -) to show what a failure is.
//
// Writes .engine-test/av-sync/{move-fire.mp4,report.json,report.txt}. Exit 0 on pass, 1 on a sync
// failure or a failed export. step0Ms in the report is frame 0's own step, which starts before
// range.fromMs; the export cuts its sound (placeStepAudio), so it must not shift the onsets.
// (story 307)

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { importTs } from '../lib/import-ts.mjs'
import { trackDurations, videoTimestampsUs } from '../lib/mp4-probe.mjs'
import { AV_SYNC_CASE } from './golden.mjs'
import { expectedFileTimes, judge, renderText } from './av-sync.mjs'

// See the header: frame k is parsed when the position clock reaches (k + 1) x 100 ms.
const FRAME_PARSE_MS = 100

const SOUNDS_TS = fileURLToPath(new URL('../../src/shared/demos/dm2-sounds.ts', import.meta.url))
const ONSET_TS = fileURLToPath(
  new URL('../../src/renderer/src/modules/replays/export/onset.ts', import.meta.url),
)

export const AV_SYNC_SETUP = Object.freeze({
  demo: 'move-fire',
  range: Object.freeze({ fromMs: 4000, toMs: 20000 }),
  width: 1280,
  height: 720,
  fps: 30,
  seed: 1,
})

/** Leading silence for a positive offset, a cut start for a negative one. */
export function shiftPcm(pcm, sampleRate, offsetMs) {
  const samples = Math.round((Math.abs(offsetMs) * sampleRate) / 1000)
  if (offsetMs < 0) return pcm.subarray(Math.min(samples, pcm.length))
  const out = new Float32Array(pcm.length + samples)
  out.set(pcm, samples)
  return out
}

/** Interleaved s16 stereo bytes as mono float samples in [-1, 1]. */
function monoOf(bytes) {
  const s16 = new Int16Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length))
  const mono = new Float32Array(s16.length / 2)
  for (let i = 0; i < mono.length; i++) mono[i] = (s16[2 * i] + s16[2 * i + 1]) / 65536
  return mono
}

/**
 * `runExport(options)` resolves with the Electron exit code of one export page run (see
 * scripts/engine/page/export-main.mjs); options: label, tier, range, width, height, fps, seed,
 * out, meta, pcm.
 */
export async function runAvSyncCase({ runExport, demosDir, outDir, injectAudioOffsetMs = 0 }) {
  const { demo, range, width, height, fps, seed } = AV_SYNC_SETUP
  const log = (line) => console.log(`test:engine: ${AV_SYNC_CASE}: ${line}`)
  const error = (line) => {
    console.error(`test:engine: ${AV_SYNC_CASE}: ${line}`)
    return 1
  }
  rmSync(outDir, { recursive: true, force: true })
  mkdirSync(outDir, { recursive: true })
  const out = join(outDir, `${demo}.mp4`)
  const meta = join(outDir, 'export.json')
  const pcmPath = join(outDir, 'audio-mono.f32')
  log(`${demo} ${range.fromMs}-${range.toMs} ms, ${width}x${height}, ${fps} fps, seed ${seed}`)
  const startedAt = Date.now()
  const code = await runExport({
    label: AV_SYNC_CASE,
    tier: 'auto',
    range,
    width,
    height,
    fps,
    seed,
    out,
    meta,
    pcm: pcmPath,
    rawAudio: true,
  })
  if (code !== 0) return error(`the export failed (exit ${code})`)
  if (!existsSync(out) || !existsSync(pcmPath)) return error('the export wrote no file')
  log(`exported in ${Math.round((Date.now() - startedAt) / 1000)} s`)

  const exportInfo = JSON.parse(readFileSync(meta, 'utf8'))
  const { sampleRate, firstTimestampUs } = JSON.parse(readFileSync(`${pcmPath}.json`, 'utf8'))
  const bytes = readFileSync(pcmPath)
  const decoded = new Float32Array(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length),
  )
  const pcm = injectAudioOffsetMs ? shiftPcm(decoded, sampleRate, injectAudioOffsetMs) : decoded

  const [{ extractSoundEvents }, { detectOnsets }] = await Promise.all([
    importTs(SOUNDS_TS),
    importTs(ONSET_TS),
  ])
  const events = extractSoundEvents(new Uint8Array(readFileSync(join(demosDir, `${demo}.dm2`))))
  const onPositionClock = events.map((e) => ({ ...e, timeMs: e.timeMs + FRAME_PARSE_MS }))
  const expected = expectedFileTimes(onPositionClock, range)
  const onsetsMs = detectOnsets(pcm, sampleRate)
  // The same onsets on the samples as they went into the encoder: a difference is the codec's.
  const rawOnsetsMs = detectOnsets(monoOf(readFileSync(`${out}.raw.s16`)), sampleRate)
  const { audioMs, videoMs } = await trackDurations(out)
  if (audioMs === null) return error(`${demo}.mp4 has no audio track`)

  const result = judge({
    expected,
    onsetsMs,
    audioDurationMs: audioMs,
    videoDurationMs: videoMs,
    videoTimestampsUs: await videoTimestampsUs(out),
    fps,
    injectedOffsetMs: injectAudioOffsetMs,
  })
  const report = {
    demo,
    range,
    width,
    height,
    fps,
    seed,
    audioEncoder: exportInfo.audioEncoder,
    audioCodec: exportInfo.audioCodec,
    step0Ms: exportInfo.firstSteps?.[0]?.stepMs ?? null,
    export: exportInfo,
    audio: { sampleRate, firstTimestampUs, audioMs, videoMs },
    onsetsMs,
    rawOnsetsMs,
    ...result,
  }
  const text = [
    `${AV_SYNC_CASE}: ${demo} ${range.fromMs}-${range.toMs} ms, ${width}x${height} ${fps} fps, audio ${exportInfo.audioEncoder} ${exportInfo.audioCodec}`,
    `step0: ${exportInfo.firstSteps?.[0]?.stepMs ?? 'n/a'} ms (cut from the track)`,
    renderText(result),
  ].join('\n')
  writeFileSync(join(outDir, 'report.json'), `${JSON.stringify(report, null, 2)}\n`)
  writeFileSync(join(outDir, 'report.txt'), `${text}\n`)
  for (const line of text.split('\n'))
    (result.pass ? console.log : console.error)(`test:engine: ${line}`)
  return result.pass ? 0 : 1
}
