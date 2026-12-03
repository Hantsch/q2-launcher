import { describe, expect, it } from 'vitest'
import { AUDIO_SAMPLE_RATE, audioFramesForStep, placeStepAudio } from './audio-frames'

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

describe('placeStepAudio', () => {
  const stereo = (frames: number) => Int16Array.from({ length: frames * 2 }, (_, i) => i >> 1)

  it('a step inside the range starts where its demo time lies on the export timeline', () => {
    const placed = placeStepAudio(stereo(1584), 4033, 4000, AUDIO_SAMPLE_RATE)
    expect(placed?.timestampS).toBe(0.033)
    expect(placed?.data.length).toBe(1584 * 2)
  })

  it('a step that starts before the range loses the samples played before its start', () => {
    // 33 ms from 3995: the first 5 ms (240 frames) were played before fromMs.
    const placed = placeStepAudio(stereo(1584), 3995, 4000, AUDIO_SAMPLE_RATE)
    expect(placed?.timestampS).toBe(0)
    expect(placed?.data.length).toBe((1584 - 240) * 2)
    expect(placed?.data[0]).toBe(240)
  })

  it('a step entirely before the range places nothing', () => {
    expect(placeStepAudio(stereo(240), 3995, 4000, AUDIO_SAMPLE_RATE)).toBeNull()
    expect(placeStepAudio(stereo(0), 4000, 4000, AUDIO_SAMPLE_RATE)).toBeNull()
  })
})
