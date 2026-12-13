// Pure golden-frame logic for `npm run test:engine`; no I/O, no Electron, no Node imports: the
// golden page imports it in the browser too.

export const GOLDEN_SETUP = Object.freeze({
  renderer: 'swiftshader',
  width: 640,
  height: 480,
  fps: 30,
  seed: 1,
})

export const HASH_EVERY = 15

// The lane case that pulls the sound of a capture instead of hashing frames. (story 305)
export const AUDIO_CAPTURE_CASE = 'audio-capture'

// The lane case that exports the same capture with each AAC encoder tier. (story 306)
export const AAC_TIERS_CASE = 'aac-tiers'

// The lane case that exports a range with sound and checks each sound against its demo time. (story 307)
export const AV_SYNC_CASE = 'av-sync'

// The lane case that plays a truncated demo and needs the engine's error to map to demoCorrupt. (story 312)
export const CORRUPT_DEMO_CASE = 'corrupt-demo'

// The lane case that exports through the ffmpeg tier and reads the MP4 back. (story 313)
export const EXPORT_FFMPEG_CASE = 'export-ffmpeg'

// The lane case that plays the MVD2 like a .dm2 (same setup, hashes and golden compare), then drives
// pause, seek, speed and POV through the bridge and checks the net stub. It runs only with
// --only mvd2: the default run keeps to the .dm2 demos. (story 319)
export const MVD2_CASE = 'mvd2'
export const MVD2_DEMO = 'two-players'

// The .dm2 demos the lane plays: every one in the folder except those the repro-only manifest lists.
// A manifest entry with no demo behind it throws, so a renamed or deleted demo cannot leave a stale
// exclusion; an unlisted demo the shareware data cannot play stays in and fails the run.
export function playableDemos(files, reproOnly) {
  const stale = Object.keys(reproOnly).filter((name) => !files.includes(name))
  if (stale.length > 0) throw new Error(`repro-only.json lists ${stale.join(', ')}: no such demo`)
  return files
    .filter((name) => name.endsWith('.dm2') && !(name in reproOnly))
    .map((name) => name.slice(0, -'.dm2'.length))
    .sort()
}

// The cases that draw no golden frames; --update and --break-frame make no sense for them.
export const SOUND_CASES = [
  AUDIO_CAPTURE_CASE,
  AAC_TIERS_CASE,
  AV_SYNC_CASE,
  CORRUPT_DEMO_CASE,
  EXPORT_FFMPEG_CASE,
]

// The lane case that renders with the HUD off against its own golden and checks the status bar is gone. (story 308)
export const EXPORT_OPTIONS_CASE = 'export-options'
export const EXPORT_OPTIONS_GOLDEN = 'hud-off'
// The status bar band of the 640x480 picture, top row first.
export const STATUS_BAR_ROWS = Object.freeze({ from: 432, to: 480 })

/** True when some pixel inside `box` ({ x0, x1, y0, y1 }, end-exclusive) differs between two top-row-first RGBA pictures. */
export function boxDiffers(a, b, width, box) {
  for (let y = box.y0; y < box.y1; y++)
    for (let i = (y * width + box.x0) * 4, end = (y * width + box.x1) * 4; i < end; i++)
      if (a[i] !== b[i]) return true
  return false
}

/** True when some pixel of the status bar band differs between two top-row-first RGBA pictures. */
export function statusBarDiffers(a, b, width) {
  const { from, to } = STATUS_BAR_ROWS
  return boxDiffers(a, b, width, { x0: 0, x1: width, y0: from, y1: to })
}

// The lane case that plays a demo with the crosshair off, on and styled and needs the crosshair drawn
// in the middle of the picture. (story 373)
export const CROSSHAIR_CASE = 'crosshair'
// The 24 x 24 px box at the centre of the 640x480 picture that holds the crosshair pic.
export const CROSSHAIR_BOX = Object.freeze({ x0: 308, x1: 332, y0: 228, y1: 252 })

/** True when some pixel of the centre box differs between two top-row-first RGBA pictures. */
export function centreBoxDiffers(a, b, width) {
  return boxDiffers(a, b, width, CROSSHAIR_BOX)
}

// The lane case that plays the two OpenTDM repro demos against retail maps and needs the first
// weapons-list slot (`xr -25 yv 0 picn` of a Q2 layout) drawn with the HUD on. It runs only with
// --only weapons-list. (story 382)
export const WEAPONS_LIST_CASE = 'weapons-list'

/** The first icon slot of the layout at the right edge: 24 px wide, 24 px high, centred 108 px above the middle. */
export function weaponsListBox(width, height, scale) {
  return {
    x0: width - 25 * scale,
    x1: width,
    y0: height / 2 - 120 * scale,
    y1: height / 2 - 96 * scale,
  }
}

/** True when every pixel inside `box` equals its first pixel. */
export function boxIsFlat(pixels, width, box) {
  const first = (box.y0 * width + box.x0) * 4
  for (let y = box.y0; y < box.y1; y++)
    for (let x = box.x0; x < box.x1; x++) {
      const i = (y * width + x) * 4
      for (let c = 0; c < 4; c++) if (pixels[i + c] !== pixels[first + c]) return false
    }
  return true
}

/** The first sampled frame whose pixels the golden page keeps and sends; unset means every frame. */
export function parseSendFrom(value) {
  if (value === undefined || value === '') return null
  if (!/^\d+$/.test(value) || Number(value) === 0)
    throw new Error(`Q2L_GOLDEN_SEND_FROM needs a positive whole frame number, got ${value}`)
  return Number(value)
}

const USAGE =
  'usage: npm run test:engine -- [--demo <name> | --only <case, e.g. weapons-list>] [--break-frame <n>] [--update] [--inject-audio-offset=<ms> with --only av-sync]'

export function parseArgs(rawArgv) {
  const argv = rawArgv.flatMap((arg) =>
    arg.startsWith('--only=') ? ['--only', arg.slice('--only='.length)] : [arg],
  )
  const out = { update: false }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--update') out.update = true
    else if (arg.startsWith('--inject-audio-offset=')) {
      const value = arg.slice('--inject-audio-offset='.length)
      if (!/^-?\d+$/.test(value) || Number(value) === 0)
        throw new Error(`--inject-audio-offset needs a non-zero whole number of ms, got ${value}`)
      out.injectAudioOffsetMs = Number(value)
    } else if (arg === '--demo') {
      const value = argv[++i]
      if (!value || value.startsWith('--')) throw new Error(`--demo needs a name. ${USAGE}`)
      out.demo = value
    } else if (arg === '--only') {
      const value = argv[++i]
      if (!value || value.startsWith('--'))
        throw new Error(
          `--only needs a demo name or ${[...SOUND_CASES, EXPORT_OPTIONS_CASE, CROSSHAIR_CASE, WEAPONS_LIST_CASE].join(' or ')}. ${USAGE}`,
        )
      out.only = value
    } else if (arg === '--break-frame') {
      const value = argv[++i]
      const n = Number(value)
      if (!/^\d+$/.test(value ?? '') || n <= 0 || n % HASH_EVERY !== 0)
        throw new Error(`--break-frame needs a positive multiple of ${HASH_EVERY}, got ${value}`)
      out.breakFrame = n
    } else throw new Error(`unknown argument ${arg}. ${USAGE}`)
  }
  if (out.update && out.breakFrame !== undefined)
    throw new Error(`--update cannot be combined with --break-frame. ${USAGE}`)
  if (out.only !== undefined && out.demo !== undefined)
    throw new Error(`--only cannot be combined with --demo. ${USAGE}`)
  if (SOUND_CASES.includes(out.only) && (out.update || out.breakFrame !== undefined))
    throw new Error(`${out.only} records no golden and draws no frames. ${USAGE}`)
  if (out.only === WEAPONS_LIST_CASE && (out.update || out.breakFrame !== undefined))
    throw new Error(`${out.only} records no golden and draws no golden frames. ${USAGE}`)
  if (out.only === CROSSHAIR_CASE && (out.update || out.breakFrame !== undefined))
    throw new Error(`${out.only} records no golden and draws no golden frames. ${USAGE}`)
  if (out.only === EXPORT_OPTIONS_CASE && out.breakFrame !== undefined)
    throw new Error(`${out.only} cannot be combined with --break-frame. ${USAGE}`)
  if (out.injectAudioOffsetMs !== undefined && out.only !== AV_SYNC_CASE)
    throw new Error(`--inject-audio-offset needs --only ${AV_SYNC_CASE}. ${USAGE}`)
  return out
}

export function emsdkVersion(dockerfileText) {
  const match = /^FROM\s+emscripten\/emsdk:([^\s@]+)/m.exec(dockerfileText)
  if (!match) throw new Error('no FROM emscripten/emsdk:<version> line in the Dockerfile')
  return match[1]
}

export function assertSwiftShader(glRenderer) {
  if (typeof glRenderer !== 'string' || !glRenderer.includes('SwiftShader'))
    throw new Error(`golden frames need SwiftShader, the page was drawn by: ${glRenderer}`)
}

const byIndex = (run) => new Map(run.map((f) => [String(f.frame), f.sha256]))
const numeric = (a, b) => a - b

/**
 * A failure is `{ frame, kind: 'golden' | 'nondeterministic', expected, actual, message }`;
 * `frame` is null for a failure about the golden file as a whole.
 */
export function evaluate({ demo, golden, runs: [run1, run2] }) {
  const failures = []
  const first = byIndex(run1)
  const second = byIndex(run2)
  const indices = [
    ...new Set([...first.keys(), ...second.keys(), ...Object.keys(golden?.frames ?? {})]),
  ]
    .map(Number)
    .sort(numeric)
  const fail = (frame, kind, expected, actual, what) =>
    failures.push({
      frame,
      kind,
      expected,
      actual,
      message: `${demo}: ${what}${frame === null ? '' : ` frame ${frame}`}: expected ${expected ?? 'none'}, actual ${actual ?? 'none'}`,
    })

  let setupOk = true
  if (!golden) {
    setupOk = false
    failures.push({
      frame: null,
      kind: 'golden',
      expected: null,
      actual: null,
      message: `${demo}: no golden recorded - record one with --update`,
    })
  } else {
    for (const key of Object.keys(GOLDEN_SETUP)) {
      if (golden[key] !== GOLDEN_SETUP[key]) {
        setupOk = false
        fail(
          null,
          'golden',
          `${key}=${golden[key]}`,
          `${key}=${GOLDEN_SETUP[key]}`,
          'golden setup differs',
        )
      }
    }
  }

  let goldenEqual = 0
  let selfEqual = 0
  for (const frame of indices) {
    const key = String(frame)
    const actual = first.get(key)
    const expected = golden?.frames?.[key]
    if (first.get(key) === second.get(key)) selfEqual++
    else fail(frame, 'nondeterministic', actual, second.get(key), 'nondeterministic frame')
    if (!setupOk) continue
    if (expected !== undefined && expected === actual) goldenEqual++
    else fail(frame, 'golden', expected, actual, 'frame differs from the golden')
  }

  const total = indices.length
  const lines = failures.map((f) => f.message)
  return {
    demo,
    goldenEqual,
    selfEqual,
    total,
    failures,
    frames: [...first.keys()].map(Number).sort(numeric),
    lines,
  }
}

export function summaryLine({ goldenEqual, selfEqual, total }) {
  return `golden: ${goldenEqual}/${total} equal, self-check: ${selfEqual}/${total} equal`
}

export function exitCode(results) {
  return results.every((r) => r.failures.length === 0) ? 0 : 1
}

export function buildGolden({ run, engineCommit, emsdk, date }) {
  const frames = {}
  for (const { frame, sha256 } of [...run].sort((a, b) => a.frame - b.frame))
    frames[String(frame)] = sha256
  return { engineCommit, emsdk, date, ...GOLDEN_SETUP, frames }
}

/**
 * Which PNGs a run writes under `.engine-test/<demo>/`. `storedExpected` lists the frame indices
 * whose golden PNG exists; without one there is nothing to show as expected or to diff against.
 */
export function pngPlan(evaluation, { update = false, storedExpected = [] } = {}) {
  const dir = `.engine-test/${evaluation.demo}`
  const stored = new Set(storedExpected.map(Number))
  const plan = { actual: [], expected: [], diff: [], golden: [] }
  const differing = [
    ...new Set(
      evaluation.failures
        .filter((f) => f.kind === 'golden' && f.frame !== null)
        .map((f) => f.frame),
    ),
  ].sort(numeric)
  for (const frame of differing) {
    plan.actual.push({ frame, path: `${dir}/${frame}.actual.png` })
    if (stored.has(frame)) {
      plan.expected.push({ frame, path: `${dir}/${frame}.expected.png` })
      plan.diff.push({ frame, path: `${dir}/${frame}.diff.png` })
    }
  }
  if (update)
    for (const frame of evaluation.frames)
      plan.golden.push({ frame, path: `${dir}/golden/${frame}.png` })
  return plan
}

/** Differing pixels red, equal ones dimmed to a quarter. */
export function diffRgba(a, b) {
  if (a.length !== b.length)
    throw new Error(`images differ in size: ${a.length} vs ${b.length} bytes`)
  const out = new Uint8Array(a.length)
  for (let i = 0; i < a.length; i += 4) {
    const same =
      a[i] === b[i] && a[i + 1] === b[i + 1] && a[i + 2] === b[i + 2] && a[i + 3] === b[i + 3]
    if (same) {
      out[i] = a[i] >> 2
      out[i + 1] = a[i + 1] >> 2
      out[i + 2] = a[i + 2] >> 2
      out[i + 3] = 255
    } else {
      out[i] = 255
      out[i + 3] = 255
    }
  }
  return out
}

/** readPixels returns the bottom row first; PNGs want the top row first. */
export function flipRows(rgba, width, height) {
  const stride = width * 4
  const out = new Uint8Array(rgba.length)
  for (let y = 0; y < height; y++)
    out.set(rgba.subarray((height - 1 - y) * stride, (height - y) * stride), y * stride)
  return out
}
