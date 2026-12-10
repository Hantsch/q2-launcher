import { describe, expect, it } from 'vitest'
import { wavBytes } from './wav.mjs'

describe('wavBytes', () => {
  it('the header declares 48 kHz stereo 16-bit and the data length of the samples', () => {
    const pcm = new Int16Array([1, -2, 3, -4, 5, -6])
    const wav = wavBytes(pcm, 48000)
    expect(wav.length).toBe(44 + 12)
    expect(wav.toString('ascii', 0, 4)).toBe('RIFF')
    expect(wav.readUInt32LE(4)).toBe(36 + 12)
    expect(wav.toString('ascii', 8, 16)).toBe('WAVEfmt ')
    expect(wav.readUInt16LE(22)).toBe(2)
    expect(wav.readUInt32LE(24)).toBe(48000)
    expect(wav.readUInt32LE(28)).toBe(48000 * 4)
    expect(wav.readUInt16LE(34)).toBe(16)
    expect(wav.readUInt32LE(40)).toBe(12)
    expect(wav.readInt16LE(44 + 2)).toBe(-2)
  })
})
