import { describe, expect, it } from 'vitest'
import {
  ENGINE_MODE_CAPABILITIES,
  INTEGRATED_CAPABILITIES,
  R1Q2_CAPABILITIES,
} from '@shared/replays/player-api'
import { controlAvailability, type ControlAvailabilityInput } from './control-availability'

const base: ControlAvailabilityInput = {
  mode: 'engine',
  capabilities: ENGINE_MODE_CAPABILITIES,
  controlsReason: null,
  paused: false,
  ended: false,
  fullscreen: false,
}

describe('controlAvailability', () => {
  it('an R1Q2 session disables every steering control from its capabilities', () => {
    const result = controlAvailability({
      ...base,
      capabilities: R1Q2_CAPABILITIES,
      controlsReason: { key: 'replays.playback.r1q2' },
    })
    for (const control of Object.values(result)) {
      expect(control).toEqual({ enabled: false, reasonKey: 'replays.playback.r1q2' })
    }
  })

  it('an R1Q2 session disables the HUD menu with the shared reason', () => {
    const result = controlAvailability({
      ...base,
      capabilities: R1Q2_CAPABILITIES,
      controlsReason: { key: 'replays.playback.r1q2' },
    })
    expect(result.hud).toEqual({ enabled: false, reasonKey: 'replays.playback.r1q2' })
  })

  it('a failed session locks every steering control with its reason', () => {
    const result = controlAvailability({
      ...base,
      mode: 'integrated',
      capabilities: INTEGRATED_CAPABILITIES,
      paused: true,
      failed: { key: 'replays.integrated.error.engine' },
    })
    for (const control of Object.values(result)) {
      expect(control).toEqual({ enabled: false, reasonKey: 'replays.integrated.error.engine' })
    }
  })

  it('engine mode disables the step with its reason', () => {
    expect(controlAvailability(base).step).toEqual({
      enabled: false,
      reasonKey: 'replays.player.unavailable.stepEngineMode',
    })
  })

  it('clip recording is only available in integrated mode', () => {
    expect(controlAvailability(base).clip).toEqual({
      enabled: false,
      reasonKey: 'replays.player.unavailable.clipEngineMode',
    })
    expect(
      controlAvailability({ ...base, mode: 'integrated', capabilities: INTEGRATED_CAPABILITIES })
        .clip,
    ).toEqual({ enabled: true, reasonKey: null })
  })

  it('integrated mode allows a step only while paused', () => {
    const integrated = {
      ...base,
      mode: 'integrated' as const,
      capabilities: INTEGRATED_CAPABILITIES,
    }
    expect(controlAvailability({ ...integrated, paused: true }).step.enabled).toBe(true)
    expect(controlAvailability({ ...integrated, paused: false }).step.enabled).toBe(false)
    expect(controlAvailability({ ...integrated, paused: true, ended: true }).step.enabled).toBe(
      false,
    )
  })

  it("a finished demo's toggle is inert", () => {
    const integrated = {
      ...base,
      mode: 'integrated' as const,
      capabilities: INTEGRATED_CAPABILITIES,
    }
    const inert = { enabled: false, reasonKey: null }
    expect(controlAvailability({ ...base, ended: true }).toggle).toEqual(inert)
    expect(controlAvailability({ ...integrated, ended: true }).toggle).toEqual(inert)
    expect(controlAvailability({ ...integrated, ended: false }).toggle.enabled).toBe(true)
  })

  it('integrated mode offers cinema and fullscreen', () => {
    const integrated = {
      ...base,
      mode: 'integrated' as const,
      capabilities: INTEGRATED_CAPABILITIES,
    }
    const result = controlAvailability(integrated)
    expect(result.cinema).toEqual({ enabled: true, reasonKey: null })
    expect(result.fullscreen).toEqual({ enabled: true, reasonKey: null })
  })
})
