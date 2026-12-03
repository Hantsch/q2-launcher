/**
 * Reads the sound events of a `.dm2` demo — `svc_sound`, the two muzzle-flash messages and the
 * temp entities the client plays a sound for — with the demo time each one plays at, by feeding
 * `createDm2FrameCounter` the observer hooks of its one message walk (`./dm2-frames.ts`); nothing here sizes a message itself.
 *
 * Both recorder layouts are read: messages before a block's `svc_frame` (the 3.20 and re-encoded
 * layout) are stamped with the frame they precede — the next frame when the block has none — and
 * messages after the frame body (a Q2PRO protocol 34 recording opens every block with its
 * `svc_frame`) with that block's own frame. Time is `frameIndex × DEMO_FRAME_MS + offsetMs`, where
 * `frameIndex` counts `svc_frame`s from 0. Only protocol 34 frame bodies are decoded; on other
 * protocols the messages after a frame are not read. Events before a trailing frameless block
 * belong to no frame and are dropped.
 *
 * Never throws; a demo the walk cannot finish returns the events read so far. Pure by contract
 * (`src/shared`: no node, DOM or electron).
 */

import { createDm2FrameCounter } from './dm2-frames'
import { EXTENDED_LAYOUT, ORIGINAL_LAYOUT, parseDm2Header } from './dm2-header'
import { DEMO_FRAME_MS } from './frame-count'

/**
 * The `svc_temp_entity` types the client plays a sound for, with that sound and its attenuation
 * (q2pro `src/client/tent.c`, `CL_ParseTEnt`; numbering from `inc/shared/shared.h`). `name` is null
 * where the client picks one of several at random, or plays one only sometimes (a bullet impact
 * rings 3 times in 16, a sparks splash always): such an event may play no sound at all.
 */
const TE_SOUNDS: ReadonlyMap<number, { name: string | null; attenuation: number }> = new Map([
  [0, { name: null, attenuation: 1 }], // GUNSHOT: weapons/ric1-3 at random, 3 in 16
  [2, { name: 'weapons/lashit.wav', attenuation: 1 }], // BLASTER
  [3, { name: 'weapons/railgf1a.wav', attenuation: 1 }], // RAILTRAIL
  [5, { name: 'weapons/rocklx1a.wav', attenuation: 1 }], // EXPLOSION1
  [6, { name: 'weapons/grenlx1a.wav', attenuation: 1 }], // EXPLOSION2
  [7, { name: 'weapons/rocklx1a.wav', attenuation: 1 }], // ROCKET_EXPLOSION
  [8, { name: 'weapons/grenlx1a.wav', attenuation: 1 }], // GRENADE_EXPLOSION
  [10, { name: null, attenuation: 3 }], // SPLASH: world/spark5-7 at random, sparks splashes only
  [12, { name: 'weapons/lashit.wav', attenuation: 1 }], // SCREEN_SPARKS
  [13, { name: 'weapons/lashit.wav', attenuation: 1 }], // SHIELD_SPARKS
  [14, { name: null, attenuation: 1 }], // BULLET_SPARKS: as GUNSHOT
  [17, { name: 'weapons/xpld_wat.wav', attenuation: 1 }], // ROCKET_EXPLOSION_WATER
  [18, { name: 'weapons/xpld_wat.wav', attenuation: 1 }], // GRENADE_EXPLOSION_WATER
  [22, { name: 'misc/bigtele.wav', attenuation: 0 }], // BOSSTPORT
  [28, { name: 'weapons/rocklx1a.wav', attenuation: 1 }], // PLASMA_EXPLOSION
])

const TE_SPLASH = 10
/** `SPLASH_SPARKS`, the only splash colour that sounds; the colour is the message's last byte. */
const SPLASH_SPARKS = 1

/** `MZ_SILENCED`: a muzzle flash carrying it plays at reduced volume. */
const MZ_SILENCED = 128
const SILENCED_VOLUME = 0.2

export interface DemoSoundEvent {
  /** Demo time the sound plays at, in ms. */
  timeMs: number
  /** 0-based index of the `svc_frame` the event belongs to. */
  frame: number
  kind: 'sound' | 'muzzleflash' | 'muzzleflash2' | 'tempentity'
  /** `null` for a `svc_sound` without an entity. */
  entity: number | null
  channel: number | null
  /** Sound path from the `CS_SOUNDS` configstrings; `null` for muzzle flashes and unknown indices. */
  name: string | null
  volume: number
  attenuation: number
  offsetMs: number
  /** The sound comes from the recording player's own entity. */
  fromPov: boolean
}

type PendingEvent = Omit<DemoSoundEvent, 'timeMs' | 'frame' | 'fromPov'>

export function extractSoundEvents(bytes: Uint8Array): DemoSoundEvent[] {
  const header = parseDm2Header(bytes)
  const povEntity = header.ok ? header.playernum + 1 : null
  const events: DemoSoundEvent[] = []
  const configstrings = new Map<number, string>()
  let soundsBase = ORIGINAL_LAYOUT.CS_SOUNDS
  let pending: PendingEvent[] = []
  let frame = 0

  let inBlockAfterFrame = false

  function emit(e: PendingEvent, at: number): void {
    events.push({
      ...e,
      timeMs: at * DEMO_FRAME_MS + e.offsetMs,
      frame: at,
      fromPov: povEntity !== null && e.entity === povEntity,
    })
  }

  function queue(event: PendingEvent): void {
    if (inBlockAfterFrame) emit(event, frame - 1)
    else pending.push(event)
  }

  const counter = createDm2FrameCounter({
    onServerdata(protocol) {
      soundsBase = (protocol >= 3434 ? EXTENDED_LAYOUT : ORIGINAL_LAYOUT).CS_SOUNDS
    },
    onConfigstring(index, value) {
      configstrings.set(index, value)
    },
    onLayout() {},
    onSound(s) {
      const name = configstrings.get(soundsBase + s.index)
      queue({
        kind: 'sound',
        entity: s.entity,
        channel: s.channel,
        name: name === undefined || name === '' ? null : name,
        volume: s.volume,
        attenuation: s.attenuation,
        offsetMs: s.offsetMs,
      })
    },
    onMuzzleflash(entity, weapon, monster) {
      queue({
        kind: monster ? 'muzzleflash2' : 'muzzleflash',
        entity,
        channel: null,
        name: null,
        volume: (weapon & MZ_SILENCED) !== 0 ? SILENCED_VOLUME : 1,
        attenuation: 1,
        offsetMs: 0,
      })
    },
    onTempEntity(message) {
      const type = message[0]!
      const sound = TE_SOUNDS.get(type)
      if (sound === undefined) return
      if (type === TE_SPLASH && message[message.length - 1] !== SPLASH_SPARKS) return
      queue({
        kind: 'tempentity',
        entity: null,
        channel: null,
        name: sound.name,
        volume: 1,
        attenuation: sound.attenuation,
        offsetMs: 0,
      })
    },
    onBlockStart() {
      inBlockAfterFrame = false
    },
    onFrame() {
      for (const e of pending) emit(e, frame)
      pending = []
      frame++
      inBlockAfterFrame = true
    },
  })
  try {
    counter.push(bytes)
    counter.finish()
  } catch {
    // The walk never throws; a defect must still leave the caller the events read so far.
  }
  return events
}
