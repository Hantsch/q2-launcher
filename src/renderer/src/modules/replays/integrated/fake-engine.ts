import type { EngineFactory, RawEngineModule } from './engine-module'

export interface FakeEngineCounters {
  instances: number
  resizes: number
  disconnects: number
  keyEvents: number
  /** Frames the host has ticked; a loop that stopped is a count that stops growing. */
  frames: number
  lastResize: { width: number; height: number } | null
  /** Every path written through FS, with its byte size. */
  files: Record<string, number>
  /** Args of every callMain. */
  mainArgs: string[][]
  cvars: Record<string, string>
  /** How long a demo plays before `q2l_demo_eof()` turns 1; the harness may change it. */
  demoPlayMs: number
  /** Stereo frames handed to the audio output, and the frames it reported as played. */
  audioTaken: number
  audioConsumed: number
  /** Peak of the tone a capture step paints, in S16 units. */
  captureAmplitude: number
  /** Every bridge call except the per-frame tick and the pointer lookup, as [name, ...args]. */
  bridgeCalls: (string | number)[][]
  /** Makes the named engine call throw once; the harness sets it before the call. */
  failNext: 'step' | 'captureBegin' | 'captureEnd' | null
  /** One-shot engine failure: `load`/`frame` record a demo error on the next demo command, `oom` throws in the next frame. */
  failOn: 'load' | 'frame' | 'oom' | null
  /** Replaces the failure's default message; cleared with `failOn`. */
  failMessage: string | null
  /** The struct the engine would publish; the harness may set fields between frames. */
  state: FakeEngineState
  /** The demo clock the engine publishes: real ms x speed while a demo plays unpaused, moved by seeks. */
  readonly positionMs: number
}

export interface FakeEngineState {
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
  formats: number
  mvd: number
  netStubCalls: number
  netRealOpens: number
  players: { clientNum: number; name: string }[]
}

// Copy of the q2l_state_t layout, kept local so this file needs no imports.
const STATE_PTR = 1024
const STATE_SIZE = 1576
/** The length the fake engine gives every demo; the fixture demo is at least this long for an export. */
export const FAKE_DURATION_MS = 60000

const POSITION_BITS = 24
const POSITION_MIN_CELL = 32

// Cells stay >= 32 px so H.264 does not smear a bit into its neighbour; the strip sits right under the
// frame-number strip so both stay readable.
function positionStripLayout(width: number, height: number): { cell: number; top: number } {
  return {
    cell: Math.max(POSITION_MIN_CELL, Math.floor(width / POSITION_BITS)),
    top: Math.max(1, Math.floor(height / 8)),
  }
}

/** Decodes the `position_ms` the fake engine painted, from top-down RGBA pixels (cell centres, luma threshold). */
export function readPositionStrip(
  rgba: Uint8Array | Uint8ClampedArray,
  width: number,
  height: number,
): number {
  const { cell, top } = positionStripLayout(width, height)
  const y = Math.min(height - 1, top + Math.floor(cell / 2))
  let value = 0
  for (let k = 0; k < POSITION_BITS; k++) {
    const x = Math.min(width - 1, k * cell + Math.floor(cell / 2))
    const at = (y * width + x) * 4
    const luma = (rgba[at] + rgba[at + 1] + rgba[at + 2]) / 3
    if (luma > 127) value += 2 ** k
  }
  return value
}

// Bands are repainted every host-ticked frame: a resize clears the drawing buffer, and the next frame must
// bring the pixels back. The middle band is never black so a centre-pixel read proves a paint.
const BANDS: readonly (readonly [number, number, number])[] = [
  [0.9, 0.2, 0.2],
  [0.2, 0.8, 0.3],
  [0.2, 0.4, 0.9],
]

// Distinct from BANDS so a flow can tell a loaded demo from the idle picture.
const DEMO_BANDS: readonly (readonly [number, number, number])[] = [
  [0.9, 0.9, 0.1],
  [0.1, 0.8, 0.8],
  [0.8, 0.1, 0.8],
]

// Standalone by design: this file is transpiled on its own into a fixture engine module, so it
// takes no runtime imports.
const factory: EngineFactory = (args) => {
  const g = globalThis as unknown as { __q2lFakeEngine?: FakeEngineCounters }
  const counters: FakeEngineCounters = (g.__q2lFakeEngine ??= {
    instances: 0,
    resizes: 0,
    disconnects: 0,
    keyEvents: 0,
    frames: 0,
    lastResize: null,
    files: {},
    mainArgs: [],
    cvars: {},
    demoPlayMs: 1500,
    audioTaken: 0,
    audioConsumed: 0,
    captureAmplitude: 2000,
    bridgeCalls: [],
    failNext: null,
    failOn: null,
    failMessage: null,
    get positionMs(): number {
      return counters.state.positionMs
    },
    state: {
      version: 2,
      frameSeq: 0,
      demoState: 0,
      positionMs: 0,
      framesRead: 0,
      fileProgress: 0,
      paused: 0,
      seeking: 0,
      speed: 1,
      povClient: 0,
      stats: [0, 0, 0, 0],
      errorSeq: 0,
      map: '',
      povName: '',
      error: '',
      formats: 3,
      mvd: 0,
      netStubCalls: 0,
      netRealOpens: 0,
      players: [],
    },
  })
  counters.instances += 1

  const canvas = args.canvas
  const gl = canvas.getContext('webgl2', { preserveDrawingBuffer: true })
  canvas.addEventListener('keydown', () => {
    counters.keyEvents += 1
  })

  let game = 'baseq2'
  let demoLoaded = false
  let pendingPov: number | null = null
  let demoEof = 0
  let capturing = false
  let captureTone = 0
  const captureQueue: number[] = []
  let lastFrameMs: number | null = null
  let demoTimer: ReturnType<typeof setTimeout> | null = null
  const dirs = new Set<string>()
  const heap16 = new Int16Array(0x8000 * 2 + 16)
  const say = (text: string): void => args.print?.(text)

  const clearDemo = (): void => {
    if (demoTimer !== null) clearTimeout(demoTimer)
    demoTimer = null
    demoLoaded = false
    demoEof = 0
    counters.state.demoState = 0
  }

  const recordError = (fallback: string): void => {
    const s = counters.state
    s.errorSeq += 1
    s.demoState = 4
    s.error = counters.failMessage ?? fallback
    counters.failMessage = null
    // The real engine writes the struct in place: a command that errors is readable at once.
    publishState()
  }

  const startDemo = (name: string): void => {
    counters.state.demoState = 0
    counters.state.error = ''
    if (counters.failOn === 'load') {
      counters.failOn = null
      clearDemo()
      recordError("Couldn't load maps/q2dm1.bsp: No such file or directory")
      return
    }
    if (!(`/q2/${game}/demos/${name}` in counters.files)) {
      say(`Couldn't open demos/${name}`)
      return
    }
    clearDemo()
    const mvdDemo = name.endsWith('.mvd2')
    pendingPov = null
    demoLoaded = true
    Object.assign(counters.state, {
      map: 'q2ctf1',
      povClient: 0,
      povName: 'FlowPlayer',
      stats: [100, 50, 25, 3],
      mvd: mvdDemo ? 1 : 0,
      players: mvdDemo
        ? [
            { clientNum: 0, name: 'FlowPlayer' },
            { clientNum: 1, name: 'FlowRival' },
          ]
        : [],
    })
    counters.state.positionMs = 0
    lastFrameMs = null
    if (counters.failOn === 'frame') {
      counters.failOn = null
      demoTimer = setTimeout(() => recordError("Couldn't read demo: Unexpected end of file"), 1000)
      return
    }
    demoTimer = setTimeout(() => {
      demoEof = 1
      // The real engine publishes the end as demo_state 3 on its next frame.
      counters.state.demoState = 3
    }, counters.demoPlayMs)
  }

  const setCvar = (name: string, value: string): void => {
    counters.cvars[name] = value
    if (name === 'game') game = value
  }

  // The bridge's crosshair rule: off remembers the current style, on keeps a configured style.
  let rememberedCrosshair = 0
  const setBridgeCvar = (name: string, value: string): void => {
    if (name !== 'crosshair') return setCvar(name, value)
    const current = Number(counters.cvars.crosshair ?? 0) || 0
    const host = Number(value) || 0
    // Only the HUD's on value (1) defers to a configured style; any other value is a configured style itself.
    if (host > 1) return setCvar(name, value)
    if (host === 0) {
      if (current !== 0) rememberedCrosshair = current
      setCvar(name, '0')
    } else if (current !== 0) setCvar(name, String(current))
    else setCvar(name, String(rememberedCrosshair || host))
  }

  // Q2PRO runs the line immediately, so a script's effects are visible as soon as ccall returns.
  const runCommand = (line: string): void => {
    const [word, ...rest] = line.split(/\s+/)
    switch (word) {
      case 'set':
        if (rest[0] !== undefined) setCvar(rest[0], rest[1] ?? '')
        break
      case 'exec':
        say(`Execing ${rest[0] ?? ''}`)
        break
      case 'demo':
        startDemo(rest[0] ?? '')
        break
      case 'disconnect':
        clearDemo()
        counters.disconnects += 1
        break
      case 'game':
        if (rest[0] !== undefined) game = rest[0]
        break
      default:
        say(`Unknown command "${word}"`)
    }
  }

  const runLines = (text: string): void => {
    for (const part of text.split(/[;\n]/)) {
      const line = part.trim()
      if (line) runCommand(line)
    }
  }

  // After the end the frames keep painting the same bands: that is the last picture.
  const paint = (): void => {
    if (!gl) return
    const { width, height } = canvas
    gl.viewport(0, 0, width, height)
    gl.enable(gl.SCISSOR_TEST)
    const band = Math.ceil(height / BANDS.length)
    ;(demoLoaded ? DEMO_BANDS : BANDS).forEach(([r, gr, b], i) => {
      gl.scissor(0, i * band, width, band)
      gl.clearColor(r, gr, b, 1)
      gl.clear(gl.COLOR_BUFFER_BIT)
    })
    // Painted before the frame strip: the last 16 clears of a frame are its number.
    const position = Math.round(counters.state.positionMs)
    const layout = positionStripLayout(width, height)
    for (let k = 0; k < POSITION_BITS; k++) {
      const v = Math.floor(position / 2 ** k) % 2
      gl.scissor(k * layout.cell, height - layout.top - layout.cell, layout.cell, layout.cell)
      gl.clearColor(v, v, v, 1)
      gl.clear(gl.COLOR_BUFFER_BIT)
    }
    // The frame number as 16 black/white blocks, bit k in block k, so a flow can decode a rendered frame.
    const strip = Math.max(1, Math.floor(height / 8))
    const cell = Math.max(1, Math.floor(width / 16))
    for (let k = 0; k < 16; k++) {
      const v = (counters.state.frameSeq >> k) & 1
      gl.scissor(k * cell, height - strip, cell, strip)
      gl.clearColor(v, v, v, 1)
      gl.clear(gl.COLOR_BUFFER_BIT)
    }
    gl.disable(gl.SCISSOR_TEST)
  }

  const heap = new Uint8Array(STATE_PTR + STATE_SIZE)
  const view = new DataView(heap.buffer)
  const encoder = new TextEncoder()
  const writeCString = (offset: number, size: number, text: string): void => {
    const field = heap.subarray(STATE_PTR + offset, STATE_PTR + offset + size)
    field.fill(0)
    field.set(encoder.encode(text).subarray(0, size - 1))
  }
  const publishState = (): void => {
    const s = counters.state
    const at = (offset: number): number => STATE_PTR + offset
    view.setUint32(at(0), s.version, true)
    view.setUint32(at(4), s.frameSeq, true)
    view.setInt32(at(8), s.demoState, true)
    view.setInt32(at(12), s.positionMs, true)
    view.setInt32(at(16), s.framesRead, true)
    view.setFloat32(at(20), s.fileProgress, true)
    view.setInt32(at(24), s.paused, true)
    view.setInt32(at(28), s.seeking, true)
    view.setFloat32(at(32), s.speed, true)
    view.setInt32(at(36), s.povClient, true)
    s.stats.forEach((v, i) => view.setInt16(at(40 + i * 2), v, true))
    view.setUint32(at(48), s.errorSeq, true)
    writeCString(52, 64, s.map)
    writeCString(116, 32, s.povName)
    writeCString(148, 256, s.error)
    view.setUint32(at(404), s.formats, true)
    view.setInt32(at(408), s.mvd, true)
    view.setUint32(at(412), s.netStubCalls, true)
    view.setUint32(at(416), s.netRealOpens, true)
    view.setInt32(at(420), s.players.length, true)
    s.players.forEach((p, i) => {
      view.setInt32(at(424 + i * 36), p.clientNum, true)
      writeCString(424 + i * 36 + 4, 32, p.name)
    })
  }
  const bridge = (name: string, ...args: number[]): void => {
    counters.bridgeCalls.push([name, ...args])
  }

  const failIf = (call: NonNullable<FakeEngineCounters['failNext']>): void => {
    if (counters.failNext !== call) return
    counters.failNext = null
    throw new Error(`fake engine ${call} failed`)
  }

  const module: RawEngineModule = {
    HEAPU8: heap,
    _q2l_state: () => STATE_PTR,
    _q2l_set_paused: (paused) => {
      bridge('q2l_set_paused', paused)
      counters.state.paused = paused
    },
    _q2l_seek: (mode, value) => {
      bridge('q2l_seek', mode, value)
      const s = counters.state
      if (mode === 0) s.positionMs += value
      else if (mode === 1) s.positionMs = value
      else s.positionMs = Math.round((value / 100) * FAKE_DURATION_MS)
    },
    // The engine follows on its next frame, as the real MVD server does.
    _q2l_set_pov: (clientNum) => {
      bridge('q2l_set_pov', clientNum)
      pendingPov = clientNum
    },
    _q2l_set_speed: (scale) => {
      bridge('q2l_set_speed', scale)
      counters.state.speed = scale
    },
    _q2l_set_volume: (volume) => {
      bridge('q2l_set_volume', volume)
    },
    _q2l_capture_begin: (seed, width, height) => {
      bridge('q2l_capture_begin', seed, width, height)
      failIf('captureBegin')
      capturing = true
      captureTone = 0
      captureQueue.length = 0
      canvas.width = width
      canvas.height = height
      counters.lastResize = { width, height }
    },
    _q2l_capture_end: () => {
      bridge('q2l_capture_end')
      failIf('captureEnd')
      capturing = false
    },
    // A captured picture is always a frame, and the stepped clock moves even while the demo is paused.
    _q2l_step: (ms) => {
      bridge('q2l_step', ms)
      failIf('step')
      const s = counters.state
      if (demoLoaded) s.positionMs += ms * s.speed
      s.frameSeq += 1
      if (capturing) {
        for (let i = 0; i < 48 * ms; i++)
          captureQueue.push(
            Math.round(
              counters.captureAmplitude * Math.sin((2 * Math.PI * 440 * captureTone++) / 48000),
            ),
          )
      }
      publishState()
      paint()
    },
    _q2l_resize: () => {
      counters.resizes += 1
      counters.lastResize = { width: canvas.width, height: canvas.height }
    },
    callMain: (mainArgs) => {
      counters.mainArgs.push([...mainArgs])
      for (let i = 0; i < mainArgs.length; i++) {
        if (mainArgs[i] === '+set' && i + 2 < mainArgs.length) {
          setCvar(mainArgs[i + 1], mainArgs[i + 2])
          i += 2
        } else if (mainArgs[i] === '+demo' && i + 1 < mainArgs.length) {
          startDemo(mainArgs[i + 1])
          i += 1
        }
      }
    },
    FS: {
      mkdirTree: (path) => {
        dirs.add(path)
      },
      writeFile: (path, data) => {
        counters.files[path] =
          typeof data === 'string' ? new TextEncoder().encode(data).length : data.length
      },
      unlink: (path) => {
        delete counters.files[path]
      },
      analyzePath: (path) => ({ exists: path in counters.files || dirs.has(path) }),
      stat: (path) => ({ size: counters.files[path] ?? 0 }),
    },
    _q2l_demo_eof: () => demoEof,
    // A 440 Hz tone at 48 kHz, produced at most 4800 frames (100 ms) ahead of what was played.
    _q2l_audio_take: (ptr, frames) => {
      if (capturing) {
        const count = Math.min(frames, captureQueue.length, Math.floor(heap16.length / 2 - ptr / 2))
        for (let i = 0; i < count; i++) {
          const sample = captureQueue[i]
          heap16[(ptr >> 1) + 2 * i] = sample
          heap16[(ptr >> 1) + 2 * i + 1] = sample
        }
        captureQueue.splice(0, count)
        return count
      }
      if (!demoLoaded || counters.state.paused !== 0) return 0
      const room = counters.audioConsumed + 4800 - counters.audioTaken
      const count = Math.min(frames, Math.max(0, room))
      for (let i = 0; i < count; i++) {
        const sample = Math.round(
          2000 * Math.sin((2 * Math.PI * 440 * (counters.audioTaken + i)) / 48000),
        )
        heap16[(ptr >> 1) + 2 * i] = sample
        heap16[(ptr >> 1) + 2 * i + 1] = sample
      }
      counters.audioTaken += count
      return count
    },
    _q2l_audio_consumed: (frames) => {
      counters.audioConsumed = frames
    },
    _malloc: (bytes) => {
      if (bytes > heap16.byteLength) return 0
      return 16
    },
    _free: () => undefined,
    HEAP16: heap16,
    _q2l_frame: (nowMs) => {
      if (counters.failOn === 'oom') {
        const message = counters.failMessage ?? 'Aborted(OOM)'
        counters.failOn = null
        counters.failMessage = null
        throw new Error(message)
      }
      counters.frames += 1
      const s = counters.state
      if (demoLoaded && s.paused === 0 && lastFrameMs !== null)
        s.positionMs += Math.max(0, nowMs - lastFrameMs) * s.speed
      lastFrameMs = nowMs
      const target =
        pendingPov === null ? undefined : s.players.find((p) => p.clientNum === pendingPov)
      pendingPov = null
      if (target) {
        s.povClient = target.clientNum
        s.povName = target.name
      }
      if (demoLoaded) counters.state.frameSeq += 1
      publishState()
      paint()
    },
    ccall: (name, _returnType, _argTypes, callArgs) => {
      if (name === 'q2l_console' && typeof callArgs[0] === 'string') runLines(callArgs[0])
      else if (name === 'q2l_set_cvar' && typeof callArgs[0] === 'string')
        setBridgeCvar(callArgs[0], String(callArgs[1] ?? ''))
      return undefined
    },
  }
  // A fresh instance starts from the shared counters, as an engine that never ran starts from its own:
  // an error recorded by an earlier instance must not read as a new one.
  publishState()
  return Promise.resolve(module)
}

export default factory
