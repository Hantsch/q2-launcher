/** The slice of the Emscripten module the host drives. */
export interface RawEngineModule {
  _q2l_resize: () => void
  /** One engine frame at an absolute monotonic time; the engine has no loop of its own. */
  _q2l_frame: (realMs: number) => void
  /** Pointer to the engine's q2l_state_t; valid for the module's lifetime, read through HEAPU8. */
  _q2l_state: () => number
  _q2l_set_paused: (paused: number) => void
  /** mode 0 relative ms, 1 absolute ms, 2 percent. */
  _q2l_seek: (mode: number, value: number) => void
  /** Follows an MVD2 player by client number; a no-op while no MVD demo plays. */
  _q2l_set_pov: (clientNum: number) => void
  _q2l_set_speed: (scale: number) => void
  _q2l_set_volume: (volume: number) => void
  /** Renders one picture and advances the demo clock by `ms`; only meaningful between capture begin and end. */
  _q2l_step: (ms: number) => void
  /** Width and height of 0, 0 keep the canvas size. */
  _q2l_capture_begin: (seed: number, width: number, height: number) => void
  _q2l_capture_end: () => void
  HEAPU8: Uint8Array
  ccall: (name: string, returnType: null, argTypes: string[], args: unknown[]) => unknown
  /** Starts the engine; the build has INVOKE_RUN=0, so nothing runs until the host calls this. */
  callMain: (args: string[]) => void
  FS: EngineFs
  _q2l_demo_eof: () => number
  /**
   * Copies up to `frames` stereo frames (S16LE interleaved, 4 bytes each) to `ptr`; returns the
   * frames written, 0 when the engine has nothing queued. Counts are frames, never mono samples.
   */
  _q2l_audio_take: (ptr: number, frames: number) => number
  /** Total stereo frames the output has played so far; paces the engine's mixer. */
  _q2l_audio_consumed: (frames: number) => void
  _malloc: (bytes: number) => number
  _free: (ptr: number) => void
  /** Replaced when the wasm memory grows; read it at use, never keep a reference. */
  HEAP16: Int16Array
}

export interface EngineFs {
  mkdirTree: (path: string) => void
  writeFile: (path: string, data: Uint8Array | string) => void
  unlink: (path: string) => void
  analyzePath: (path: string) => { exists: boolean }
  stat: (path: string) => { size: number }
}

/** Runs console text in the engine, synchronously. */
export function runConsole(raw: RawEngineModule, text: string): void {
  raw.ccall('q2l_console', null, ['string'], [text])
}

export type EngineFactory = (args: {
  canvas: HTMLCanvasElement
  noInitialRun: true
  locateFile(p: string): string
  print?: (text: string) => void
  printErr?: (text: string) => void
}) => Promise<RawEngineModule>

export interface EngineHost {
  canvas: HTMLCanvasElement
  /** The session drives MEMFS, callMain and the console on the same instance the canvas shows. */
  module: RawEngineModule
  resize(): void
  /** While locked the buffer belongs to the engine (a capture); the stage must not write it. */
  lockBuffer(): void
  unlockBuffer(): void
  readonly bufferLocked: boolean
  pauseLoop(): void
  resumeLoop(): void
  disconnect(): void
}

export function adaptEngineModule(raw: RawEngineModule, canvas: HTMLCanvasElement): EngineHost {
  let frame: number | null = null
  let locked = false
  const tick = (timestamp: number): void => {
    try {
      raw._q2l_frame(Math.floor(timestamp))
    } catch (error) {
      // The loop stops on a throwing frame; a stale id would make resumeLoop a no-op.
      frame = null
      throw error
    }
    frame = requestAnimationFrame(tick)
  }
  return {
    canvas,
    module: raw,
    resize: () => raw._q2l_resize(),
    lockBuffer: () => {
      locked = true
    },
    unlockBuffer: () => {
      locked = false
    },
    get bufferLocked() {
      return locked
    },
    pauseLoop: () => {
      if (frame !== null) cancelAnimationFrame(frame)
      frame = null
    },
    resumeLoop: () => {
      if (frame === null) frame = requestAnimationFrame(tick)
    },
    disconnect: () => {
      raw.ccall('q2l_console', null, ['string'], ['disconnect\n'])
    },
  }
}
