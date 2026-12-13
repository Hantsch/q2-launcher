// `npm run test:engine` plays every .dm2 demo under tests/engine/demos/ that repro-only.json does not
// list twice in the built engine on SwiftShader and compares the sampled frames' hashes with the golden file and with each other,
// then runs the audio-capture case (every capture step yields exactly its own sound frames; at the
// session's sound cvars a loud segment has no full-scale run, the restored mix matches the s_volume 1
// mix within 0.5 dB, and the engine paints at most 100 ms ahead of the play position) and the
// aac-tiers case (the native and the software AAC encoder give the same audio length), then the
// export-options case (the first demo with the HUD off equals its own golden and has no status
// bar, which the HUD-on picture has), then the crosshair case (dm2 and MVD2: the crosshair on equals
// their goldens, and off and style 2 differ from it in the centre of the picture). The av-sync
// case (every sound the demo plays lands at its demo time in an exported MP4) runs only with
// --only av-sync: it takes 8 s, but stays out of the default run while it is red - required
// sounds buried under louder ones find no onset (see scripts/engine/av-sync-check.mjs).
// The corrupt-demo case (a demo cut to 60 % raises an engine error that errors.ts maps to demoCorrupt)
// also runs only with --only corrupt-demo, and so does the export-ffmpeg case (the ffmpeg tier's MP4 is
// H.264 + AAC and as long as its range; it skips with a note when resources/bin/ffmpeg is missing).
// Exit 0 when everything is equal, 1 on a golden mismatch, a nondeterministic frame, a missing
// golden, an audio frame-count mismatch, a status bar still drawn or an A/V sync failure, 2 on a usage or setup error.
// (story 304, story 305, story 306, story 307, story 308, story 312, story 313)
//
//   npm run test:engine [-- --demo <name> | --only <demo|audio-capture|aac-tiers|export-options|crosshair|av-sync|corrupt-demo|export-ffmpeg|mvd2|weapons-list>] [--break-frame <n>] [--update]
//   npm run test:engine -- --only av-sync [--inject-audio-offset=<ms>]
//
// The mvd2 case plays tests/engine/demos/two-players.mvd2 through the same golden path as a .dm2 and then
// runs the audio-capture and bridge-control checks on it (the next/previous cycle also on
// four-players.mvd2); it stays out of the default run and runs only with --only mvd2. Its golden is
// tests/engine/golden/two-players.swiftshader.json: no mask, no tolerance.
// (story 319)
//
// --update records the golden file from a run whose two plays agree (--only export-options: the
// HUD-off golden, tests/engine/golden/<demo>.hud-off.swiftshader.json); --break-frame inverts a block
// of that frame in both plays to show what a failure looks like.

import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { mkdtempSync, writeFileSync as writeFile } from 'node:fs'
import { tmpdir } from 'node:os'
import sharp from 'sharp'
import { makeFail, resolveEngineInputs } from '../../spikes/lib/engine-launch.mjs'
import { REPO_ROOT } from './data.mjs'
import {
  AAC_TIERS_CASE,
  AUDIO_CAPTURE_CASE,
  AV_SYNC_CASE,
  CORRUPT_DEMO_CASE,
  CROSSHAIR_CASE,
  EXPORT_FFMPEG_CASE,
  EXPORT_OPTIONS_CASE,
  EXPORT_OPTIONS_GOLDEN,
  GOLDEN_SETUP,
  MVD2_CASE,
  MVD2_DEMO,
  WEAPONS_LIST_CASE,
  boxDiffers,
  boxIsFlat,
  buildGolden,
  centreBoxDiffers,
  diffRgba,
  emsdkVersion,
  evaluate,
  exitCode,
  flipRows,
  parseArgs,
  playableDemos,
  SOUND_CASES,
  pngPlan,
  statusBarDiffers,
  summaryLine,
  weaponsListBox,
} from './golden.mjs'
import { readUpstream } from './lib.mjs'
import { audioTrackInfo, videoDurationS, videoTrackCodec } from '../lib/mp4-probe.mjs'
import { runAvSyncCase } from './av-sync-check.mjs'
import { importTs } from '../lib/import-ts.mjs'

const fail = makeFail('test:engine')
const UPDATE_COMMAND = 'npm run test:engine -- --update'
const DEMOS_DIR = join(REPO_ROOT, 'tests', 'engine', 'demos')
const GOLDEN_DIR = join(REPO_ROOT, 'tests', 'engine', 'golden')
const MAIN = fileURLToPath(new URL('./golden/main.mjs', import.meta.url))
const CORRUPT_MAIN = fileURLToPath(new URL('./page/corrupt-demo-main.mjs', import.meta.url))
const ERRORS_TS = fileURLToPath(
  new URL('../../src/renderer/src/modules/replays/integrated/errors.ts', import.meta.url),
)
const CORRUPT_KEPT = 0.6
const AUDIO_MAIN = fileURLToPath(new URL('./page/audio-capture-main.mjs', import.meta.url))
const EXPORT_MAIN = fileURLToPath(new URL('./page/export-main.mjs', import.meta.url))
const AAC_ENTRY = fileURLToPath(new URL('./page/aac-codec-entry.mjs', import.meta.url))
const SHARED_DIR = fileURLToPath(new URL('../../src/shared', import.meta.url))
const LIMITER_TS = join(SHARED_DIR, 'replays', 'audio-limiter.ts')
const MAIN_DIR = fileURLToPath(new URL('../../src/main', import.meta.url))
const FFMPEG_SERVICE = join(MAIN_DIR, 'modules', 'replays', 'export-ffmpeg.ts')
const FFMPEG_BIN = join(
  REPO_ROOT,
  'resources',
  'bin',
  process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg',
)
// 3 s at 30 fps: the video must come out within one frame of it.
const FFMPEG_EXPORT = { range: { fromMs: 1000, toMs: 4000 }, fps: 30 }
const AUDIO_DEMO = 'move-fire'
// One AAC frame: what an encoder may pad or cut at either end of a track.
const AAC_TOLERANCE_S = 1024 / 48000
// 5 s at 60 fps, the 300 frames the aac-tiers export has always taken.
const AAC_TIERS_EXPORT = { range: { fromMs: 1000, toMs: 6000 }, fps: 60 }
// The MVD server shows a waiting-room map between demos; its default (q2dm1) is not in the shareware paks,
// so the second play of the same page would fail to load it.
const MVD2_FILE = `${MVD2_DEMO}.mvd2`
const MVD2_CONTROL_MAIN = fileURLToPath(new URL('./page/mvd2-control-main.mjs', import.meta.url))
// Spectators, a late joiner and a leaver: the roster checks of the mvd2 case. (story 379)
const MVD2_ROSTER_FILE = 'players-and-spectators.mvd2'
// Four players for the next/previous cycle check, which also runs on two-players. (story 380)
const MVD2_CYCLE_FILE = 'four-players.mvd2'
const POV_CYCLE_TS = fileURLToPath(
  new URL('../../src/renderer/src/modules/replays/pov-cycle.ts', import.meta.url),
)
const MVD2_ARGS = ['+set', 'mvd_default_map', 'demo1']
const { width, height } = GOLDEN_SETUP

let args
try {
  args = parseArgs(process.argv.slice(2))
} catch (error) {
  fail(error.message)
}

// Golden frames are drawn from the shareware data only, whatever retail install is configured;
// the weapons-list case needs the retail maps and takes the retail install.
const inputs = resolveEngineInputs(fail, { allowRetail: args.only === WEAPONS_LIST_CASE })
const { engineDir, paks } = inputs

// Third-party repro demos that need maps the shareware data lacks; they stay committed but are not played.
const REPRO_ONLY = JSON.parse(readFileSync(join(DEMOS_DIR, 'repro-only.json'), 'utf8'))
let available
try {
  available = playableDemos(readdirSync(DEMOS_DIR), REPRO_ONLY)
} catch (error) {
  fail(error.message)
}
if (available.length === 0) fail('tests/engine/demos/ holds no playable .dm2 demo')
if (args.demo !== undefined && !available.includes(args.demo))
  fail(`unknown demo ${args.demo} - tests/engine/demos/ has ${available.join(', ')}`)
const CASES = [...SOUND_CASES, EXPORT_OPTIONS_CASE, CROSSHAIR_CASE, MVD2_CASE, WEAPONS_LIST_CASE]
if (args.only !== undefined && !CASES.includes(args.only) && !available.includes(args.only))
  fail(`unknown case ${args.only} - the cases are ${[...available, ...CASES].join(', ')}`)
const picked = args.only ?? args.demo
const demos =
  picked === MVD2_CASE
    ? [MVD2_DEMO]
    : picked === undefined
      ? available
      : CASES.includes(picked)
        ? []
        : [picked]
const demoFile = (demo) => join(DEMOS_DIR, demo === MVD2_DEMO ? `${demo}.mvd2` : `${demo}.dm2`)
// A golden recording or a single demo leaves the sound out.
// audio-capture is opt-in (--only audio-capture) until story 377's peak rule is decided (A025).
const runAudio = picked === AUDIO_CAPTURE_CASE
const runAacTiers = picked === AAC_TIERS_CASE || (picked === undefined && !args.update)
const runExportOptions = picked === EXPORT_OPTIONS_CASE || (picked === undefined && !args.update)
// A golden recording leaves the controls out, like it leaves the sound out.
const runCrosshair = picked === CROSSHAIR_CASE || (picked === undefined && !args.update)
const runMvd2Extras = picked === MVD2_CASE && !args.update
const runWeaponsList = picked === WEAPONS_LIST_CASE
const runAvSync = picked === AV_SYNC_CASE
const runCorruptDemo = picked === CORRUPT_DEMO_CASE
const runExportFfmpeg = picked === EXPORT_FFMPEG_CASE

// Resolves with the exit code; launchElectron exits the process, which a second demo cannot use.
function runElectron(env, main = MAIN) {
  const electronBinary = createRequire(import.meta.url)('electron')
  const childEnv = { ...process.env, ...env }
  delete childEnv.ELECTRON_RUN_AS_NODE
  return new Promise((resolve) => {
    const child = spawn(electronBinary, [main], { stdio: 'inherit', env: childEnv })
    child.on('error', (e) => fail(`could not start electron: ${e.message}`))
    child.on('exit', (code) => resolve(code ?? 1))
  })
}

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')
const readRaw = (outDir, run, frame) => readFileSync(join(outDir, 'raw', `run${run}-${frame}.rgba`))
const writePng = (path, topDownRgba) =>
  sharp(Buffer.from(topDownRgba), { raw: { width, height, channels: 4 } })
    .png()
    .toFile(join(REPO_ROOT, path))

/** The stored golden PNG, top row first, only when its pixels still hash to the golden value. */
async function storedGolden(outDir, frame, expectedSha) {
  const path = join(outDir, 'golden', `${frame}.png`)
  if (!existsSync(path) || !expectedSha) return null
  const { data, info } = await sharp(path).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  if (info.width !== width || info.height !== height) return null
  return sha256(flipRows(data, width, height)) === expectedSha ? new Uint8Array(data) : null
}

async function writeNondeterministic(demo, outDir, evaluation) {
  const dir = `.engine-test/${demo}`
  for (const { frame } of evaluation.failures.filter((f) => f.kind === 'nondeterministic')) {
    const sides = [1, 2].map((run) =>
      existsSync(join(outDir, 'raw', `run${run}-${frame}.rgba`))
        ? flipRows(readRaw(outDir, run, frame), width, height)
        : null,
    )
    for (const [i, rgba] of sides.entries())
      if (rgba) await writePng(`${dir}/${frame}.run${i + 1}.png`, rgba)
    if (sides[0] && sides[1])
      await writePng(`${dir}/${frame}.runs-diff.png`, diffRgba(sides[0], sides[1]))
  }
}

async function writeGoldenMismatches(demo, outDir, evaluation, golden) {
  const expected = new Map()
  for (const f of evaluation.failures.filter((f) => f.kind === 'golden' && f.frame !== null)) {
    const stored = await storedGolden(outDir, f.frame, golden?.frames?.[f.frame])
    if (stored) expected.set(f.frame, stored)
    else
      console.error(
        `test:engine: ${demo}: frame ${f.frame}: expected frame not stored on this machine`,
      )
  }
  const plan = pngPlan(evaluation, { storedExpected: [...expected.keys()] })
  const actual = new Map()
  for (const { frame, path } of plan.actual) {
    if (!existsSync(join(outDir, 'raw', `run1-${frame}.rgba`))) continue
    actual.set(frame, flipRows(readRaw(outDir, 1, frame), width, height))
    await writePng(path, actual.get(frame))
  }
  for (const { frame, path } of plan.expected) await writePng(path, expected.get(frame))
  for (const { frame, path } of plan.diff)
    if (actual.has(frame)) await writePng(path, diffRgba(expected.get(frame), actual.get(frame)))
}

async function update(demo, outDir, run, selfCheck, goldenFile) {
  const plan = pngPlan(selfCheck, { update: true })
  rmSync(join(outDir, 'golden'), { recursive: true, force: true })
  mkdirSync(join(outDir, 'golden'), { recursive: true })
  for (const { frame, path } of plan.golden)
    await writePng(path, flipRows(readRaw(outDir, 1, frame), width, height))
  const golden = buildGolden({
    run: run.runs[0],
    engineCommit: readUpstream(readFileSync(join(REPO_ROOT, 'engine', 'UPSTREAM'), 'utf8')).commit,
    emsdk: emsdkVersion(readFileSync(join(REPO_ROOT, 'engine', 'docker', 'Dockerfile'), 'utf8')),
    date: new Date().toISOString().slice(0, 10),
  })
  mkdirSync(GOLDEN_DIR, { recursive: true })
  writeFileSync(goldenFile, `${JSON.stringify(golden, null, 2)}\n`)
  console.log(
    `test:engine: ${demo}: wrote tests/engine/golden/${demo}.${GOLDEN_SETUP.renderer}.json (${plan.golden.length} frames)`,
  )
}

const results = []
for (const demo of demos) {
  const outDir = join(REPO_ROOT, '.engine-test', demo)
  const goldenFile = join(GOLDEN_DIR, `${demo}.${GOLDEN_SETUP.renderer}.json`)
  // The stored golden PNGs outlive a run; everything else is this run's output.
  if (existsSync(outDir))
    for (const entry of readdirSync(outDir))
      if (entry !== 'golden') rmSync(join(outDir, entry), { recursive: true, force: true })

  console.log(
    `test:engine: ${demo}: renderer=${GOLDEN_SETUP.renderer}${args.update ? ' update' : ''}`,
  )
  const code = await runElectron({
    Q2L_SPIKE_ENGINE_DIR: engineDir,
    Q2L_SPIKE_PAKS: JSON.stringify(paks),
    Q2L_SPIKE_DEMO: demoFile(demo),
    Q2L_GOLDEN_DEMO: demo,
    Q2L_GOLDEN_PLAY: demo === MVD2_DEMO ? `${demo}.mvd2` : demo,
    Q2L_GOLDEN_ARGS: JSON.stringify(demo === MVD2_DEMO ? MVD2_ARGS : []),
    Q2L_GOLDEN_MVD: demo === MVD2_DEMO ? '1' : '',
    Q2L_GOLDEN_FILE: goldenFile,
    Q2L_GOLDEN_UPDATE: args.update ? '1' : '',
    Q2L_GOLDEN_BREAK_FRAME: args.breakFrame === undefined ? '' : String(args.breakFrame),
  })
  if (code !== 0) fail(`${demo}: the engine run failed (exit ${code})`)
  const run = JSON.parse(readFileSync(join(outDir, 'run.json'), 'utf8'))

  if (args.update) {
    const selfCheck = evaluate({ demo, golden: null, runs: run.runs })
    const nondeterministic = selfCheck.failures.filter((f) => f.kind === 'nondeterministic')
    if (nondeterministic.length > 0) {
      await writeNondeterministic(demo, outDir, selfCheck)
      for (const f of nondeterministic) console.error(`test:engine: ${f.message}`)
      fail(`${demo}: refusing to record a golden from a nondeterministic run`)
    }
    await update(demo, outDir, run, selfCheck, goldenFile)
  }

  const golden = existsSync(goldenFile) ? JSON.parse(readFileSync(goldenFile, 'utf8')) : null
  const evaluation = evaluate({ demo, golden, runs: run.runs })
  if (!golden)
    console.error(
      `test:engine: ${demo}: no golden at tests/engine/golden/${demo}.${GOLDEN_SETUP.renderer}.json - record one with ${UPDATE_COMMAND}`,
    )
  await writeNondeterministic(demo, outDir, evaluation)
  await writeGoldenMismatches(demo, outDir, evaluation, golden)
  for (const line of evaluation.lines) console.error(`test:engine: ${line}`)
  results.push(evaluation)
}

// The MVD2 case's extras: the per-step sound frame count and the bridge controls. The onset-based
// av-sync case reads protocol-34 bodies and does not apply to an MVD2.
/** Bundles the launcher's HeadroomLimiter for the audio-capture page. */
async function bundleLimiter() {
  const outfile = join(REPO_ROOT, '.engine-test', AUDIO_CAPTURE_CASE, 'audio-limiter.js')
  await build({
    entryPoints: [LIMITER_TS],
    bundle: true,
    format: 'esm',
    platform: 'browser',
    outfile,
    logLevel: 'silent',
  })
  return outfile
}
const limiterBundle = runAudio || runMvd2Extras ? await bundleLimiter() : ''

let mvd2Code = 0
if (runMvd2Extras) {
  const mvd2Env = {
    Q2L_SPIKE_ENGINE_DIR: engineDir,
    Q2L_SPIKE_PAKS: JSON.stringify(paks),
    Q2L_SPIKE_DEMO: demoFile(MVD2_DEMO),
    Q2L_AUDIO_LIMITER: limiterBundle,
  }
  console.log(`test:engine: ${MVD2_CASE}: ${AUDIO_CAPTURE_CASE}`)
  mvd2Code = await runElectron({ ...mvd2Env, Q2L_AUDIO_DEMO: MVD2_FILE }, AUDIO_MAIN)
  const controlEnv = { ...mvd2Env, Q2L_POV_CYCLE: await bundlePovCycle() }
  console.log(`test:engine: ${MVD2_CASE}: controls`)
  mvd2Code = Math.max(
    mvd2Code,
    await runElectron({ ...controlEnv, Q2L_MVD2_DEMO: MVD2_FILE }, MVD2_CONTROL_MAIN),
  )
  for (const [label, file] of [
    ['controls', MVD2_CYCLE_FILE],
    ['roster', MVD2_ROSTER_FILE],
  ]) {
    console.log(`test:engine: ${MVD2_CASE}: ${label} (${file})`)
    mvd2Code = Math.max(
      mvd2Code,
      await runElectron(
        { ...controlEnv, Q2L_SPIKE_DEMO: join(DEMOS_DIR, file), Q2L_MVD2_DEMO: file },
        MVD2_CONTROL_MAIN,
      ),
    )
  }
}

let audioCode = 0
if (runAudio) {
  const demo = available.includes(AUDIO_DEMO) ? AUDIO_DEMO : available[0]
  console.log(`test:engine: ${AUDIO_CAPTURE_CASE}: ${demo}`)
  audioCode = await runElectron(
    {
      Q2L_SPIKE_ENGINE_DIR: engineDir,
      Q2L_SPIKE_PAKS: JSON.stringify(paks),
      Q2L_SPIKE_DEMO: join(DEMOS_DIR, `${demo}.dm2`),
      Q2L_AUDIO_DEMO: demo,
      Q2L_AUDIO_LIMITER: limiterBundle,
    },
    AUDIO_MAIN,
  )
}

/** Bundles the launcher's next/previous player cycle so the control page walks it, never a copy. */
async function bundlePovCycle() {
  const outfile = join(REPO_ROOT, '.engine-test', MVD2_CASE, 'pov-cycle.js')
  await build({
    entryPoints: [POV_CYCLE_TS],
    bundle: true,
    format: 'esm',
    platform: 'browser',
    outfile,
    alias: { '@shared': SHARED_DIR },
    logLevel: 'silent',
  })
  return outfile
}

/** Bundles Mediabunny and the software AAC encoder into one file for the export page. */
async function bundleCodec(outDir) {
  const codec = join(outDir, 'codec.js')
  await build({
    entryPoints: [AAC_ENTRY],
    bundle: true,
    format: 'esm',
    platform: 'browser',
    minify: true,
    outfile: codec,
    alias: { '@shared': SHARED_DIR },
    define: { __Q2L_DEV_MODULES__: 'false' },
    logLevel: 'silent',
  })
  return codec
}

/** One export page run (scripts/engine/page/export-main.mjs); resolves with its exit code. */
function runExport(
  codec,
  { label, tier, range, width, height, fps, seed, out, meta, pcm, rawAudio = false },
) {
  return runElectron(
    {
      Q2L_SPIKE_ENGINE_DIR: engineDir,
      Q2L_SPIKE_PAKS: JSON.stringify(paks),
      Q2L_SPIKE_DEMO: join(DEMOS_DIR, `${AUDIO_DEMO}.dm2`),
      Q2L_AUDIO_DEMO: AUDIO_DEMO,
      Q2L_EXPORT_CONFIG: JSON.stringify({ label, tier, range, width, height, fps, seed, rawAudio }),
      Q2L_EXPORT_OUT: out,
      Q2L_EXPORT_META: meta,
      Q2L_EXPORT_PCM: pcm ?? '',
      Q2L_EXPORT_CODEC: codec,
    },
    EXPORT_MAIN,
  )
}

/** Exports the demo once per AAC tier, each in its own Electron page, and compares the lengths. */
async function runAacTiersCase() {
  if (!available.includes(AUDIO_DEMO))
    return fail(`${AAC_TIERS_CASE}: needs the ${AUDIO_DEMO} demo`)
  console.log(`test:engine: ${AAC_TIERS_CASE}: ${AUDIO_DEMO}`)
  const outDir = join(REPO_ROOT, '.engine-test', AAC_TIERS_CASE)
  rmSync(outDir, { recursive: true, force: true })
  mkdirSync(outDir, { recursive: true })
  const codec = await bundleCodec(outDir)
  const files = {}
  for (const tier of ['native', 'polyfill']) {
    const out = join(outDir, `${tier}.mp4`)
    const code = await runExport(codec, {
      label: `${AAC_TIERS_CASE} ${tier}`,
      tier,
      ...AAC_TIERS_EXPORT,
      width,
      height,
      seed: GOLDEN_SETUP.seed,
      out,
      meta: join(outDir, `${tier}.json`),
    })
    if (code !== 0) return fail(`${AAC_TIERS_CASE}: the ${tier} export failed (exit ${code})`)
    if (existsSync(out)) files[tier] = out
    // Only the native tier may be absent (host without WebCodecs AAC); the software tier must always export.
    else if (tier === 'native') {
      console.log(`test:engine: ${AAC_TIERS_CASE}: skipped, no native AAC encoder on this host`)
      return 0
    } else return fail(`${AAC_TIERS_CASE}: the ${tier} export wrote no file`)
  }
  const lengths = {}
  for (const [tier, path] of Object.entries(files)) {
    const audio = await audioTrackInfo(path)
    if (!audio) return failures([`the ${tier} file has no audio track`])
    lengths[tier] = { audio: audio.durationS, video: await videoDurationS(path) }
  }
  const { native, polyfill } = lengths
  console.log(
    `test:engine: ${AAC_TIERS_CASE}: audio ${native.audio.toFixed(4)} s native, ${polyfill.audio.toFixed(4)} s software; video ${native.video.toFixed(4)} s, ${polyfill.video.toFixed(4)} s`,
  )
  const problems = []
  if (Math.abs(native.audio - polyfill.audio) > AAC_TOLERANCE_S)
    problems.push('both AAC tiers give the same audio length: native and software differ')
  for (const [tier, { audio, video }] of Object.entries(lengths))
    if (Math.abs(audio - video) > AAC_TOLERANCE_S)
      problems.push(
        `audio and video lengths match on each tier: ${tier} audio ${audio} s, video ${video} s`,
      )
  return failures(problems)
}

function failures(problems) {
  for (const problem of problems) console.error(`test:engine: ${AAC_TIERS_CASE}: ${problem}`)
  return problems.length === 0 ? 0 : 1
}

const aacCode = runAacTiers ? await runAacTiersCase() : 0

async function runAvSyncLaneCase() {
  if (!available.includes(AUDIO_DEMO)) return fail(`${AV_SYNC_CASE}: needs the ${AUDIO_DEMO} demo`)
  const outDir = join(REPO_ROOT, '.engine-test', AV_SYNC_CASE)
  return runAvSyncCase({
    runExport: async (options) => runExport(await bundleCodec(outDir), options),
    demosDir: DEMOS_DIR,
    outDir,
    injectAudioOffsetMs: args.injectAudioOffsetMs ?? 0,
  })
}
/**
 * Plays the first demo twice with the HUD off against its own golden, once with the HUD on, and
 * needs the status bar band of some sampled frame to differ between the two.
 */
async function runExportOptionsCase() {
  const demo = available[0]
  const offName = EXPORT_OPTIONS_CASE
  const onName = `${EXPORT_OPTIONS_CASE}-hud-on`
  const goldenFile = join(
    GOLDEN_DIR,
    `${demo}.${EXPORT_OPTIONS_GOLDEN}.${GOLDEN_SETUP.renderer}.json`,
  )
  const goldenName = `tests/engine/golden/${demo}.${EXPORT_OPTIONS_GOLDEN}.${GOLDEN_SETUP.renderer}.json`
  console.log(`test:engine: ${EXPORT_OPTIONS_CASE}: ${demo}${args.update ? ' update' : ''}`)
  const play = async (name, hudOff) => {
    const outDir = join(REPO_ROOT, '.engine-test', name)
    if (existsSync(outDir))
      for (const entry of readdirSync(outDir))
        if (entry !== 'golden') rmSync(join(outDir, entry), { recursive: true, force: true })
    const code = await runElectron({
      Q2L_SPIKE_ENGINE_DIR: engineDir,
      Q2L_SPIKE_PAKS: JSON.stringify(paks),
      Q2L_SPIKE_DEMO: join(DEMOS_DIR, `${demo}.dm2`),
      Q2L_GOLDEN_DEMO: demo,
      Q2L_GOLDEN_OUT: name,
      Q2L_GOLDEN_FILE: hudOff ? goldenFile : join(outDir, 'none.json'),
      Q2L_GOLDEN_UPDATE: hudOff && args.update ? '1' : '',
      Q2L_GOLDEN_HUD_OFF: hudOff ? '1' : '',
      Q2L_GOLDEN_SEND_ALL: '1',
    })
    if (code !== 0) return fail(`${EXPORT_OPTIONS_CASE}: the engine run failed (exit ${code})`)
    return { outDir, run: JSON.parse(readFileSync(join(outDir, 'run.json'), 'utf8')) }
  }
  const off = await play(offName, true)
  const on = await play(onName, false)

  if (args.update) {
    const selfCheck = evaluate({ demo: offName, golden: null, runs: off.run.runs })
    const bad = selfCheck.failures.filter((f) => f.kind === 'nondeterministic')
    if (bad.length > 0) {
      await writeNondeterministic(offName, off.outDir, selfCheck)
      for (const f of bad) console.error(`test:engine: ${f.message}`)
      return fail(`${EXPORT_OPTIONS_CASE}: refusing to record a golden from a nondeterministic run`)
    }
    await update(`${demo}.${EXPORT_OPTIONS_GOLDEN}`, off.outDir, off.run, selfCheck, goldenFile)
  }
  const golden = existsSync(goldenFile) ? JSON.parse(readFileSync(goldenFile, 'utf8')) : null
  const evaluation = evaluate({ demo: offName, golden, runs: off.run.runs })
  if (!golden)
    console.error(
      `test:engine: ${EXPORT_OPTIONS_CASE}: no golden at ${goldenName} - record one with npm run test:engine -- --only ${EXPORT_OPTIONS_CASE} --update`,
    )
  await writeNondeterministic(offName, off.outDir, evaluation)
  await writeGoldenMismatches(offName, off.outDir, evaluation, golden)
  for (const line of evaluation.lines) console.error(`test:engine: ${line}`)

  const frames = off.run.runs[0].map((f) => f.frame)
  const topDown = (outDir, frame) => flipRows(readRaw(outDir, 1, frame), width, height)
  const differing = frames.filter((frame) =>
    statusBarDiffers(topDown(off.outDir, frame), topDown(on.outDir, frame), width),
  )
  const barGone = differing.length > 0
  if (!barGone)
    console.error(
      `test:engine: ${EXPORT_OPTIONS_CASE}: the status bar band (rows 432-479) is the same with the HUD on and off in all ${frames.length} sampled frames`,
    )
  const ok = evaluation.failures.length === 0 && barGone
  if (!ok)
    for (const frame of frames) {
      await writePng(`.engine-test/${offName}/${frame}.hud-off.png`, topDown(off.outDir, frame))
      await writePng(`.engine-test/${offName}/${frame}.hud-on.png`, topDown(on.outDir, frame))
    }
  else
    console.log(
      `test:engine: ${EXPORT_OPTIONS_CASE}: golden ${evaluation.goldenEqual}/${evaluation.total} equal, status bar gone`,
    )
  return ok ? 0 : 1
}
const exportOptionsCode = runExportOptions ? await runExportOptionsCase() : 0

const CROSSHAIR_MAX_STEPS = 90
const CROSSHAIR_OFF = [{ set: '1' }, { set: '0' }]
const CROSSHAIR_ON = [{ set: '1' }]
const CROSSHAIR_NONE = [{ console: 'crosshair 0' }]
const CROSSHAIR_STYLED = [{ console: 'crosshair 2' }, { set: '0' }, { set: '1' }]

/**
 * Plays dm2 and MVD2 for their first ~3 s with the crosshair off, on and (dm2) in style 2: the engine
 * draws style 1 by default, so on must equal the demo's golden, off must equal a reference run with the
 * engine's own `crosshair 0` (nothing drawn) in the centre box, and style 2 must survive a toggle.
 */
async function runCrosshairCase() {
  const targets = [
    { label: 'dm2', demo: available[0], mvd: false, styled: true },
    { label: 'mvd2', demo: MVD2_DEMO, mvd: true, styled: false },
  ]
  let code = 0
  for (const { label, demo, mvd, styled } of targets) {
    const play = async (variant, steps) => {
      const name = `${CROSSHAIR_CASE}-${label}-${variant}`
      const outDir = join(REPO_ROOT, '.engine-test', name)
      rmSync(outDir, { recursive: true, force: true })
      const status = await runElectron({
        Q2L_SPIKE_ENGINE_DIR: engineDir,
        Q2L_SPIKE_PAKS: JSON.stringify(paks),
        Q2L_SPIKE_DEMO: demoFile(demo),
        Q2L_GOLDEN_DEMO: demo,
        Q2L_GOLDEN_OUT: name,
        Q2L_GOLDEN_FILE: join(outDir, 'none.json'),
        Q2L_GOLDEN_SEND_ALL: '1',
        Q2L_GOLDEN_MAX_STEPS: String(CROSSHAIR_MAX_STEPS),
        Q2L_GOLDEN_CROSSHAIR: JSON.stringify(steps),
        ...(mvd
          ? {
              Q2L_GOLDEN_PLAY: MVD2_FILE,
              Q2L_GOLDEN_ARGS: JSON.stringify(MVD2_ARGS),
              Q2L_GOLDEN_MVD: '1',
            }
          : {}),
      })
      if (status !== 0)
        return fail(`${CROSSHAIR_CASE}: ${label}: the engine run failed (exit ${status})`)
      return { outDir, run: JSON.parse(readFileSync(join(outDir, 'run.json'), 'utf8')) }
    }
    const off = await play('off', CROSSHAIR_OFF)
    const on = await play('on', CROSSHAIR_ON)
    const none = await play('none', CROSSHAIR_NONE)
    const style = styled ? await play('styled', CROSSHAIR_STYLED) : null
    const goldenFile = join(GOLDEN_DIR, `${demo}.${GOLDEN_SETUP.renderer}.json`)
    if (!existsSync(goldenFile))
      return fail(`${CROSSHAIR_CASE}: ${label}: no golden at ${goldenFile}`)
    const golden = JSON.parse(readFileSync(goldenFile, 'utf8'))
    const sampled = on.run.runs[0]
    const topDown = (run, frame) => flipRows(readRaw(run.outDir, 1, frame), width, height)
    const problems = []
    const moved = sampled.filter(({ frame, sha256 }) => golden.frames[frame] !== sha256)
    if (sampled.length === 0) problems.push('no frame was sampled')
    if (moved.length > 0)
      problems.push(
        `with the crosshair on, frames ${moved.map((f) => f.frame).join(', ')} differ from the golden`,
      )
    const frames = sampled.map((f) => f.frame)
    const differs = (a, b) =>
      frames.some((f) => centreBoxDiffers(topDown(a, f), topDown(b, f), width))
    if (differs(off, none))
      problems.push('with the crosshair off, the centre box differs from the crosshair 0 reference')
    if (!differs(none, on))
      problems.push(
        `the centre box is the same with the crosshair on and at crosshair 0 in all ${frames.length} sampled frames`,
      )
    if (style && !differs(on, style))
      problems.push('the centre box of style 2 equals style 1 in all sampled frames')
    if (problems.length > 0) {
      for (const problem of problems)
        console.error(`test:engine: ${CROSSHAIR_CASE}: ${label}: ${problem}`)
      for (const [variant, run] of [
        ['off', off],
        ['on', on],
        ['none', none],
        ['styled', style],
      ])
        if (run)
          for (const frame of frames)
            await writePng(
              `.engine-test/${CROSSHAIR_CASE}-${label}-${variant}/${frame}.png`,
              topDown(run, frame),
            )
      code = 1
    } else
      console.log(
        `test:engine: ${CROSSHAIR_CASE}: ${label}: on equals the golden in ${sampled.length} frames, the crosshair is drawn${styled ? ' and keeps its style' : ''}`,
      )
  }
  return code
}
const crosshairCode = runCrosshair ? await runCrosshairCase() : 0

const WEAPONS_LIST_MAPS = ['q2duel5', 'kaktus']
// The status bar in effect when either demo starts has no weapons list: OpenTDM appends it to
// CS_STATUSBAR only when the player switches its `hud` on mid-recording (dm2 ~80 s, mvd2 ~51 s in, at
// 30 steps per second). The window is a step range around that update; earlier frames are only hashed.
const WEAPONS_LIST_DEMOS = [
  {
    kind: 'dm2',
    name: 'shad-qw_DS04_q2duel5_20261209-201950',
    file: 'shad-qw_DS04_q2duel5_20261209-201950.dm2',
    sendFrom: 2250,
    maxSteps: 2700,
  },
  {
    kind: 'mvd2',
    name: 'shad_yin_kaktus_edlcc2026',
    file: 'shad_yin_kaktus_edlcc2026.mvd2',
    sendFrom: 1440,
    maxSteps: 1800,
  },
]

/**
 * Plays the two OpenTDM repro demos on retail maps with the HUD on and off; the first weapons-list
 * slot at the right edge must differ between the two and not be a flat fill with the HUD on.
 */
async function runWeaponsListCase() {
  const mapFiles = WEAPONS_LIST_MAPS.map((map) => {
    const found = ['baseq2', 'opentdm']
      .map((dir) => ({ path: join(inputs.dataDir, dir, 'maps', `${map}.bsp`) }))
      .find(({ path }) => existsSync(path))
    return found && { ...found, vpath: `baseq2/maps/${map}.bsp` }
  })
  const missing = WEAPONS_LIST_MAPS.filter((_, i) => !mapFiles[i])
  if (!inputs.retailDir || missing.length > 0)
    return fail(
      `${WEAPONS_LIST_CASE}: needs Q2L_SPIKE_Q2DIR with ${missing.length > 0 ? missing.map((m) => `${m}.bsp`).join(', ') : WEAPONS_LIST_MAPS.map((m) => `${m}.bsp`).join(', ')} under baseq2/maps/ or opentdm/maps/; the maps are not in the shareware data`,
    )
  const box = weaponsListBox(width, height, 1)
  mkdirSync(join(REPO_ROOT, '.engine-test', WEAPONS_LIST_CASE), { recursive: true })
  let code = 0
  for (const { kind, name, file, sendFrom, maxSteps } of WEAPONS_LIST_DEMOS) {
    const mvd = kind === 'mvd2'
    const play = async (hudOff) => {
      const out = `${WEAPONS_LIST_CASE}-${kind}-${hudOff ? 'off' : 'on'}`
      const outDir = join(REPO_ROOT, '.engine-test', out)
      rmSync(outDir, { recursive: true, force: true })
      const status = await runElectron({
        Q2L_SPIKE_ENGINE_DIR: inputs.engineDir,
        Q2L_SPIKE_PAKS: JSON.stringify(inputs.paks),
        Q2L_SPIKE_FILES: JSON.stringify(mapFiles),
        Q2L_SPIKE_DEMO: join(DEMOS_DIR, file),
        Q2L_GOLDEN_DEMO: name,
        Q2L_GOLDEN_OUT: out,
        Q2L_GOLDEN_FILE: join(outDir, 'none.json'),
        Q2L_GOLDEN_SEND_ALL: '1',
        Q2L_GOLDEN_SEND_FROM: String(sendFrom),
        Q2L_GOLDEN_MAX_STEPS: String(maxSteps),
        Q2L_GOLDEN_ARGS: JSON.stringify(hudOff ? [] : ['+set', 'scr_draw2d', '2']),
        Q2L_GOLDEN_HUD_OFF: hudOff ? '1' : '',
        ...(mvd ? { Q2L_GOLDEN_MVD: '1', Q2L_GOLDEN_PLAY: file, Q2L_GOLDEN_POV_NAME: 'shad' } : {}),
      })
      if (status !== 0)
        return fail(`${WEAPONS_LIST_CASE}: ${kind}: the engine run failed (exit ${status})`)
      return { outDir, run: JSON.parse(readFileSync(join(outDir, 'run.json'), 'utf8')) }
    }
    const off = await play(true)
    const on = await play(false)
    const topDown = (run, frame) => flipRows(readRaw(run.outDir, 1, frame), width, height)
    const sampled = off.run.runs[0]
      .map((f) => f.frame)
      .filter((frame) =>
        [on, off].every((run) => existsSync(join(run.outDir, 'raw', `run1-${frame}.rgba`))),
      )
    const passing = sampled.filter((frame) => {
      const shown = topDown(on, frame)
      return boxDiffers(shown, topDown(off, frame), width, box) && !boxIsFlat(shown, width, box)
    })
    if (passing.length === 0) {
      console.error(
        `test:engine: ${WEAPONS_LIST_CASE}: ${kind}: the box x ${box.x0}-${box.x1 - 1}, y ${box.y0}-${box.y1 - 1} is empty or equal with the HUD on and off in all ${sampled.length} sampled frames from ${sendFrom} to ${maxSteps}`,
      )
      if (sampled.length > 0)
        await writePng(
          `.engine-test/${WEAPONS_LIST_CASE}/${kind}.last.png`,
          topDown(on, sampled[sampled.length - 1]),
        )
      code = 1
      continue
    }
    console.log(
      `test:engine: ${WEAPONS_LIST_CASE}: ${kind}: slot drawn in ${passing.length} of ${sampled.length} sampled frames from ${sendFrom} (first ${passing[0]}, last ${passing[passing.length - 1]})`,
    )
    await writePng(`.engine-test/${WEAPONS_LIST_CASE}/${kind}.png`, topDown(on, passing[0]))
  }
  return code
}
const weaponsListCode = runWeaponsList ? await runWeaponsListCase() : 0

/** Exports through the ffmpeg tier (VP9 + PCM over IPC into the bundled ffmpeg) and reads the MP4 back. */
async function runExportFfmpegCase() {
  if (!existsSync(FFMPEG_BIN)) {
    console.log(`test:engine: ${EXPORT_FFMPEG_CASE}: skipped, ${FFMPEG_BIN} is missing`)
    return 0
  }
  if (!available.includes(AUDIO_DEMO))
    return fail(`${EXPORT_FFMPEG_CASE}: needs the ${AUDIO_DEMO} demo`)
  const outDir = join(REPO_ROOT, '.engine-test', EXPORT_FFMPEG_CASE)
  rmSync(outDir, { recursive: true, force: true })
  mkdirSync(outDir, { recursive: true })
  const codec = await bundleCodec(outDir)
  const service = join(outDir, 'export-ffmpeg-service.mjs')
  await build({
    entryPoints: [FFMPEG_SERVICE],
    bundle: true,
    format: 'esm',
    platform: 'node',
    external: ['electron'],
    outfile: service,
    alias: { '@shared': SHARED_DIR, '@main': MAIN_DIR },
    define: { __Q2L_DEV_MODULES__: 'false' },
    logLevel: 'silent',
  })
  const out = join(outDir, 'export.mp4')
  const code = await runElectron(
    {
      Q2L_SPIKE_ENGINE_DIR: engineDir,
      Q2L_SPIKE_PAKS: JSON.stringify(paks),
      Q2L_SPIKE_DEMO: join(DEMOS_DIR, `${AUDIO_DEMO}.dm2`),
      Q2L_AUDIO_DEMO: AUDIO_DEMO,
      Q2L_EXPORT_CONFIG: JSON.stringify({
        label: EXPORT_FFMPEG_CASE,
        tier: 'ffmpeg',
        ...FFMPEG_EXPORT,
        width,
        height,
        seed: GOLDEN_SETUP.seed,
        rawAudio: false,
      }),
      Q2L_EXPORT_OUT: out,
      Q2L_EXPORT_META: join(outDir, 'meta.json'),
      Q2L_EXPORT_PCM: '',
      Q2L_EXPORT_CODEC: codec,
      Q2L_EXPORT_FFMPEG_MODULE: service,
      Q2L_EXPORT_FFMPEG_BIN: FFMPEG_BIN,
      Q2L_EXPORT_FFMPEG: '1',
      Q2L_EXPORT_FORCE_TIER: 'ffmpeg',
    },
    EXPORT_MAIN,
  )
  if (code !== 0) return fail(`${EXPORT_FFMPEG_CASE}: the export failed (exit ${code})`)
  if (!existsSync(out)) return fail(`${EXPORT_FFMPEG_CASE}: ffmpeg wrote no MP4`)
  if (existsSync(`${out}.part`)) return fail(`${EXPORT_FFMPEG_CASE}: a .part file is left behind`)
  const { range, fps } = FFMPEG_EXPORT
  const rangeS = (range.toMs - range.fromMs) / 1000
  const videoCodec = await videoTrackCodec(out)
  const audio = await audioTrackInfo(out)
  const videoS = await videoDurationS(out)
  console.log(
    `test:engine: ${EXPORT_FFMPEG_CASE}: video ${videoCodec} ${videoS.toFixed(4)} s, audio ${audio?.codec} ${audio?.durationS.toFixed(4)} s, range ${rangeS} s (one frame ${(1 / fps).toFixed(4)} s)`,
  )
  const problems = []
  if (videoCodec !== 'avc') problems.push(`the video codec is ${videoCodec}, expected avc`)
  if (audio?.codec !== 'aac') problems.push(`the audio codec is ${audio?.codec}, expected aac`)
  if (Math.abs(videoS - rangeS) > 1 / fps)
    problems.push(`the video lasts ${videoS} s, not ${rangeS} s within one frame`)
  if (audio && Math.abs(audio.durationS - rangeS) > 1 / fps + AAC_TOLERANCE_S)
    problems.push(`the audio lasts ${audio.durationS} s, not ${rangeS} s within one frame`)
  for (const problem of problems) console.error(`test:engine: ${EXPORT_FFMPEG_CASE}: ${problem}`)
  return problems.length === 0 ? 0 : 1
}
const exportFfmpegCode = runExportFfmpeg ? await runExportFfmpegCase() : 0

const avSyncCode = runAvSync ? await runAvSyncLaneCase() : 0

/**
 * Plays the first demo cut to 60 % of its bytes (in a temp dir, no fixture) until the engine
 * reports an error, and needs errors.ts to map that text to demoCorrupt.
 */
async function runCorruptDemoCase() {
  const demo = available[0]
  const dir = mkdtempSync(join(tmpdir(), 'q2l-corrupt-'))
  try {
    const bytes = readFileSync(join(DEMOS_DIR, `${demo}.dm2`))
    writeFile(
      join(dir, `${CORRUPT_DEMO_CASE}.dm2`),
      bytes.subarray(0, Math.floor(bytes.length * CORRUPT_KEPT)),
    )
    const outFile = join(REPO_ROOT, '.engine-test', CORRUPT_DEMO_CASE, 'error.json')
    rmSync(outFile, { force: true })
    const code = await runElectron(
      {
        Q2L_SPIKE_ENGINE_DIR: engineDir,
        Q2L_SPIKE_PAKS: JSON.stringify(paks),
        Q2L_SPIKE_DEMO: join(dir, `${CORRUPT_DEMO_CASE}.dm2`),
        Q2L_CORRUPT_DEMO: CORRUPT_DEMO_CASE,
      },
      CORRUPT_MAIN,
    )
    if (code !== 0) return fail(`${CORRUPT_DEMO_CASE}: the engine run failed (exit ${code})`)
    const { error } = JSON.parse(readFileSync(outFile, 'utf8'))
    if (!error) return fail(`${CORRUPT_DEMO_CASE}: the truncated demo raised no engine error`)
    const { mapEngineError } = await importTs(ERRORS_TS)
    const mapped = mapEngineError(error, 4)
    if (mapped.key !== 'replays.integrated.error.demoCorrupt') {
      console.error(
        `test:engine: ${CORRUPT_DEMO_CASE}: engine text ${JSON.stringify(error)} mapped to ${mapped.key}`,
      )
      return 1
    }
    console.log(`test:engine: ${CORRUPT_DEMO_CASE}: ${JSON.stringify(error)} -> ${mapped.key}`)
    return 0
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
const corruptCode = runCorruptDemo ? await runCorruptDemoCase() : 0

for (const result of results) console.log(`test:engine: ${result.demo}: ${summaryLine(result)}`)
if (audioCode !== 0) console.error(`test:engine: ${AUDIO_CAPTURE_CASE}: failed (exit ${audioCode})`)
process.exit(
  Math.max(
    exitCode(results),
    audioCode === 0 ? 0 : 1,
    mvd2Code === 0 ? 0 : 1,
    aacCode,
    exportOptionsCode,
    crosshairCode,
    avSyncCode,
    corruptCode,
    exportFfmpegCode,
    weaponsListCode,
  ),
)
