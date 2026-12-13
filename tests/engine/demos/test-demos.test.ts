import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gunzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { parseDemoHeader } from '@shared/demos/demo-header'
import { createDm2FrameCounter } from '@shared/demos/dm2-frames'
import { extractSoundEvents } from '@shared/demos/dm2-sounds'

const DEMO_DIR = fileURLToPath(new URL('.', import.meta.url))

const demoNames = readdirSync(DEMO_DIR).filter(
  (name) => name.endsWith('.dm2') || name.endsWith('.dm2.gz') || name.endsWith('.mvd2'),
)

/** What each demo's own header must say; a demo added to the folder needs a row here. */
const EXPECTED_HEADERS: Record<string, { format: 'dm2' | 'mvd2'; protocol: number; map: string }> =
  {
    'move-fire.dm2': { format: 'dm2', protocol: 34, map: 'demo1' },
    'move-fire.dm2.gz': { format: 'dm2', protocol: 34, map: 'demo1' },
    'shad-qw_DS04_q2duel5_20261209-201950.dm2': { format: 'dm2', protocol: 34, map: 'q2duel5' },
    'shad_yin_kaktus_edlcc2026.mvd2': { format: 'mvd2', protocol: 37, map: 'kaktus' },
    'four-players.mvd2': { format: 'mvd2', protocol: 37, map: 'demo1' },
    'players-and-spectators.mvd2': { format: 'mvd2', protocol: 37, map: 'demo1' },
    'two-players.mvd2': { format: 'mvd2', protocol: 37, map: 'demo1' },
  }

const MVD2_NAME = 'two-players.mvd2'

/** Demos that stay committed as repros but need maps the shareware data lacks; the engine lane skips them. */
const REPRO_ONLY: Record<string, string> = JSON.parse(
  readFileSync(join(DEMO_DIR, 'repro-only.json'), 'utf8'),
)
/** The maps of the shareware pak0 (README: the first unit as demo1-demo3). */
const SHAREWARE_MAPS = ['demo1', 'demo2', 'demo3']

function readDemo(name: string): Buffer {
  const bytes = readFileSync(join(DEMO_DIR, name))
  return name.endsWith('.gz') ? gunzipSync(bytes) : bytes
}

describe('engine test demos', () => {
  it('the move-fire recording is present plain and gzipped', () => {
    expect(demoNames).toEqual(expect.arrayContaining(['move-fire.dm2', 'move-fire.dm2.gz']))
  })

  it('every demo in the folder has an expected header, and every expected header has its demo', () => {
    expect([...demoNames].sort()).toEqual(Object.keys(EXPECTED_HEADERS).sort())
  })

  it('every repro-only demo is in the folder, with a reason, on a map the shareware data lacks', () => {
    for (const [name, reason] of Object.entries(REPRO_ONLY)) {
      expect(demoNames, `${name} is listed repro-only but not in the folder`).toContain(name)
      expect(reason.trim(), `${name} needs a reason`).not.toBe('')
      expect(SHAREWARE_MAPS, `${name} is on a shareware map, so it is playable`).not.toContain(
        EXPECTED_HEADERS[name]?.map,
      )
    }
  })

  it('every demo not listed repro-only is on a shareware map, so the engine lane can play it', () => {
    const played = demoNames.filter((name) => !(name in REPRO_ONLY))
    for (const name of played)
      expect(
        SHAREWARE_MAPS,
        `${name}: list it in repro-only.json or record it on a shareware map`,
      ).toContain(EXPECTED_HEADERS[name]?.map)
  })

  it.each(demoNames)('each test demo names its map and protocol: %s', (name) => {
    const expected = EXPECTED_HEADERS[name]
    expect(expected, `${name} has no row in EXPECTED_HEADERS`).toBeDefined()
    expect(parseDemoHeader(readDemo(name))).toMatchObject({ ok: true, ...expected })
  })

  it('the gz demo is the same recording', () => {
    const gunzipped = readDemo('move-fire.dm2.gz')
    const plain = readDemo('move-fire.dm2')
    expect(gunzipped.equals(plain)).toBe(true)
  })

  it('move-fire runs 20 to 40 seconds', () => {
    const counter = createDm2FrameCounter()
    counter.push(readDemo('move-fire.dm2'))
    const result = counter.finish()
    expect(result).toMatchObject({ ok: true, complete: true })
    if (!result.ok) return
    expect(result.durationMs).toBeGreaterThanOrEqual(20_000)
    expect(result.durationMs).toBeLessThanOrEqual(40_000)
  })

  it('move-fire has POV muzzle flashes in every fire window', () => {
    const flashes = extractSoundEvents(readDemo('move-fire.dm2')).filter(
      (e) => e.fromPov && e.kind === 'muzzleflash',
    )
    for (const [from, to] of [
      [50, 70],
      [85, 110],
      [130, 145],
      [175, 195],
    ] as const)
      expect(flashes.some((e) => e.frame >= from - 2 && e.frame <= to + 2)).toBe(true)
  })

  it('two-players.mvd2 is an MVD2 recording of demo1 with both players', () => {
    const bytes = readFileSync(join(DEMO_DIR, MVD2_NAME))
    expect(bytes.subarray(0, 4).toString('latin1')).toBe('MVD2')
    expect(parseDemoHeader(bytes)).toMatchObject({
      ok: true,
      format: 'mvd2',
      protocol: 37,
      map: 'demo1',
      players: ['RecMover', 'RecIdle'],
    })
  })

  it('four-players.mvd2 is an MVD2 recording of demo1 with all four players in slot order', () => {
    const bytes = readFileSync(join(DEMO_DIR, 'four-players.mvd2'))
    expect(bytes.subarray(0, 4).toString('latin1')).toBe('MVD2')
    expect(parseDemoHeader(bytes)).toMatchObject({
      ok: true,
      format: 'mvd2',
      protocol: 37,
      map: 'demo1',
      players: ['RecA', 'RecB', 'RecC', 'RecD'],
    })
  })

  it('two-players.mvd2 is complete: blocks run to the zero terminator, about 30 s at 10 Hz', () => {
    const bytes = readFileSync(join(DEMO_DIR, MVD2_NAME))
    let offset = 4
    let blocks = 0
    while (offset + 2 <= bytes.length) {
      const length = bytes.readUInt16LE(offset)
      offset += 2
      if (length === 0) break
      offset += length
      blocks++
    }
    expect(offset).toBe(bytes.length)
    // Block 1 is the server data; every later block is one 10 Hz frame.
    expect(blocks - 1).toBeGreaterThanOrEqual(250)
    expect(blocks - 1).toBeLessThanOrEqual(350)
    expect(bytes.length).toBeLessThan(100_000)
  })
})
