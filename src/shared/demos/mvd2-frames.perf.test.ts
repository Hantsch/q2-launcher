import { describe, expect, it } from 'vitest'

import { createMvd2FrameCounter } from './mvd2-frames'
import { buildMvd2Stream, mvd2Msg } from './mvd2-frames-writer'
import type { Mvd2StreamMessage } from './mvd2-frames-writer'
import { DEMO_FRAME_MS } from './frame-count'

describe('createMvd2FrameCounter - performance', () => {
  it('counts a 32 MiB stream pushed in 64 KiB chunks within 1000 ms', () => {
    const blocks: Mvd2StreamMessage[][] = []
    let size = 0
    let frames = 0
    while (size < 32 * 1024 * 1024) {
      const i = blocks.length
      if (i % 50 === 0) {
        blocks.push([mvd2Msg.print(`chat line ${i}\n`)])
      } else {
        blocks.push([
          mvd2Msg.sound({ index: 3, sendchan: 4 }),
          mvd2Msg.multicast('pvs', new Array<number>(1200).fill(1), 7),
          mvd2Msg.frame(),
        ])
        frames++
      }
      size += 1_150 // under-estimates every block, so the stream ends up at least 32 MiB
    }
    const bytes = buildMvd2Stream({ blocks, terminate: true })
    expect(bytes.length).toBeGreaterThanOrEqual(32 * 1024 * 1024)

    const started = performance.now()
    const counter = createMvd2FrameCounter()
    for (let i = 0; i < bytes.length; i += 65_536) counter.push(bytes.subarray(i, i + 65_536))
    const result = counter.finish()
    const elapsed = performance.now() - started

    expect(result).toEqual({ ok: true, frames, durationMs: frames * DEMO_FRAME_MS, complete: true })
    expect(elapsed).toBeLessThanOrEqual(1000)
  })
})
