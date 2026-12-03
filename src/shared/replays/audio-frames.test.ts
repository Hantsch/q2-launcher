import { describe, expect, it } from 'vitest'
import { AUDIO_SAMPLE_RATE, audioFramesForStep } from './audio-frames'

describe('audioFramesForStep', () => {
  it.each([
    [17, 816],
    [16, 768],
    [0, 0],
  ])('a step of %i ms is 48·ms frames at 48 kHz (%i)', (ms, frames) => {
    expect(audioFramesForStep(ms, AUDIO_SAMPLE_RATE)).toBe(frames)
  })

  it.each([44100, 22050])('any rate other than 48 kHz throws (%i)', (rate) => {
    expect(() => audioFramesForStep(17, rate)).toThrow(RangeError)
  })

  it.each([16.5, -1, NaN])('a step of %s ms throws', (ms) => {
    expect(() => audioFramesForStep(ms, AUDIO_SAMPLE_RATE)).toThrow(RangeError)
  })
})
