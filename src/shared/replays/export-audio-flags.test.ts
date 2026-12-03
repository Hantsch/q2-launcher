import { describe, expect, it } from 'vitest'
import { forcedAudioTier } from './export-audio-flags'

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
