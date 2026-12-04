import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mockClient } from '../../test-support/mock-client'
import { DEFAULT_HUD_OPTIONS } from '@shared/replays/hud-options'

const readHudOptions = vi.fn()
const setHudOptions = vi.fn()
vi.mock('./client', (importOriginal) =>
  mockClient<typeof import('./client')>(importOriginal, {
    readHudOptions: (...args: unknown[]) => readHudOptions(...args),
    setHudOptions: (...args: unknown[]) => setHudOptions(...args),
  }),
)

import { useHudOptionsStore } from './hud-options-store'

const remembered = {
  ...DEFAULT_HUD_OPTIONS,
  integrated: { ...DEFAULT_HUD_OPTIONS.integrated, draw2d: 0 as const },
}

beforeEach(() => {
  readHudOptions.mockReset()
  setHudOptions.mockReset()
  useHudOptionsStore.setState({ options: DEFAULT_HUD_OPTIONS, loaded: false, error: null })
})

describe('hud options store', () => {
  it('load reads once and later calls are no-ops', async () => {
    readHudOptions.mockResolvedValue({ ok: true, value: remembered })
    await Promise.all([useHudOptionsStore.getState().load(), useHudOptionsStore.getState().load()])
    await useHudOptionsStore.getState().load()
    expect(readHudOptions).toHaveBeenCalledTimes(1)
    expect(useHudOptionsStore.getState()).toMatchObject({ options: remembered, loaded: true })
  })

  it("set takes main's answer and a refusal keeps the old options", async () => {
    setHudOptions.mockResolvedValueOnce({ ok: true, value: remembered })
    await useHudOptionsStore.getState().set('integrated', remembered.integrated)
    expect(setHudOptions).toHaveBeenCalledWith('integrated', remembered.integrated)
    expect(useHudOptionsStore.getState().options).toEqual(remembered)

    setHudOptions.mockResolvedValueOnce({
      ok: false,
      error: { key: 'replays.player.error.hudOption' },
    })
    await useHudOptionsStore.getState().set('engine', DEFAULT_HUD_OPTIONS.engine)
    expect(useHudOptionsStore.getState().options).toEqual(remembered)
    expect(useHudOptionsStore.getState().error).toEqual({ key: 'replays.player.error.hudOption' })
  })
})
