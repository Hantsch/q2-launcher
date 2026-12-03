import { describe, expect, it } from 'vitest'
import {
  AAC_BITRATES,
  DEFAULT_AAC_BITRATE,
  chooseVideoEncoder,
  exportBitrate,
  selectAudioTier,
  type AudioFlags,
  type EncoderProbe,
} from './encoder-choice'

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

describe('selectAudioTier', () => {
  const flags: AudioFlags = { polyfill: true, ffmpeg: true, force: null }
  const refusal = { tier: 'unavailable', reasonKey: 'replays.export.error.noAudioEncoder' }

  it('WebCodecs AAC is tier 1', () => {
    expect(selectAudioTier({ webcodecs: true, polyfill: true }, flags)).toEqual({
      tier: 'webcodecs',
    })
  })

  it('without WebCodecs AAC the polyfill is tier 2', () => {
    expect(selectAudioTier({ webcodecs: false, polyfill: true }, flags)).toEqual({
      tier: 'polyfill',
    })
  })

  it('with neither, the ffmpeg flag makes it tier 3', () => {
    expect(selectAudioTier({ webcodecs: false, polyfill: false }, flags)).toEqual({
      tier: 'ffmpeg',
    })
  })

  it('with neither and no ffmpeg flag it refuses with noAudioEncoder', () => {
    expect(
      selectAudioTier({ webcodecs: false, polyfill: false }, { ...flags, ffmpeg: false }),
    ).toEqual(refusal)
  })

  it('a forced tier wins over tier 1', () => {
    expect(
      selectAudioTier({ webcodecs: true, polyfill: true }, { ...flags, force: 'polyfill' }),
    ).toEqual({ tier: 'polyfill' })
  })

  it('a forced tier that is unavailable refuses', () => {
    const both = { webcodecs: true, polyfill: true }
    expect(
      selectAudioTier({ webcodecs: true, polyfill: false }, { ...flags, force: 'polyfill' }),
    ).toEqual(refusal)
    expect(
      selectAudioTier({ webcodecs: false, polyfill: true }, { ...flags, force: 'webcodecs' }),
    ).toEqual(refusal)
    expect(selectAudioTier(both, { ...flags, force: 'none' })).toEqual(refusal)
  })

  it('the polyfill never counts while its build flag is off', () => {
    const off = { ...flags, polyfill: false, ffmpeg: false }
    expect(selectAudioTier({ webcodecs: false, polyfill: true }, off)).toEqual(refusal)
    expect(
      selectAudioTier({ webcodecs: false, polyfill: true }, { ...off, force: 'polyfill' }),
    ).toEqual(refusal)
  })

  it('the AAC bitrates are 96, 128, 160 and 192 kbit/s, 192 by default', () => {
    expect([...AAC_BITRATES]).toEqual([96_000, 128_000, 160_000, 192_000])
    expect(DEFAULT_AAC_BITRATE).toBe(192_000)
  })
})
