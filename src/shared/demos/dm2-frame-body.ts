/**
 * Sizes the body of a protocol-34 `svc_frame` — frame header, areabits, `svc_playerinfo`,
 * `svc_packetentities` — so a message walk can read what follows it. The layouts are Q2PRO's
 * `CL_ParseFrame`, `MSG_ParseDeltaPlayerstate_Default` and `MSG_ParseEntityBits` /
 * `MSG_ParseDeltaEntity` with no extension flags, which is what protocol 34 negotiates.
 * Protocols 3434-3436 are not sized here: their callers stop reading at the frame.
 */

const SVC_PLAYERINFO = 17
const SVC_PACKETENTITIES = 18

const PS_M_TYPE = 1 << 0
const PS_M_ORIGIN = 1 << 1
const PS_M_VELOCITY = 1 << 2
const PS_M_TIME = 1 << 3
const PS_M_FLAGS = 1 << 4
const PS_M_GRAVITY = 1 << 5
const PS_M_DELTA_ANGLES = 1 << 6
const PS_VIEWOFFSET = 1 << 7
const PS_VIEWANGLES = 1 << 8
const PS_KICKANGLES = 1 << 9
const PS_BLEND = 1 << 10
const PS_FOV = 1 << 11
const PS_WEAPONINDEX = 1 << 12
const PS_WEAPONFRAME = 1 << 13
const PS_RDFLAGS = 1 << 14

const U_ORIGIN1 = 1 << 0
const U_ORIGIN2 = 1 << 1
const U_ANGLE2 = 1 << 2
const U_ANGLE3 = 1 << 3
const U_FRAME8 = 1 << 4
const U_EVENT = 1 << 5
const U_MOREBITS1 = 1 << 7
const U_NUMBER16 = 1 << 8
const U_ORIGIN3 = 1 << 9
const U_ANGLE1 = 1 << 10
const U_MODEL = 1 << 11
const U_RENDERFX8 = 1 << 12
const U_EFFECTS8 = 1 << 14
const U_MOREBITS2 = 1 << 15
const U_SKIN8 = 1 << 16
const U_FRAME16 = 1 << 17
const U_RENDERFX16 = 1 << 18
const U_EFFECTS16 = 1 << 19
const U_MODEL2 = 1 << 20
const U_MODEL3 = 1 << 21
const U_MODEL4 = 1 << 22
const U_MOREBITS3 = 1 << 23
const U_OLDORIGIN = 1 << 24
const U_SKIN16 = 1 << 25
const U_SOUND = 1 << 26
const U_SOLID = 1 << 27

const OVERRUN = -1

/** Cursor over `[p, end)`; any read past `end` poisons it so one check at the end suffices. */
class Cursor {
  constructor(
    private readonly bytes: Uint8Array,
    public p: number,
    private readonly end: number,
  ) {}
  get ok(): boolean {
    return this.p <= this.end
  }
  skip(n: number): void {
    this.p += n
  }
  byte(): number {
    const v = this.p < this.end ? this.bytes[this.p]! : 0
    this.p++
    return v
  }
  word(): number {
    return this.byte() | (this.byte() << 8)
  }
}

function skipPlayerstate(c: Cursor, flags: number): void {
  if (flags & PS_M_TYPE) c.skip(1)
  if (flags & PS_M_ORIGIN) c.skip(6)
  if (flags & PS_M_VELOCITY) c.skip(6)
  if (flags & PS_M_TIME) c.skip(1)
  if (flags & PS_M_FLAGS) c.skip(1)
  if (flags & PS_M_GRAVITY) c.skip(2)
  if (flags & PS_M_DELTA_ANGLES) c.skip(6)
  if (flags & PS_VIEWOFFSET) c.skip(3)
  if (flags & PS_VIEWANGLES) c.skip(6)
  if (flags & PS_KICKANGLES) c.skip(3)
  if (flags & PS_WEAPONINDEX) c.skip(1)
  if (flags & PS_WEAPONFRAME) c.skip(7)
  if (flags & PS_BLEND) c.skip(4)
  if (flags & PS_FOV) c.skip(1)
  if (flags & PS_RDFLAGS) c.skip(1)
  const statbits = c.byte() | (c.byte() << 8) | (c.byte() << 16) | (c.byte() << 24)
  for (let i = 0; i < 32; i++) if (statbits & (1 << i)) c.skip(2)
}

function skipEntity(c: Cursor, bits: number): void {
  if (bits & U_MODEL) c.skip(1)
  if (bits & U_MODEL2) c.skip(1)
  if (bits & U_MODEL3) c.skip(1)
  if (bits & U_MODEL4) c.skip(1)
  if (bits & U_FRAME8) c.skip(1)
  if (bits & U_FRAME16) c.skip(2)
  const skin = bits & (U_SKIN8 | U_SKIN16)
  c.skip(skin === (U_SKIN8 | U_SKIN16) ? 4 : skin === U_SKIN8 ? 1 : skin === U_SKIN16 ? 2 : 0)
  const effects = bits & (U_EFFECTS8 | U_EFFECTS16)
  c.skip(effects === (U_EFFECTS8 | U_EFFECTS16) ? 4 : effects === U_EFFECTS8 ? 1 : effects ? 2 : 0)
  const fx = bits & (U_RENDERFX8 | U_RENDERFX16)
  c.skip(fx === (U_RENDERFX8 | U_RENDERFX16) ? 4 : fx === U_RENDERFX8 ? 1 : fx ? 2 : 0)
  if (bits & U_ORIGIN1) c.skip(2)
  if (bits & U_ORIGIN2) c.skip(2)
  if (bits & U_ORIGIN3) c.skip(2)
  if (bits & U_ANGLE1) c.skip(1)
  if (bits & U_ANGLE2) c.skip(1)
  if (bits & U_ANGLE3) c.skip(1)
  if (bits & U_OLDORIGIN) c.skip(6)
  if (bits & U_SOUND) c.skip(1)
  if (bits & U_EVENT) c.skip(1)
  if (bits & U_SOLID) c.skip(2)
}

/**
 * `p` is the offset just after the `svc_frame` opcode. Returns the offset after the
 * `svc_packetentities` terminator, or `-1` when the body overruns `end` or is not the expected
 * opcode sequence.
 */
export function skipProtocol34FrameBody(bytes: Uint8Array, p: number, end: number): number {
  const c = new Cursor(bytes, p, end)
  c.skip(9) // serverframe, deltaframe, suppresscount
  c.skip(c.byte()) // areabits
  if (!c.ok || c.byte() !== SVC_PLAYERINFO) return OVERRUN
  skipPlayerstate(c, c.word())
  if (!c.ok || c.byte() !== SVC_PACKETENTITIES) return OVERRUN
  for (;;) {
    let bits = c.byte()
    if (bits & U_MOREBITS1) bits |= c.byte() << 8
    if (bits & U_MOREBITS2) bits |= c.byte() << 16
    if (bits & U_MOREBITS3) bits |= c.byte() << 24
    const number = bits & U_NUMBER16 ? c.word() : c.byte()
    if (!c.ok) return OVERRUN
    if (number === 0) return c.p
    skipEntity(c, bits)
  }
}
