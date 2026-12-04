import { describe, expect, it } from 'vitest'
import { forcedAudioTier } from './export-audio-flags'
import { ffmpegExportState, forcedVideoTier } from './export-ffmpeg'

describe('forcedAudioTier', () => {
  it('the forced tier is read only in dev and test builds', () => {
    expect(forcedAudioTier('polyfill', true)).toBe('polyfill')
    expect(forcedAudioTier('webcodecs', true)).toBe('webcodecs')
    expect(forcedAudioTier('none', true)).toBe('none')
    expect(forcedAudioTier('polyfill', false)).toBeNull()
  })

  it('an unknown value forces nothing', () => {
    expect(forcedAudioTier('flac', true)).toBeNull()
    expect(forcedAudioTier('', true)).toBeNull()
    expect(forcedAudioTier(undefined, true)).toBeNull()
  })
})

describe('ffmpeg export flags', () => {
  it('reports off, missing or ready from the opt-in and the binary', () => {
    expect(ffmpegExportState(false, true)).toBe('off')
    expect(ffmpegExportState(false, false)).toBe('off')
    expect(ffmpegExportState(true, false)).toBe('missing')
    expect(ffmpegExportState(true, true)).toBe('ready')
  })

  it('forces the ffmpeg tier only in a dev build', () => {
    expect(forcedVideoTier('ffmpeg', true)).toBe('ffmpeg')
    expect(forcedVideoTier('ffmpeg', false)).toBeNull()
    expect(forcedVideoTier('webcodecs', true)).toBeNull()
    expect(forcedVideoTier(undefined, true)).toBeNull()
  })
})
