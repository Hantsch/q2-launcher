import { describe, expect, it } from 'vitest'
import {
  CROSSHAIR_CASE,
  GOLDEN_SETUP,
  HASH_EVERY,
  MVD2_CASE,
  MVD2_DEMO,
  WEAPONS_LIST_CASE,
  assertSwiftShader,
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
  parseSendFrom,
  playableDemos,
  pngPlan,
  statusBarDiffers,
  summaryLine,
  weaponsListBox,
} from './golden.mjs'

const run = [
  { frame: 15, sha256: 'aaa' },
  { frame: 30, sha256: 'bbb' },
]
const golden = {
  engineCommit: 'abc',
  emsdk: '3.1.74',
  date: '2026-01-01',
  ...GOLDEN_SETUP,
  frames: { 15: 'aaa', 30: 'bbb' },
}
const same = (g = golden, r = run) => evaluate({ demo: 'demo1', golden: g, runs: [r, r] })

describe('engine golden frames', () => {
  it('a run not drawn by SwiftShader is refused', () => {
    expect(() => assertSwiftShader('ANGLE (NVIDIA GeForce)')).toThrow(/SwiftShader/)
    expect(() => assertSwiftShader('ANGLE (Google, Vulkan, SwiftShader Device)')).not.toThrow()
  })

  it('a golden recorded at another size, rate or seed fails', () => {
    for (const change of [{ width: 800 }, { fps: 60 }, { seed: 2 }]) {
      const result = same({ ...golden, ...change })
      expect(result.failures.length).toBeGreaterThan(0)
      expect(exitCode([result])).toBe(1)
    }
  })

  it('the mvd2 case hashes with the golden setup like every demo', () => {
    expect(parseArgs(['--only=mvd2'])).toEqual({ update: false, only: MVD2_CASE })
    expect(parseArgs(['--only', 'mvd2', '--update']).update).toBe(true)
    expect(parseArgs(['--only', 'mvd2', '--break-frame', String(HASH_EVERY)]).breakFrame).toBe(
      HASH_EVERY,
    )
    const result = evaluate({ demo: MVD2_DEMO, golden, runs: [run, run] })
    expect(exitCode([result])).toBe(0)
    expect(result.demo).toBe('two-players')
  })

  it('equal runs report golden N/N and self-check N/N and exit 0', () => {
    const result = same()
    expect(summaryLine(result)).toBe('golden: 2/2 equal, self-check: 2/2 equal')
    expect(exitCode([result])).toBe(0)
  })

  it('a frame that differs from the golden exits non-zero', () => {
    const other = [run[0], { frame: 30, sha256: 'ccc' }]
    const result = same(golden, other)
    expect(result.goldenEqual).toBe(1)
    expect(result.failures).toEqual([
      expect.objectContaining({ frame: 30, kind: 'golden', expected: 'bbb', actual: 'ccc' }),
    ])
    expect(exitCode([result])).toBe(1)
  })

  it('a missing golden, a missing frame and an extra frame are golden failures', () => {
    expect(same(null).failures[0].kind).toBe('golden')
    const missing = same({ ...golden, frames: { 15: 'aaa' } })
    expect(missing.failures).toEqual([expect.objectContaining({ frame: 30, kind: 'golden' })])
    const extra = same({ ...golden, frames: { ...golden.frames, 45: 'ddd' } })
    expect(extra.failures).toEqual([
      expect.objectContaining({ frame: 45, kind: 'golden', actual: undefined }),
    ])
  })

  it('a differing frame plans the actual, the stored expected and a diff image', () => {
    const result = same(golden, [run[0], { frame: 30, sha256: 'ccc' }])
    const plan = pngPlan(result, { update: false, storedExpected: [30] })
    expect(plan.actual.map((p) => p.path)).toEqual(['.engine-test/demo1/30.actual.png'])
    expect(plan.expected.map((p) => p.path)).toEqual(['.engine-test/demo1/30.expected.png'])
    expect(plan.diff.map((p) => p.path)).toEqual(['.engine-test/demo1/30.diff.png'])
  })

  it('a differing frame is logged with demo, frame index and both hashes', () => {
    const result = same(golden, [run[0], { frame: 30, sha256: 'ccc' }])
    expect(result.lines).toHaveLength(1)
    expect(result.lines[0]).toContain('demo1')
    expect(result.lines[0]).toContain('30')
    expect(result.lines[0]).toContain('bbb')
    expect(result.lines[0]).toContain('ccc')
  })

  it('a frame that differs between the two runs fails as nondeterministic frame', () => {
    const result = evaluate({
      demo: 'demo1',
      golden,
      runs: [run, [run[0], { frame: 30, sha256: 'zzz' }]],
    })
    expect(result.selfEqual).toBe(1)
    const failure = result.failures.find((f) => f.kind === 'nondeterministic')
    expect(failure).toMatchObject({ frame: 30, expected: 'bbb', actual: 'zzz' })
    expect(failure.message).toContain('nondeterministic frame')
  })

  it('--update builds the golden from the run', () => {
    const built = buildGolden({ run: [run[1], run[0]], engineCommit: 'c', emsdk: '3', date: 'd' })
    expect(built).toMatchObject({ ...GOLDEN_SETUP, frames: { 15: 'aaa', 30: 'bbb' } })
    expect(Object.keys(built.frames)).toEqual(['15', '30'])
  })

  it('a rewritten golden carries the engine commit, the emsdk version and the date', () => {
    const built = buildGolden({
      run,
      engineCommit: 'deadbeef',
      emsdk: '3.1.74',
      date: '2026-12-03',
    })
    expect(built).toMatchObject({ engineCommit: 'deadbeef', emsdk: '3.1.74', date: '2026-12-03' })
  })

  it('without --update no golden file is planned', () => {
    const result = same()
    expect(pngPlan(result, { update: false }).golden).toEqual([])
    expect(pngPlan(result, { update: true }).golden.map((p) => p.path)).toEqual([
      '.engine-test/demo1/golden/15.png',
      '.engine-test/demo1/golden/30.png',
    ])
  })
})

describe('parseArgs', () => {
  it('reads demo, break-frame and update', () => {
    expect(parseArgs([])).toEqual({ update: false })
    expect(parseArgs(['--demo', 'd', '--break-frame', '30'])).toEqual({
      update: false,
      demo: 'd',
      breakFrame: 30,
    })
    expect(parseArgs(['--update'])).toEqual({ update: true })
  })

  it('refuses a break-frame that is not a positive multiple of 15', () => {
    for (const bad of ['0', '7', '-15', 'x'])
      expect(() => parseArgs(['--break-frame', bad])).toThrow()
  })

  it('refuses --update with --break-frame', () => {
    expect(() => parseArgs(['--update', '--break-frame', '15'])).toThrow(/--update/)
  })

  it('--only selects one case, a demo or the audio capture', () => {
    expect(parseArgs(['--only', 'audio-capture'])).toEqual({ update: false, only: 'audio-capture' })
    expect(parseArgs(['--only', 'aac-tiers'])).toEqual({ update: false, only: 'aac-tiers' })
    expect(parseArgs(['--only', 'd', '--update'])).toEqual({ update: true, only: 'd' })
    expect(() => parseArgs(['--only'])).toThrow(/--only/)
    expect(() => parseArgs(['--only', 'd', '--demo', 'd'])).toThrow(/--demo/)
  })

  it('refuses --update and --break-frame for the audio capture, which draws no golden', () => {
    expect(() => parseArgs(['--only', 'audio-capture', '--update'])).toThrow(/audio-capture/)
    expect(() => parseArgs(['--only', 'audio-capture', '--break-frame', '15'])).toThrow(
      /audio-capture/,
    )
    expect(() => parseArgs(['--only', 'aac-tiers', '--update'])).toThrow(/aac-tiers/)
  })

  it('reads --inject-audio-offset only together with --only av-sync', () => {
    expect(parseArgs(['--only=av-sync'])).toEqual({ update: false, only: 'av-sync' })
    expect(parseArgs(['--only=av-sync', '--inject-audio-offset=50'])).toEqual({
      update: false,
      only: 'av-sync',
      injectAudioOffsetMs: 50,
    })
    expect(parseArgs(['--inject-audio-offset=-20', '--only', 'av-sync'])).toMatchObject({
      injectAudioOffsetMs: -20,
    })
    expect(() => parseArgs(['--inject-audio-offset=50'])).toThrow(/--only av-sync/)
    expect(() => parseArgs(['--only=aac-tiers', '--inject-audio-offset=50'])).toThrow(
      /--only av-sync/,
    )
    for (const bad of ['', 'x', '1.5', '0'])
      expect(() => parseArgs(['--only=av-sync', `--inject-audio-offset=${bad}`])).toThrow(
        /--inject-audio-offset/,
      )
  })
})

describe('emsdkVersion', () => {
  it('reads the version from the FROM line, with or without a digest', () => {
    expect(emsdkVersion('FROM emscripten/emsdk:3.1.74@sha256:af45\nRUN x')).toBe('3.1.74')
    expect(emsdkVersion('FROM emscripten/emsdk:3.1.74\n')).toBe('3.1.74')
    expect(() => emsdkVersion('FROM node:20')).toThrow()
  })
})

describe('pixel helpers', () => {
  it('diffRgba paints differing pixels red and dims the rest', () => {
    const a = Uint8Array.of(100, 100, 100, 255, 10, 20, 30, 255)
    const b = Uint8Array.of(100, 100, 100, 255, 11, 20, 30, 255)
    expect([...diffRgba(a, b)]).toEqual([25, 25, 25, 255, 255, 0, 0, 255])
  })

  it('the lane plays the .dm2 demos the repro-only manifest does not list, sorted', () => {
    const files = [
      'two-players.mvd2',
      'b.dm2',
      'move-fire.dm2.gz',
      'a.dm2',
      'repro.dm2',
      'repro.mvd2',
    ]
    expect(
      playableDemos(files, { 'repro.dm2': 'needs a map', 'repro.mvd2': 'needs a map' }),
    ).toEqual(['a', 'b'])
  })

  it('a demo the manifest does not list is played, so one the data cannot play fails the run', () => {
    expect(playableDemos(['custom-map.dm2'], {})).toEqual(['custom-map'])
  })

  it('a manifest entry without a demo throws instead of excluding nothing', () => {
    expect(() => playableDemos(['a.dm2'], { 'gone.dm2': 'needs a map' })).toThrow(/gone\.dm2/)
  })

  it('flipRows reverses the row order', () => {
    const rgba = Uint8Array.of(1, 1, 1, 1, 2, 2, 2, 2)
    expect([...flipRows(rgba, 1, 2)]).toEqual([2, 2, 2, 2, 1, 1, 1, 1])
  })
})

describe('weapons-list box', () => {
  it('the weapons-list box is the first icon slot at the right edge', () => {
    expect(weaponsListBox(640, 480, 1)).toEqual({ x0: 615, x1: 640, y0: 120, y1: 144 })
    expect(weaponsListBox(1280, 960, 2)).toEqual({ x0: 1230, x1: 1280, y0: 240, y1: 288 })
  })

  it('a box differs only when a pixel inside it differs', () => {
    const width = 4
    const a = new Uint8Array(width * 4 * 4)
    const b = a.slice()
    const box = { x0: 1, x1: 3, y0: 1, y1: 3 }
    b[0] = 9
    b[(1 * width + 3) * 4] = 9
    b[(3 * width + 2) * 4] = 9
    expect(boxDiffers(a, b, width, box)).toBe(false)
    b[(2 * width + 2) * 4 + 3] = 9
    expect(boxDiffers(a, b, width, box)).toBe(true)
  })

  it('a box is flat only when every pixel inside equals the first', () => {
    const width = 4
    const pixels = new Uint8Array(width * 4 * 4).fill(7)
    const box = { x0: 1, x1: 3, y0: 1, y1: 3 }
    pixels[0] = 1
    expect(boxIsFlat(pixels, width, box)).toBe(true)
    pixels[(2 * width + 2) * 4 + 1] = 1
    expect(boxIsFlat(pixels, width, box)).toBe(false)
  })

  it('centreBoxDiffers compares only the 24 px box at the centre', () => {
    const width = 640
    const a = new Uint8Array(width * 480 * 4)
    const b = a.slice()
    b[(227 * width + 320) * 4] = 1
    b[(240 * width + 331 + 1) * 4] = 1
    expect(centreBoxDiffers(a, b, width)).toBe(false)
    b[(240 * width + 331) * 4 + 1] = 1
    expect(centreBoxDiffers(a, b, width)).toBe(true)
  })

  it('--only crosshair records no golden', () => {
    expect(parseArgs(['--only', CROSSHAIR_CASE])).toEqual({ update: false, only: CROSSHAIR_CASE })
    expect(() => parseArgs(['--only', CROSSHAIR_CASE, '--update'])).toThrow(/crosshair/)
  })

  it('statusBarDiffers still compares only the status bar band', () => {
    const width = 640
    const a = new Uint8Array(width * 480 * 4)
    const b = a.slice()
    b[(431 * width + 5) * 4] = 1
    expect(statusBarDiffers(a, b, width)).toBe(false)
    b[(479 * width + 639) * 4 + 2] = 1
    expect(statusBarDiffers(a, b, width)).toBe(true)
  })

  it('weapons-list records no golden and draws no golden frames', () => {
    expect(parseArgs(['--only', WEAPONS_LIST_CASE])).toEqual({
      update: false,
      only: WEAPONS_LIST_CASE,
    })
    expect(() => parseArgs(['--only', WEAPONS_LIST_CASE, '--update'])).toThrow(/weapons-list/)
    expect(() => parseArgs(['--only', WEAPONS_LIST_CASE, '--break-frame', '15'])).toThrow(
      /weapons-list/,
    )
  })
})

describe('golden page send window', () => {
  it('an unset start frame keeps and sends every frame', () => {
    expect(parseSendFrom(undefined)).toBeNull()
    expect(parseSendFrom('')).toBeNull()
  })

  it('a start frame is a positive whole number', () => {
    expect(parseSendFrom('2100')).toBe(2100)
    for (const bad of ['0', '-15', '1.5', 'abc', ' 15'])
      expect(() => parseSendFrom(bad)).toThrow(/Q2L_GOLDEN_SEND_FROM/)
  })
})
