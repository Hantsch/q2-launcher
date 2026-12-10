import { describe, expect, it } from 'vitest'

import { createDm2FrameCounter } from './dm2-frames'
import { buildDm2Stream, dm2Msg, TE } from './dm2-frames-writer'
import type { Dm2StreamMessage } from './dm2-frames-writer'
import { DEMO_FRAME_MS } from './frame-count'

describe('createDm2FrameCounter - performance', () => {
  it('counts a 32 MiB stream pushed in 64 KiB chunks within 1000 ms', () => {
    const blocks: Dm2StreamMessage[][] = []
    let size = 0
    let frames = 0
    while (size < 32 * 1024 * 1024) {
      const i = blocks.length
      if (i % 50 === 0) {
        blocks.push([dm2Msg.print(`chat line ${i}\n`)])
      } else {
        blocks.push([
          dm2Msg.sound({ index: 3, entity: 4 }),
          dm2Msg.tempEntity(TE.GUNSHOT, { coord: 900 }),
          dm2Msg.frame(i, 1_300),
        ])
        frames++
      }
      size += 1_250 // under-estimates every block, so the stream ends up at least 32 MiB
    }
    const bytes = buildDm2Stream({ protocol: 34, blocks, terminate: true })
    expect(bytes.length).toBeGreaterThanOrEqual(32 * 1024 * 1024)

    const started = performance.now()
    const counter = createDm2FrameCounter()
    for (let i = 0; i < bytes.length; i += 65_536) counter.push(bytes.subarray(i, i + 65_536))
    const result = counter.finish()
    const elapsed = performance.now() - started

    expect(result).toEqual({ ok: true, frames, durationMs: frames * DEMO_FRAME_MS, complete: true })
    expect(elapsed).toBeLessThanOrEqual(1000)
  })
})
