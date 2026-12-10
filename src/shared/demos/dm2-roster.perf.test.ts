import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

import { createDm2FrameCounter } from './dm2-frames'
import { createDm2RosterCollector } from './dm2-roster'

const FIXTURES = resolve(__dirname, '../../../docs/fixtures/demos')
const OPENTDM_EXAMPLE = 'shad-maq_PFDE3_q2rdm2_20260922-161521.dm2'

function fixture(name: string): Uint8Array {
  return new Uint8Array(readFileSync(resolve(FIXTURES, name)))
}

describe('createDm2RosterCollector - performance', () => {
  it('collecting the roster keeps the full pass within budget of the frame count alone', () => {
    const bytes = fixture(OPENTDM_EXAMPLE)
    const countOnly = (): void => {
      const counter = createDm2FrameCounter()
      counter.push(bytes)
      counter.finish()
    }
    const countAndCollect = (): void => {
      const collector = createDm2RosterCollector()
      const counter = createDm2FrameCounter(collector)
      counter.push(bytes)
      counter.finish()
      collector.finish()
    }
    const medianMs = (run: () => void): number => {
      const times: number[] = []
      for (let i = 0; i < 20; i++) {
        const start = performance.now()
        run()
        times.push(performance.now() - start)
      }
      return times.sort((a, b) => a - b)[10]!
    }
    for (let i = 0; i < 5; i++) {
      countOnly()
      countAndCollect()
    }
    const alone = medianMs(countOnly)
    expect(medianMs(countAndCollect)).toBeLessThanOrEqual(alone * 1.5 + 1)
  })
})
