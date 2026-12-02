import { describe, expect, it } from 'vitest'
import { probeVideoEncoder } from './encoder-probe'

describe('probeVideoEncoder', () => {
  it('passes the export size, fps and platform acceleration to every probe call', async () => {
    const configs: Array<Record<string, unknown>> = []
    const mb: Array<Record<string, unknown>> = []
    const probe = await probeVideoEncoder(
      { width: 1280, height: 720, fps: 30, platform: 'linux' },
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
        hardwareAcceleration: 'prefer-software',
      })
    }
    expect(mb[0]).toMatchObject({
      width: 1280,
      height: 720,
      hardwareAcceleration: 'prefer-software',
    })
    expect(probe).toEqual({
      profiles: { high: false, main: true, baseline: false },
      mediabunny: true,
    })
  })

  it('counts a profile only when supported is exactly true', async () => {
    const probe = await probeVideoEncoder(
      { width: 640, height: 480, fps: 60, platform: 'win32' },
      { isConfigSupported: async () => ({}), canEncodeVideo: async () => false },
    )
    expect(probe.profiles).toEqual({ high: false, main: false, baseline: false })
  })
})
