import type { PovInfo } from '@shared/replays/player-api'

// Mirrors engine/q2l_state_layout.json; engine-state.test.ts fails when the two drift apart.

export const STATE_VERSION = 2

interface Field {
  readonly offset: number
  readonly size: number
}

const MAX_PLAYERS = 32

export const STATE_LAYOUT = {
  version: { offset: 0, size: 4 },
  frame_seq: { offset: 4, size: 4 },
  demo_state: { offset: 8, size: 4 },
  position_ms: { offset: 12, size: 4 },
  frames_read: { offset: 16, size: 4 },
  file_progress: { offset: 20, size: 4 },
  paused: { offset: 24, size: 4 },
  seeking: { offset: 28, size: 4 },
  speed: { offset: 32, size: 4 },
  pov_client: { offset: 36, size: 4 },
  stats: { offset: 40, size: 8 },
  error_seq: { offset: 48, size: 4 },
  map: { offset: 52, size: 64 },
  pov_name: { offset: 116, size: 32 },
  error: { offset: 148, size: 256 },
  formats: { offset: 404, size: 4 },
  mvd: { offset: 408, size: 4 },
  net_stub_calls: { offset: 412, size: 4 },
  net_real_opens: { offset: 416, size: 4 },
  player_count: { offset: 420, size: 4 },
  players: { offset: 424, size: 1152 },
  size: 1576,
} as const satisfies Record<string, Field | number>

export interface EngineState {
  version: number
  frameSeq: number
  demoState: number
  positionMs: number
  framesRead: number
  fileProgress: number
  paused: number
  seeking: number
  speed: number
  povClient: number
  stats: [number, number, number, number]
  errorSeq: number
  map: string
  povName: string
  error: string
  /** Bit mask of the demo formats the engine was built for. */
  formats: number
  mvd: number
  netStubCalls: number
  netRealOpens: number
  players: PovInfo[]
}

/** `formats` bit per demo format, as the engine's Q2L_FORMAT_* flags. */
export const FORMAT_BITS = { dm2: 1, mvd2: 2 } as const

const PLAYER_SIZE = 36
const PLAYER_NAME: Field = { offset: 4, size: 32 }

const decoder = new TextDecoder()

function readCString(heap: Uint8Array, start: number, field: Field): string {
  const bytes = heap.subarray(start + field.offset, start + field.offset + field.size)
  const nul = bytes.indexOf(0)
  return decoder.decode(nul < 0 ? bytes : bytes.subarray(0, nul))
}

export function readState(heap: Uint8Array, ptr: number): EngineState {
  const start = heap.byteOffset + ptr
  const view = new DataView(heap.buffer, start, STATE_LAYOUT.size)
  const L = STATE_LAYOUT
  const count = Math.max(0, Math.min(view.getInt32(L.player_count.offset, true), MAX_PLAYERS))
  const players: PovInfo[] = []
  for (let i = 0; i < count; i++) {
    const at = L.players.offset + i * PLAYER_SIZE
    players.push({
      clientNum: view.getInt32(at, true),
      name: readCString(heap, ptr + at, PLAYER_NAME),
    })
  }
  return {
    version: view.getUint32(L.version.offset, true),
    frameSeq: view.getUint32(L.frame_seq.offset, true),
    demoState: view.getInt32(L.demo_state.offset, true),
    positionMs: view.getInt32(L.position_ms.offset, true),
    framesRead: view.getInt32(L.frames_read.offset, true),
    fileProgress: view.getFloat32(L.file_progress.offset, true),
    paused: view.getInt32(L.paused.offset, true),
    seeking: view.getInt32(L.seeking.offset, true),
    speed: view.getFloat32(L.speed.offset, true),
    povClient: view.getInt32(L.pov_client.offset, true),
    stats: [0, 2, 4, 6].map((d) => view.getInt16(L.stats.offset + d, true)) as EngineState['stats'],
    errorSeq: view.getUint32(L.error_seq.offset, true),
    map: readCString(heap, ptr, L.map),
    povName: readCString(heap, ptr, L.pov_name),
    error: readCString(heap, ptr, L.error),
    formats: view.getUint32(L.formats.offset, true),
    mvd: view.getInt32(L.mvd.offset, true),
    netStubCalls: view.getUint32(L.net_stub_calls.offset, true),
    netRealOpens: view.getUint32(L.net_real_opens.offset, true),
    players,
  }
}
