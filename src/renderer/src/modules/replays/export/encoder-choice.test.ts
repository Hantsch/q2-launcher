import { describe, expect, it } from 'vitest'
import { chooseVideoEncoder, exportBitrate, type EncoderProbe } from './encoder-choice'

const bools = [true, false]
const allProbes: EncoderProbe[] = bools.flatMap((high) =>
  bools.flatMap((main) =>
    bools.flatMap((baseline) =>
      bools.map((mediabunny) => ({ profiles: { high, main, baseline }, mediabunny })),
    ),
  ),
)

describe('chooseVideoEncoder', () => {
  it('picks Main when High is unsupported and Main is supported', () => {
    const r = chooseVideoEncoder(
      { profiles: { high: false, main: true, baseline: true }, mediabunny: true },
      'win32',
    )
    expect(r).toMatchObject({
      tier: 'webcodecs',
      codec: 'avc',
      profile: 'main',
      codecString: 'avc1.4d0028',
    })
  })

  it('linux always prefers software encoding', () => {
    for (const probe of allProbes) {
      const linux = chooseVideoEncoder(probe, 'linux')
      const win = chooseVideoEncoder(probe, 'win32')
      if (linux.tier === 'webcodecs') expect(linux.hardwareAcceleration).toBe('prefer-software')
      if (win.tier === 'webcodecs') expect(win.hardwareAcceleration).toBe('no-preference')
    }
  })

  it('no supported H.264 profile makes export unavailable with a reason', () => {
    expect(
      chooseVideoEncoder(
        { profiles: { high: false, main: false, baseline: false }, mediabunny: true },
        'win32',
      ),
    ).toEqual({ tier: 'unavailable', reasonKey: 'replays.export.unavailable.noH264' })
  })

  it('is unavailable when Mediabunny cannot encode', () => {
    expect(
      chooseVideoEncoder(
        { profiles: { high: true, main: true, baseline: true }, mediabunny: false },
        'win32',
      ).tier,
    ).toBe('unavailable')
  })
})

describe('exportBitrate', () => {
  it('is 16 Mbit/s at 1080p60', () => {
    expect(exportBitrate(1920, 1080, 60)).toBe(16_000_000)
  })
})
