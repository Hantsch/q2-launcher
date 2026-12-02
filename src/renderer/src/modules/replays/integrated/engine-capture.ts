import { validateExportSize } from '@shared/replays/export-config'
import { ok, type Outcome } from '@shared/types'
import { readState } from './engine-state'
import type { RawEngineModule } from './engine-module'

/** Deterministic frame-by-frame rendering for the export controller; the player API never exposes it. */
export interface EngineCapture {
  /** Refuses an export size the engine must never see; the buffer stays the stage's then. */
  begin(args: { seed: number; width: number; height: number }): Promise<Outcome<void>>
  step(ms: number): { frameSeq: number }
  /** Idempotent; leaves the player paused with its real-time loop running again. */
  end(): Promise<void>
}

export interface CaptureHost {
  module(): RawEngineModule | null
  isReady(): boolean
  /** While true the player refuses every command and its loop must not tick. */
  setActive(active: boolean): void
  haltLoop(): void
  resumeLoop(): void
  setThrottle(active: boolean): Promise<unknown>
  /** The engine sizes its own buffer during a capture; the stage must stop writing it. */
  lockBuffer(): void
  unlockBuffer(): void
}

export function createEngineCapture(host: CaptureHost): EngineCapture & { isActive(): boolean } {
  let capturing = false
  let ending: Promise<void> | null = null

  const finish = async (): Promise<void> => {
    try {
      // A lost context leaves no module to call; the throttle must still be released.
      host.module()?._q2l_capture_end()
    } finally {
      host.unlockBuffer()
      try {
        await host.setThrottle(false)
      } finally {
        capturing = false
        host.setActive(false)
        host.resumeLoop()
      }
    }
  }

  return {
    isActive: () => capturing,
    async begin({ seed, width, height }) {
      const size = validateExportSize(width, height)
      if (!size.ok) return size
      const mod = host.module()
      if (capturing || !mod || !host.isReady()) throw new Error('no capture possible')
      capturing = true
      host.setActive(true)
      host.haltLoop()
      try {
        await host.setThrottle(true)
        mod._q2l_set_paused(1)
        host.lockBuffer()
        try {
          mod._q2l_capture_begin(seed, width, height)
        } catch (error) {
          host.unlockBuffer()
          throw error
        }
        return ok(undefined)
      } catch (error) {
        // The engine never entered capture mode, so there is no capture_end to call.
        try {
          await host.setThrottle(false)
        } finally {
          capturing = false
          host.setActive(false)
          host.resumeLoop()
        }
        throw error
      }
    },
    step(ms) {
      const mod = host.module()
      if (!capturing || !mod) throw new Error('no capture running')
      mod._q2l_step(ms)
      return { frameSeq: readState(mod.HEAPU8, mod._q2l_state()).frameSeq }
    },
    end() {
      if (!capturing) return Promise.resolve()
      ending ??= finish().finally(() => {
        ending = null
      })
      return ending
    },
  }
}
