// @vitest-environment node
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { STATE_LAYOUT, STATE_VERSION, readState } from './engine-state'

interface LayoutFile {
  version: number
  size: number
  fields: Record<string, { offset: number; type: string; count: number }>
  player: { size: number }
}

const TYPE_SIZE: Record<string, number> = { u32: 4, i32: 4, f32: 4, i16: 2, char: 1 }

describe('engine state layout', () => {
  it("the TS state offsets match the engine's layout file", () => {
    const file = JSON.parse(
      readFileSync(join(__dirname, '../../../../../../engine/q2l_state_layout.json'), 'utf8'),
    ) as LayoutFile
    const { size, ...fields } = STATE_LAYOUT
    const expected = Object.fromEntries(
      Object.entries(file.fields).map(([name, f]) => [
        name,
        {
          offset: f.offset,
          size: (f.type === 'player' ? file.player.size : TYPE_SIZE[f.type]) * f.count,
        },
      ]),
    )
    expect(fields).toEqual(expected)
    expect(size).toBe(file.size)
    expect(STATE_VERSION).toBe(file.version)
  })

  it('readState decodes every field from the heap at the state pointer', () => {
    const ptr = 24
    const buf = new ArrayBuffer(ptr + STATE_LAYOUT.size + 8)
    const view = new DataView(buf)
    const base = ptr
    view.setUint32(base + STATE_LAYOUT.version.offset, 2, true)
    view.setUint32(base + STATE_LAYOUT.frame_seq.offset, 77, true)
    view.setInt32(base + STATE_LAYOUT.demo_state.offset, 2, true)
    view.setInt32(base + STATE_LAYOUT.position_ms.offset, 12345, true)
    view.setInt32(base + STATE_LAYOUT.frames_read.offset, 99, true)
    view.setFloat32(base + STATE_LAYOUT.file_progress.offset, 0.5, true)
    view.setInt32(base + STATE_LAYOUT.paused.offset, 1, true)
    view.setInt32(base + STATE_LAYOUT.seeking.offset, 1, true)
    view.setFloat32(base + STATE_LAYOUT.speed.offset, 2, true)
    view.setInt32(base + STATE_LAYOUT.pov_client.offset, 3, true)
    ;[100, -5, 7, 32000].forEach((v, i) =>
      view.setInt16(base + STATE_LAYOUT.stats.offset + i * 2, v, true),
    )
    view.setUint32(base + STATE_LAYOUT.error_seq.offset, 4, true)
    const bytes = new Uint8Array(buf)
    const put = (offset: number, text: string): void =>
      bytes.set(new TextEncoder().encode(text), base + offset)
    put(STATE_LAYOUT.map.offset, 'q2dm1\0junk')
    put(STATE_LAYOUT.pov_name.offset, 'Player')
    put(STATE_LAYOUT.error.offset, 'bad demo')
    view.setUint32(base + STATE_LAYOUT.formats.offset, 3, true)
    view.setInt32(base + STATE_LAYOUT.mvd.offset, 1, true)
    view.setUint32(base + STATE_LAYOUT.net_stub_calls.offset, 5, true)
    view.setUint32(base + STATE_LAYOUT.net_real_opens.offset, 6, true)
    view.setInt32(base + STATE_LAYOUT.player_count.offset, 1, true)
    view.setInt32(base + STATE_LAYOUT.players.offset, 7, true)
    put(STATE_LAYOUT.players.offset + 4, 'Rival')

    // A heap that is itself a view with a non-zero byteOffset.
    const heap = new Uint8Array(buf, 8)
    expect(readState(heap, ptr - 8)).toEqual({
      version: 2,
      frameSeq: 77,
      demoState: 2,
      positionMs: 12345,
      framesRead: 99,
      fileProgress: 0.5,
      paused: 1,
      seeking: 1,
      speed: 2,
      povClient: 3,
      stats: [100, -5, 7, 32000],
      errorSeq: 4,
      map: 'q2dm1',
      povName: 'Player',
      error: 'bad demo',
      formats: 3,
      mvd: 1,
      netStubCalls: 5,
      netRealOpens: 6,
      players: [{ clientNum: 7, name: 'Rival' }],
    })
  })

  it('the player list is read and bounded to 32', () => {
    const ptr = 0
    const buf = new ArrayBuffer(STATE_LAYOUT.size)
    const view = new DataView(buf)
    view.setInt32(STATE_LAYOUT.player_count.offset, 500, true)
    for (let i = 0; i < 32; i++) view.setInt32(STATE_LAYOUT.players.offset + i * 36, i, true)
    const players = readState(new Uint8Array(buf), ptr).players
    expect(players).toHaveLength(32)
    expect(players[31]).toEqual({ clientNum: 31, name: '' })
    view.setInt32(STATE_LAYOUT.player_count.offset, -3, true)
    expect(readState(new Uint8Array(buf), ptr).players).toEqual([])
  })
})
