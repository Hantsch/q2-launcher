import { describe, expect, it } from 'vitest'

import { buildDm2Stream, dm2Msg } from './dm2-frames-writer'
import { extractSoundEvents } from './dm2-sounds'

describe('extractSoundEvents', () => {
  it.each([34, 3435] as const)(
    'returns the demo time of every svc_sound event (protocol %i)',
    (protocol) => {
      const bytes = buildDm2Stream({
        protocol,
        blocks: [
          [dm2Msg.sound({ index: 1 }), dm2Msg.frame(1)],
          [dm2Msg.frame(2)],
          [dm2Msg.sound({ index: 2, offset: 40 }), dm2Msg.frame(3)],
          [dm2Msg.sound({ index: 3 })], // frameless block: takes the next frame
          [dm2Msg.sound({ index: 4 }), dm2Msg.frame(4)],
        ],
        terminate: true,
      })
      const events = extractSoundEvents(bytes)
      expect(events.map((e) => e.timeMs)).toEqual([0, 240, 300, 300])
      expect(events.map((e) => e.frame)).toEqual([0, 2, 3, 3])
      expect(events[1]!.offsetMs).toBe(40)
    },
  )

  it('reads sound fields with their defaults and entity channel split', () => {
    const bytes = buildDm2Stream({
      protocol: 34,
      blocks: [
        [
          dm2Msg.sound({ index: 1, volume: 255, attenuation: 128, entity: 5 }),
          dm2Msg.sound({ index: 1 }),
          dm2Msg.frame(1),
        ],
      ],
      terminate: true,
    })
    const [withEntity, bare] = extractSoundEvents(bytes)
    expect(withEntity).toMatchObject({ volume: 1, attenuation: 2, entity: 5, channel: 1 })
    expect(bare).toMatchObject({ volume: 1, attenuation: 1, entity: null, channel: null })
  })

  it('muzzle flashes of the POV entity are marked fromPov', () => {
    const bytes = buildDm2Stream({
      protocol: 34,
      blocks: [
        [
          dm2Msg.muzzleflash(1, 0),
          dm2Msg.muzzleflash(7, 128),
          dm2Msg.muzzleflash(1, 3, true),
          dm2Msg.frame(1),
        ],
      ],
      terminate: true,
    })
    const events = extractSoundEvents(bytes)
    expect(events.map((e) => [e.kind, e.fromPov, e.volume])).toEqual([
      ['muzzleflash', true, 1],
      ['muzzleflash', false, 0.2],
      ['muzzleflash2', true, 1],
    ])
  })

  it('a sound index resolves its configstring name', () => {
    for (const [protocol, base] of [
      [34, 288],
      [3434, 8254],
    ] as const) {
      const bytes = buildDm2Stream({
        protocol,
        headerConfigstrings: { [base + 3]: 'weapons/blastf1a.wav' },
        blocks: [[dm2Msg.sound({ index: 3 }), dm2Msg.sound({ index: 4 }), dm2Msg.frame(1)]],
        terminate: true,
      })
      expect(extractSoundEvents(bytes).map((e) => e.name)).toEqual(['weapons/blastf1a.wav', null])
    }
  })

  it('returns the events read so far when the demo is cut off', () => {
    const bytes = buildDm2Stream({
      protocol: 34,
      blocks: [[dm2Msg.sound({ index: 1 }), dm2Msg.frame(1)], [dm2Msg.raw(99)]],
    })
    expect(extractSoundEvents(bytes)).toHaveLength(1)
    expect(extractSoundEvents(new Uint8Array([1, 2, 3]))).toEqual([])
  })

  it('a svc_sound after the frame body is stamped with its own frame', () => {
    const bytes = buildDm2Stream({
      protocol: 34,
      blocks: [
        [dm2Msg.decodableFrame(1), dm2Msg.sound({ index: 1 })],
        [dm2Msg.sound({ index: 2 }), dm2Msg.decodableFrame(2), dm2Msg.muzzleflash(1, 0)],
        [dm2Msg.decodableFrame(3), dm2Msg.sound({ index: 3, offset: 40 })],
      ],
      terminate: true,
    })
    const events = extractSoundEvents(bytes)
    expect(events.map((e) => e.frame)).toEqual([0, 1, 1, 2])
    expect(events.map((e) => e.timeMs)).toEqual([0, 100, 100, 240])
  })
})
