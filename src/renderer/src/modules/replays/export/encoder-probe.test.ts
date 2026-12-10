import { describe, expect, it } from 'vitest'
import { probeAudioEncoder, probeVideoEncoder } from './encoder-probe'

describe('probeVideoEncoder', () => {
  it('passes the export size, fps, bitrate and platform acceleration to every probe call', async () => {
    const configs: Array<Record<string, unknown>> = []
    const mb: Array<Record<string, unknown>> = []
    const probe = await probeVideoEncoder(
      { width: 1280, height: 720, fps: 30, bitrate: 4_000_000, platform: 'linux' },
      {
        isConfigSupported: async (c) => {
          configs.push(c)
          return { supported: c.codec === 'avc1.4d0028' }
        },
        canEncodeVideo: async (_codec, o) => {
          mb.push(o)
          return true
        },
      },
    )
    expect(configs).toHaveLength(3)
    for (const c of configs) {
      expect(c).toMatchObject({
        width: 1280,
        height: 720,
        framerate: 30,
        bitrate: 4_000_000,
        hardwareAcceleration: 'prefer-software',
      })
    }
    expect(mb[0]).toMatchObject({
      width: 1280,
      height: 720,
      bitrate: 4_000_000,
      hardwareAcceleration: 'prefer-software',
    })
    expect(probe).toEqual({
      profiles: { high: false, main: true, baseline: false },
      mediabunny: true,
    })
  })

  it('counts a profile only when supported is exactly true', async () => {
    const probe = await probeVideoEncoder(
      { width: 640, height: 480, fps: 60, bitrate: 2_000_000, platform: 'win32' },
      { isConfigSupported: async () => ({}), canEncodeVideo: async () => false },
    )
    expect(probe.profiles).toEqual({ high: false, main: false, baseline: false })
  })
})

describe('probeAudioEncoder', () => {
  function setup(opts: { native: boolean; registered?: boolean; ensured?: boolean }) {
    const configs: Array<Record<string, unknown>> = []
    const mb: Array<Record<string, unknown>> = []
    let ensureCalls = 0
    const deps = {
      isAudioConfigSupported: async (c: Record<string, unknown>) => {
        configs.push(c)
        return { supported: opts.native }
      },
      canEncodeAudio: async (_codec: 'aac', o: Record<string, unknown>) => {
        mb.push(o)
        return true
      },
      ensurePolyfill: async () => {
        ensureCalls++
        return opts.ensured ?? true
      },
      polyfillRegistered: () => opts.registered ?? false,
    }
    return { deps, configs, mb, calls: () => ensureCalls }
  }

  it('the audio probe asks for AAC-LC 48 kHz stereo at the bitrate', async () => {
    const s = setup({ native: false })
    await probeAudioEncoder({ bitrate: 128_000, flags: { polyfill: true, force: null } }, s.deps)
    expect(s.configs[0]).toEqual({
      codec: 'mp4a.40.2',
      sampleRate: 48000,
      numberOfChannels: 2,
      bitrate: 128_000,
    })
    expect(s.mb[0]).toEqual({ numberOfChannels: 2, sampleRate: 48000, bitrate: 128_000 })
  })

  it('the polyfill is loaded only when tier 1 is missing or forced', async () => {
    const flags = { polyfill: true, force: null } as const
    const native = setup({ native: true })
    expect(await probeAudioEncoder({ bitrate: 192_000, flags }, native.deps)).toEqual({
      webcodecs: true,
      polyfill: false,
    })
    expect(native.calls()).toBe(0)

    const forced = setup({ native: true })
    await probeAudioEncoder(
      { bitrate: 192_000, flags: { ...flags, force: 'polyfill' } },
      forced.deps,
    )
    expect(forced.calls()).toBe(1)

    const missing = setup({ native: false })
    expect(await probeAudioEncoder({ bitrate: 192_000, flags }, missing.deps)).toEqual({
      webcodecs: false,
      polyfill: true,
    })

    const off = setup({ native: false })
    await probeAudioEncoder({ bitrate: 192_000, flags: { polyfill: false, force: null } }, off.deps)
    expect(off.calls()).toBe(0)
  })

  it('a registered polyfill hides tier 1', async () => {
    const s = setup({ native: true, registered: true })
    const r = await probeAudioEncoder(
      { bitrate: 192_000, flags: { polyfill: true, force: null } },
      s.deps,
    )
    expect(r).toEqual({ webcodecs: false, polyfill: true })
  })
})
